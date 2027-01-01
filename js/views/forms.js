// 입력 창 (6-2단계): 책 고르기, 하루 기록, 새 책 등록, 학습노트 쓰기, 도전 만들기
import { esc, num, durationText, monthDayWeek, compareText, addDays } from '../util.js';
import { LANGUAGES, STATUSES, RATING_TEXT, METRICS, SCOPES, kindInfo, seriesText, lastActivityDate, memberDisplayName, totalMinutes, lastEndPage } from '../model.js';
import { entryDefaults, nextRound, visibleCategories, dateInputValue } from '../edit.js';
import { cover, statusBadge } from './common.js';

const memberOptions = (data, selectedID) => data.members.map((m) =>
  `<option value="${m.uuid}" ${m.uuid === selectedID ? 'selected' : ''}>${esc(memberDisplayName(m))}</option>`).join('');

const ratingOptions = (rating) => RATING_TEXT.map((text, i) =>
  `<option value="${i}" ${i === rating ? 'selected' : ''}>${i ? `${'★'.repeat(i)} ${text}` : text}</option>`).join('');

function radios(name, options, selected) {
  return `<div class="segmented radios">${options.map(([value, label]) => `
    <label><input type="radio" name="${name}" value="${esc(value)}" ${String(value) === String(selected) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}</div>`;
}

const formFoot = (label, extra = '') => `
  <p class="form-error" hidden></p>
  <div class="form-foot">${extra}<span class="spacer"></span><button type="submit" class="primary">${label}</button></div>`;

const bookSearchText = (b) => [b.title, b.series, b.volume, b.author, b.publisher].join(' ').toLowerCase();

// ── 책 고르기 ──

/** 한 번에 보여주는 책 수 (나머지는 찾기로) */
const PICK_LIMIT = 100;

export function pickBook(ctx, kind) {
  const allowMedia = kind === 'backgroundListening';
  return `
    <h2>${kindInfo(kind).label} 기록하기</h2>
    <div class="sub">${esc(ctx.member.name)} · 기록할 책을 골라 주세요</div>
    <div class="form-line">
      <input class="search" type="search" placeholder="책장에서 찾기 (제목·시리즈·저자)" data-filter="pick-list" autocomplete="off">
      <button class="ghost" data-action="newBook" data-kind="${kind}">+ 새 ${allowMedia ? '책·영상' : '책'} 등록</button>
    </div>
    <div class="list pick-list">${pickList(ctx, kind, '')}</div>`;
}

/** 책 고르기 목록. 찾는 낱말이 모두 들어 있는 책만 */
export function pickList(ctx, kind, query) {
  const { data, member } = ctx;
  const allowMedia = kind === 'backgroundListening';
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (book) => {
    if (!words.length) return true;
    const text = bookSearchText(book);
    return words.every((w) => text.includes(w));
  };
  const mine = data.records
    .filter((r) => r.member?.uuid === member.uuid && r.kind === kind && r.book && (r.status === 'reading' || r.status === 'paused'))
    .sort((a, b) => lastActivityDate(b) - lastActivityDate(a));
  const mineIDs = new Set(mine.map((r) => r.book.uuid));
  const shownMine = mine.filter((r) => matches(r.book));
  const others = data.books
    .filter((b) => (allowMedia || b.source !== 'media') && !mineIDs.has(b.uuid) && matches(b))
    .sort((a, b) => b.createdAt - a.createdAt || compareText(a.title, b.title));

  const row = (book, extra = '') => `
    <button class="row pick-row" data-action="pickBook" data-id="${book.uuid}" data-kind="${kind}">
      ${cover(book, 32)}
      <div class="row-body"><div class="row-title">${esc(book.title)}</div>
        ${seriesText(book) ? `<div class="sub">${esc(seriesText(book))}</div>` : ''}
        ${extra}
      </div>
    </button>`;
  const more = (count) => (count > PICK_LIMIT ? `<div class="entry sub">${num(count - PICK_LIMIT)}권이 더 있어요. 위에서 찾아 주세요.</div>` : '');

  if (!shownMine.length && !others.length) {
    return `<div class="entry sub">${words.length ? '찾는 책이 없어요. 새 책을 등록해 주세요.' : '책장에 책이 없어요. 새 책을 등록해 주세요.'}</div>`;
  }
  return `
    ${shownMine.length ? `<div class="group-title">이어서 기록</div>${shownMine.slice(0, PICK_LIMIT).map((r) => row(r.book, `<div class="meta">${statusBadge(r.status)}<span class="sub">${r.round}회차</span></div>`)).join('')}${more(shownMine.length)}` : ''}
    ${others.length ? `<div class="group-title">책장</div>${others.slice(0, PICK_LIMIT).map((b) => row(b)).join('')}${more(others.length)}` : ''}`;
}

// ── 하루 기록 ──

export function entryForm(ctx, { book, kind, memberID }) {
  const { data } = ctx;
  const member = data.members.find((m) => m.uuid === memberID) ?? ctx.member;
  const { active, values } = entryDefaults(data, member, book, kind);
  const isReading = kind === 'reading';
  const round = active ? active.round : nextRound(data, member, book, kind);

  let roundText;
  if (active) {
    roundText = kind === 'reading' ? `${round}회차 이어서 기록 (지금까지 ${lastEndPage(active)}쪽)`
      : kind === 'focusedListening' ? `${round}회차 이어서 기록 (지금까지 ${durationText(totalMinutes(active))})`
        : `지금까지 ${durationText(totalMinutes(active))} 들었어요`;
  } else {
    roundText = kind === 'reading' ? (round === 1 ? '처음 읽는 책' : `${round}회차 다시 읽기`)
      : kind === 'focusedListening' ? (round === 1 ? '처음 듣는 책' : `${round}회차 다시 듣기`) : '처음 듣는 기록';
  }

  const amount = isReading ? `
    <h3>읽은 쪽</h3>
    <div class="card">
      <div class="field-row">
        <label>시작 쪽 <input type="number" name="startPage" min="1" inputmode="numeric" value="${values.startPage}"></label>
        <span>~</span>
        <label>끝 쪽 <input type="number" name="endPage" min="1" inputmode="numeric" value="${values.endPage}"></label>
      </div>
      <div class="sub">${book.pageCount > 0 ? `전체 ${book.pageCount}쪽` : '전체 쪽수를 모르는 책이에요'} · 쪽수 없이 상태만 바꿔도 돼요</div>
    </div>` : `
    <h3>들은 시간</h3>
    <div class="card">
      <div class="field-row">
        <label>오늘 <input type="number" name="minutes" min="0" max="1440" inputmode="numeric" value="${values.minutes}"> 분</label>
      </div>
      ${kind === 'focusedListening' && book.audioMinutes === 0 ? `
        <div class="field-row"><label>오디오 전체 길이 <input type="number" name="audioLength" min="0" inputmode="numeric"> 분</label></div>
        <div class="sub">한 번 넣으면 책장에 저장돼 가족 모두 진행률을 볼 수 있어요.</div>`
        : kind === 'focusedListening' ? `<div class="sub">오디오 전체 ${book.audioMinutes}분</div>` : ''}
    </div>`;

  return `
    <form data-submit="saveEntry" data-book="${book.uuid}" data-kind="${kind}">
      <div class="book-head">
        ${cover(book, 56)}
        <div><h2>${esc(book.title)}</h2>
          ${seriesText(book) ? `<div class="sub">${esc(seriesText(book))}</div>` : ''}
          <div class="small accent">${kindInfo(kind).label} · ${esc(roundText)}</div>
        </div>
      </div>
      <div class="card">
        <label class="labeled"><span>멤버</span><select name="member" data-change="entryMember">${memberOptions(data, member.uuid)}</select></label>
        <label class="labeled"><span>날짜</span><input type="date" name="date" value="${dateInputValue()}" max="${dateInputValue(addDays(new Date(), 1))}" required></label>
      </div>
      ${amount}
      ${kind !== 'backgroundListening' ? `<h3>상태</h3>${radios('status', STATUSES.map((s) => [s.id, s.label]), values.status)}` : ''}
      <h3>${isReading ? '책 평가' : '평가'}</h3>
      <div class="card">
        <label class="labeled"><span>별점</span><select name="rating">${ratingOptions(values.rating)}</select></label>
        <textarea name="review" rows="2" placeholder="한 줄 감상 (선택)">${esc(values.review)}</textarea>
      </div>
      ${formFoot('저장')}
    </form>`;
}

// ── 새 책 등록 ──

export function bookForm(ctx, { kind, draft = {}, results = null, searching = false, query = '' }) {
  const { data } = ctx;
  const language = draft.language ?? 'korean';
  const allowMedia = kind === 'backgroundListening';
  const levels = data.levels.filter((l) => l.language === language).sort((a, b) => a.sortOrder - b.sortOrder);
  const genres = [...data.genres].sort((a, b) => a.sortOrder - b.sortOrder);
  const value = (key) => esc(draft[key] ?? '');

  const resultList = results === null ? '' : results.length === 0
    ? '<div class="card sub">찾은 책이 없어요. 아래에 직접 입력해 주세요.</div>'
    : `<div class="list">${results.map((r, i) => `
        <button class="row pick-row" data-action="useResult" data-index="${i}">
          ${r.thumbnail ? `<span class="cover" style="width:32px;height:45px"><img src="${esc(r.thumbnail)}" alt="" referrerpolicy="no-referrer"></span>` : cover(null, 32)}
          <div class="row-body"><div class="row-title">${esc(r.title)}</div>
            <div class="sub">${esc([r.author, r.publisher, r.pageCount ? `${r.pageCount}쪽` : ''].filter(Boolean).join(' · '))}</div>
          </div>
        </button>`).join('')}</div>`;

  return `
    <h2>새 책 등록</h2>
    <form data-submit="searchBook" class="form-line">
      <input class="search" type="search" name="query" value="${esc(query)}" placeholder="제목이나 ISBN으로 찾기" autocomplete="off">
      <button class="ghost" type="submit" ${searching ? 'disabled' : ''}>${searching ? '찾는 중…' : '찾기'}</button>
    </form>
    ${resultList}
    <form data-submit="saveBook" data-kind="${kind}">
      <input type="hidden" name="fromSearch" value="${draft.fromSearch ? '1' : ''}">
      <input type="hidden" name="thumbnail" value="${value('thumbnail')}">
      <h3>책 정보 ${draft.fromSearch ? '<span class="sub">(찾은 내용을 고칠 수 있어요)</span>' : ''}</h3>
      <div class="card">
        ${allowMedia ? `<label class="toggle"><input type="checkbox" name="isMedia" ${draft.isMedia ? 'checked' : ''}> 책이 아닌 영상·음원 (제목만 등록)</label>` : ''}
        <label class="field">제목 <input name="title" value="${value('title')}" required></label>
        <div class="field-row">
          <label class="field">시리즈 <input name="series" value="${value('series')}"></label>
          <label class="field short">권 <input name="volume" value="${value('volume')}"></label>
        </div>
        <div class="field-row">
          <label class="field">저자 <input name="author" value="${value('author')}"></label>
          <label class="field">출판사 <input name="publisher" value="${value('publisher')}"></label>
        </div>
        <div class="field-row">
          <label class="field short">쪽수 <input type="number" min="0" name="pageCount" value="${value('pageCount')}"></label>
          <label class="field short">오디오 길이(분) <input type="number" min="0" name="audioMinutes" value="${value('audioMinutes')}"></label>
        </div>
        <label class="field">ISBN (선택) <input name="isbn" value="${value('isbn')}" inputmode="numeric"></label>
      </div>
      <h3>분류</h3>
      <div class="card">
        <div class="field-label">언어</div>
        ${radios('language', LANGUAGES.map((l) => [l.id, l.label]), language)}
        <label class="labeled"><span>책단계</span><select name="levelID"><option value="">없음</option>${levels.map((l) =>
          `<option value="${l.uuid}" ${l.uuid === draft.levelID ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        <label class="labeled"><span>영역</span><select name="genreID"><option value="">없음</option>${genres.map((g) =>
          `<option value="${g.uuid}" ${g.uuid === draft.genreID ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
        <div class="sub">같은 시리즈 책이 있으면 책단계를 이어받아요. 언어를 바꾸면 그 언어의 책단계가 보여요.</div>
      </div>
      ${formFoot('등록하고 기록하기', `<button type="button" class="ghost" data-action="backToPick" data-kind="${kind}">← 책 고르기</button>`)}
    </form>`;
}

// ── 기록 고치기 (자세히 창 아래쪽) ──

export function recordEditor(record) {
  const showsStatus = record.kind !== 'backgroundListening';
  return `
    <form data-submit="updateRecord" data-id="${record.uuid}">
      <h3>${showsStatus ? '상태와 평가 고치기' : '평가 고치기'}</h3>
      ${showsStatus ? radios('status', STATUSES.map((s) => [s.id, s.label]), record.status) : ''}
      <div class="card">
        <label class="labeled"><span>별점</span><select name="rating">${ratingOptions(record.rating)}</select></label>
        <textarea name="review" rows="2" placeholder="한 줄 감상 (선택)">${esc(record.review)}</textarea>
      </div>
      ${formFoot('고친 내용 저장', `<button type="button" class="danger" data-action="deleteRecord" data-id="${record.uuid}">이 기록 삭제</button>`)}
    </form>`;
}

// ── 학습노트 ──

export function noteForm(ctx, { memberID, date, note }) {
  const { data } = ctx;
  const member = data.members.find((m) => m.uuid === memberID) ?? ctx.member;
  const categories = visibleCategories(data, note, member);
  const entryFor = (category) => note?.entries.find((e) => e.category?.uuid === category.uuid);
  const total = note?.totalMinutes ?? 0;

  return `
    <form data-submit="saveNote" data-note="${note?.uuid ?? ''}">
      <h2>${monthDayWeek(date)} 학습노트</h2>
      <div class="sub">${note ? `쓴 노트를 고쳐요 · 합계 ${durationText(total)}` : '새 노트'}</div>
      <div class="card">
        <label class="labeled"><span>멤버</span><select name="member" data-change="noteReload">${memberOptions(data, member.uuid)}</select></label>
        <label class="labeled"><span>날짜</span><input type="date" name="date" value="${dateInputValue(date)}" data-change="noteReload" required></label>
      </div>
      <h3>영역별 시간</h3>
      <div class="card list">
        ${categories.length ? categories.map((c) => {
          const entry = entryFor(c);
          return `<div class="entry study-entry">
            <div class="field-row">
              <b class="grow">${esc(c.name)}</b>
              <label class="hm"><input type="number" min="0" max="24" inputmode="numeric" name="hr-${c.uuid}" value="${entry?.minutes ? Math.floor(entry.minutes / 60) : ''}" placeholder="0"> 시간</label>
              <label class="hm"><input type="number" min="0" inputmode="numeric" name="min-${c.uuid}" value="${entry?.minutes ? entry.minutes % 60 : ''}" placeholder="0"> 분</label>
            </div>
            <input name="com-${c.uuid}" value="${esc(entry?.comment ?? '')}" placeholder="코멘트 (선택)">
          </div>`;
        }).join('') : '<div class="entry sub">이 멤버가 쓰는 학습노트 영역이 없어요. 아이폰 앱의 설정에서 정해 주세요.</div>'}
      </div>
      <h3>메모</h3>
      <textarea name="memo" rows="3" placeholder="오늘의 메모 (선택)">${esc(note?.memo ?? '')}</textarea>
      ${formFoot('저장', note ? `<button type="button" class="danger" data-action="deleteNote" data-id="${note.uuid}">노트 삭제</button>` : '')}
    </form>`;
}

// ── 도전 ──

export function goalForm(ctx, { goal }) {
  const { data, member } = ctx;
  const now = new Date();
  const metric = goal?.metric ?? 'books';
  const scope = goal?.scope ?? 'all';
  const start = goal?.startDate ?? new Date(now.getFullYear(), now.getMonth(), 1);
  const end = goal?.endDate ?? new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return `
    <form data-submit="saveGoal" data-id="${goal?.uuid ?? ''}">
      <h2>${goal ? '도전 수정' : '새 도전'}</h2>
      <div class="card">
        <label class="labeled"><span>누구의 도전</span><select name="member">${memberOptions(data, goal?.member?.uuid ?? member.uuid)}</select></label>
        <label class="labeled"><span>종류</span><select name="metric" data-change="goalMetric">${Object.entries(METRICS).map(([id, m]) =>
          `<option value="${id}" ${id === metric ? 'selected' : ''}>${m.label}</option>`).join('')}</select></label>
        <div class="goal-scope" ${metric === 'studyMinutes' ? 'hidden' : ''}>
          ${radios('scope', Object.entries(SCOPES).map(([id, s]) => [id, s.label]), scope)}
        </div>
        <label class="labeled"><span>목표</span><span><input type="number" name="target" min="1" inputmode="numeric" value="${goal?.target ?? ''}" required> <span class="goal-unit">${METRICS[metric].unit}</span></span></label>
        <div class="sub">듣기·학습 시간은 분으로 넣어요 (예: 10시간 = 600분).</div>
      </div>
      <h3>기간</h3>
      <div class="card">
        <div class="form-line">
          <button type="button" class="ghost" data-action="goalPeriod" data-period="month">이번 달</button>
          <button type="button" class="ghost" data-action="goalPeriod" data-period="year">올해</button>
          <button type="button" class="ghost" data-action="goalPeriod" data-period="30">오늘부터 30일</button>
        </div>
        <label class="labeled"><span>시작일</span><input type="date" name="startDate" value="${dateInputValue(start)}" required></label>
        <label class="labeled"><span>마지막 날</span><input type="date" name="endDate" value="${dateInputValue(end)}" required></label>
        <div class="sub">시작일과 마지막 날을 모두 포함해서 세요.</div>
      </div>
      <h3>이름 (선택)</h3>
      <input class="wide" name="title" value="${esc(goal?.title ?? '')}" placeholder="예: 겨울방학 100권 읽기">
      ${formFoot('저장', goal ? `<button type="button" class="danger" data-action="deleteGoal" data-id="${goal.uuid}">이 도전 삭제</button>` : '')}
    </form>`;
}

