// 책추천: 위클리(나이-월) / 스크랩(분야) / 베스트(나이), 제목·작가·출판사로 찾기, 몇 번 읽었는지 표시
// 목록은 이 사이트에 넣지 않고 가족 iCloud(Recommend 레코드)에서 받습니다. (아이폰 앱이 올림)
import { esc } from '../util.js';
import { isCounted } from '../stats.js';
import { cover } from './common.js';

const CATEGORIES = [['weekly', '위클리'], ['scrap', '스크랩'], ['best', '베스트']];
const categoryLabel = (id) => CATEGORIES.find(([key]) => key === id)?.[1] ?? '';

export function initialState(now = new Date()) {
  return { category: 'weekly', groups: {}, month: now.getMonth() + 1 };
}

// ── 같은 책인지 비교 (앱 BookMatchKey와 같은 규칙) ──

export const simplified = (text) => String(text ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function matchKey({ title = '', series = '', author = '', isbn = '' }) {
  const cut = title.indexOf('시리즈');
  const known = /\s외$/.test(author ?? '') ? '' : author; // "○○ 외"는 여러 작가가 쓴 시리즈
  return {
    isbn: String(isbn ?? '').replace(/[^0-9]/g, ''),
    title: simplified(title),
    mainTitle: simplified(title.split(':')[0]),
    seriesBase: cut >= 0 ? simplified(title.slice(0, cut)) : '',
    series: simplified(series),
    authorWords: new Set(String(known ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2)),
  };
}

/** 추천도서 a가 책장의 책 b와 같은지 */
export function sameBook(a, b) {
  if (a.isbn.length === 13 && a.isbn === b.isbn) return true;
  const sameAuthor = !a.authorWords.size || !b.authorWords.size || [...a.authorWords].some((w) => b.authorWords.has(w));
  if (!sameAuthor) return false;
  if (a.seriesBase.length >= 2) {
    if (b.series.includes(a.seriesBase)) return true;
    // 제목 앞부분으로 맞출 때는 작가를 알거나 시리즈 이름이 충분히 길어야 함
    const isSure = a.seriesBase.length >= 5 || (a.authorWords.size > 0 && b.authorWords.size > 0);
    return isSure && b.title.startsWith(a.seriesBase);
  }
  if (!a.title || !b.title) return false;
  return a.title === b.title || a.mainTitle === b.title || a.title === b.mainTitle;
}

/** 멤버가 독서로 기록한 책들 ('취소' 제외): 다 읽은 횟수, 읽는 중인지 */
export function readEntries(records, member) {
  const result = new Map();
  for (const r of records) {
    if (!r.book || !isCounted(r, member, null)) continue;
    const entry = result.get(r.book.uuid) ?? { key: matchKey(r.book), count: 0, isReading: false };
    if (r.status === 'finished') entry.count += 1;
    if (r.status === 'reading') entry.isReading = true;
    result.set(r.book.uuid, entry);
  }
  return [...result.values()];
}

/** 이미 비교한 결과 (기록이 바뀌면 entries가 새로 만들어짐) */
const compared = new WeakMap();

export function readingOf(book, entries) {
  if (!compared.has(entries)) compared.set(entries, new Map());
  const results = compared.get(entries);
  if (!results.has(book)) results.set(book, compare(book, entries));
  return results.get(book);
}

function compare(book, entries) {
  book.key ??= matchKey(book);
  const found = entries.filter((e) => sameBook(book.key, e.key));
  return { count: found.reduce((t, e) => t + e.count, 0), isReading: found.some((e) => e.isReading) };
}

/** 제목·시리즈·작가·출판사에서 찾기. 띄어 쓴 낱말이 모두 들어 있어야 함 */
export function searchRecommend(books, query) {
  const words = query.split(/\s+/).map(simplified).filter(Boolean);
  if (!words.length) return [];
  return books.filter((b) => {
    b.search ??= [b.title, b.series, b.author, b.publisher].map(simplified).join('|');
    return words.every((w) => b.search.includes(w));
  });
}

/** 같은 기록·멤버로 다시 그릴 때는 만들어 둔 것을 씀 */
let lastEntries = null;
function entriesFor(records, member) {
  if (lastEntries?.records !== records || lastEntries.memberID !== member.uuid) {
    lastEntries = { records, memberID: member.uuid, entries: readEntries(records, member) };
  }
  return lastEntries.entries;
}

// ── 화면 ──

function placeText(b) {
  return [categoryLabel(b.category), b.group, b.month ? `${b.month}월${b.week ? ` ${b.week}주` : ''}` : ''].filter(Boolean).join(' · ');
}

function row(book, entries, showsPlace = false) {
  const reading = readingOf(book, entries);
  const detail = [book.author, book.publisher].filter(Boolean).join(' · ');
  return `<div class="row recommend-row">
    ${cover(book, 48)}
    <div class="row-body">
      <div class="row-title">${book.level ? `<small class="level">${esc(book.level)}</small>` : ''}${esc(book.title)}</div>
      ${book.series ? `<div class="sub">${esc(book.series)}</div>` : ''}
      ${detail ? `<div class="sub">${esc(detail)}</div>` : ''}
      ${showsPlace ? `<div class="place">${esc(placeText(book))}</div>` : ''}
    </div>
    <div class="read-badges">
      ${reading.count ? `<span class="badge read-done">${reading.count}번 읽음</span>` : ''}
      ${reading.isReading ? '<span class="badge read-now">읽는 중</span>' : ''}
    </div>
  </div>`;
}

const listCard = (books, entries, showsPlace) => `<div class="card list">${books.map((b) => row(b, entries, showsPlace)).join('')}</div>`;

const chips = (options, selected, key) => `<div class="pills">${options.map(([value, label]) => `
  <button class="${value === selected ? 'on' : ''}" data-action="recommend" data-key="${key}" data-value="${esc(value)}">${esc(label)}</button>`).join('')}</div>`;

export function render({ data, member, state }) {
  const s = state.recommend;
  const all = data.recommend;
  if (!all.length) {
    return `<div class="card empty-box">추천도서 목록이 아직 없어요.<br>
      가족 공유를 만든 아이폰에서 앱을 새 버전으로 업데이트하고 한 번 열면 여기에도 보여요.</div>`;
  }
  const entries = entriesFor(data.records, member);
  const query = state.recommendSearch.trim();
  const search = `<input type="search" class="search recommend-search" placeholder="제목·작가·출판사 검색" value="${esc(state.recommendSearch)}" data-input="recommendSearch">`;

  if (query) {
    const found = searchRecommend(all, query);
    return `${search}<h3>검색 결과 ${found.length}권</h3>
      ${found.length ? listCard(found, entries, true) : '<div class="card sub">추천도서에서 찾지 못했어요.</div>'}`;
  }

  const inCategory = all.filter((b) => b.category === s.category);
  const groups = [...new Set(inCategory.map((b) => b.group))];
  const group = groups.includes(s.groups[s.category]) ? s.groups[s.category] : groups[0];
  let list = inCategory.filter((b) => b.group === group);
  let months = '';
  let body;
  if (s.category === 'weekly') {
    const available = [...new Set(list.map((b) => b.month))].sort((a, b) => a - b);
    months = chips(available.map((m) => [m, `${m}월`]), s.month, 'month');
    list = list.filter((b) => b.month === s.month);
    const weeks = [...new Set(list.map((b) => b.week))].sort((a, b) => a - b);
    body = weeks.map((w) => `<h3>${w}주차</h3>${listCard(list.filter((b) => b.week === w), entries)}`).join('')
      || '<div class="card sub">이 달의 추천도서가 없어요.</div>';
  } else {
    body = `<h3>${esc(group)} · ${list.length}권</h3>${listCard(list, entries)}`;
  }
  return `${search}
    <div class="segmented">${CATEGORIES.map(([id, label]) => `
      <button class="${id === s.category ? 'on' : ''}" data-action="recommend" data-key="category" data-value="${id}">${label}</button>`).join('')}</div>
    ${chips(groups.map((g) => [g, g]), group, 'group')}
    ${months}
    ${body}`;
}

/** 분류·소분류·월 고르기 */
export function choose(s, key, value) {
  if (key === 'group') s.groups[s.category] = value;
  else if (key === 'month') s.month = Number(value);
  else s.category = value;
}
