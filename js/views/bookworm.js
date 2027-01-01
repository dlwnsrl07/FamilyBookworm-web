// 책벌레: 독서·집중듣기·흘려듣기 기록 목록 (언어·상태·기간 필터, 검색, 정렬)
import { esc, num, durationText, periodInterval, compareText } from '../util.js';
import { KINDS, LANGUAGES, STATUSES, kindInfo, lastActivityDate, totalMinutes } from '../model.js';
import { totals, minutes, hasActivity } from '../stats.js';
import { recordRow, segmented } from './common.js';
import * as recommend from './recommend.js';

/** 한 번에 보여주는 기록 수 (나머지는 '더 보기') */
export const PAGE = 200;

export const initialState = {
  /** 'records' 내 기록 / 'recommend' 책추천 */
  mode: 'records', recommend: recommend.initialState(), recommendSearch: '',
  kind: 'reading', language: null, status: null, period: 'all', sort: 'recent', search: '', limit: PAGE,
};

const SORTS = (kind) => [
  ['recent', '최근순'], ['rating', '평점순'], ['amount', kind === 'reading' ? '쪽수순' : '시간순'], ['title', '제목순'],
];

export function filtered(data, member, s) {
  const interval = periodInterval(s.period);
  const query = s.search.trim().toLowerCase();
  const list = data.records.filter((r) => {
    if (r.kind !== s.kind || r.member?.uuid !== member.uuid) return false;
    if (s.language && r.book?.language !== s.language) return false;
    if (s.status && r.status !== s.status) return false;
    if (!hasActivity(r, interval)) return false;
    if (query) {
      const text = `${r.book?.title ?? ''} ${r.book?.series ?? ''} ${r.book?.author ?? ''}`.toLowerCase();
      if (!text.includes(query)) return false;
    }
    return true;
  });
  switch (s.sort) {
    case 'rating': return list.sort((a, b) => b.rating - a.rating);
    case 'amount':
      return s.kind === 'reading'
        ? list.sort((a, b) => (b.book?.pageCount ?? 0) - (a.book?.pageCount ?? 0))
        : list.sort((a, b) => totalMinutes(b) - totalMinutes(a));
    case 'title': return list.sort((a, b) => compareText(a.book?.title, b.book?.title));
    default: return list.sort((a, b) => lastActivityDate(b) - lastActivityDate(a));
  }
}

export function render(ctx) {
  const mode = segmented('mode', [['records', '내 기록'], ['recommend', '책추천']], ctx.state.mode);
  return `<div class="page narrow">${mode}${ctx.state.mode === 'recommend' ? recommend.render(ctx) : recordsPage(ctx)}</div>`;
}

function recordsPage({ data, member, state: s }) {
  const kind = kindInfo(s.kind);
  const list = filtered(data, member, s);

  const totalsRow = LANGUAGES.map((l) => {
    if (s.kind === 'reading') {
      const t = totals(data.records, member, l.id, null);
      return `<div><div class="sub">${l.label}</div><b>${t.books}권 완독</b><div class="sub">${num(t.pages)}쪽</div></div>`;
    }
    return `<div><div class="sub">${l.label}</div><b>${durationText(minutes(data.records, s.kind, member, l.id, null))}</b></div>`;
  }).join('');

  const select = (key, options, value) => `
    <select data-change="set" data-key="${key}">
      ${options.map(([v, label]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(label)}</option>`).join('')}
    </select>`;

  return `
    ${segmented('kind', KINDS.map((k) => [k.id, k.label]), s.kind)}
    <button class="primary wide add-button" data-action="addRecord" data-kind="${s.kind}">+ ${kind.label} 기록하기</button>
    <div class="card">
      <div class="sub b">${esc(member.name)}의 전체 ${kind.label}</div>
      <div class="two">${totalsRow}</div>
    </div>
    <div class="card filters">
      ${segmented('language', [['null', '전체'], ...LANGUAGES.map((l) => [l.id, l.label])], s.language ?? 'null')}
      <div class="filter-line">
        ${s.kind !== 'backgroundListening' ? select('status', [['null', '모든 상태'], ...STATUSES.map((x) => [x.id, x.label])], s.status ?? 'null') : ''}
        ${select('period', [['all', '전체 기간'], ['thisYear', '올해'], ['thisMonth', '이번 달']], s.period)}
        <span class="spacer"></span>
        ${select('sort', SORTS(s.kind), s.sort)}
      </div>
      <input type="search" class="search" placeholder="제목·시리즈·작가 검색" value="${esc(s.search)}" data-input="search">
    </div>
    <h3>${num(list.length)}개 기록</h3>
    <div class="card list">
      ${list.length ? list.slice(0, s.limit).map((r) => recordRow(r)).join('') : `<div class="sub pad">조건에 맞는 기록이 없어요.</div>`}
    </div>
    ${list.length > s.limit ? `<button class="ghost wide" data-action="moreRecords">더 보기 (${num(list.length - s.limit)}개 남음)</button>` : ''}`;
}
