// 학습노트: '쓰기'(출석 달력에서 날짜를 골라 쓰기)와 '보기'(기간을 골라 읽기)
import { esc, durationText, monthDayWeek, monthDay, monthInterval, startOfDay, addDays, isIn } from '../util.js';
import { studyMinutes, dailyAverage, noteFor, attendedDays, isMissed, isWritten, weekInterval, studyWeeks, studyByCategory, readBooks } from '../stats.js';
import { visibleCategories, dateInputValue } from '../edit.js';
import { hBars, SERIES_COLORS } from '../charts.js';
import { segmented, cover } from './common.js';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 처음 열 때: 쓰기 화면, 이번 달, 오늘. 보기는 한 달, 직접 고르는 기간은 오늘까지 7일 */
export function initialState() {
  const now = new Date();
  const today = startOfDay(now);
  return {
    mode: 'write', year: now.getFullYear(), month: now.getMonth() + 1, day: today.getTime(),
    range: 'month', start: addDays(today, -6).getTime(), end: today.getTime(), picksEnd: false,
  };
}

export function render(ctx) {
  const { state: s } = ctx;
  return `<div class="page narrow">
    ${segmented('mode', [['write', '쓰기'], ['read', '보기']], s.mode)}
    ${s.mode === 'read' ? readPage(ctx) : writePage(ctx)}
  </div>`;
}

function monthStepper(s) {
  const now = new Date();
  const isLast = s.year > now.getFullYear() || (s.year === now.getFullYear() && s.month >= now.getMonth() + 1);
  return `<div class="stepper">
    <button data-action="step" data-key="month" data-delta="-1" aria-label="지난달">‹</button>
    <b>${s.year}년 ${s.month}월</b>
    <button data-action="step" data-key="month" data-delta="1" aria-label="다음 달" ${isLast ? 'disabled' : ''}>›</button>
  </div>`;
}

// ── 쓰기: 출석 달력 + 고른 날 ──

/** isOn: 테두리로 표시할 날인지, action: 날짜를 눌렀을 때, extra: 달력 아래에 넣을 내용 */
function calendar({ data, member, state: s }, { isOn, action = 'data-action="set" data-key="day"', extra = '' }) {
  const attended = attendedDays(data.notes, member);
  const today = startOfDay(new Date()).getTime();
  const count = new Date(s.year, s.month, 0).getDate();
  const blanks = new Date(s.year, s.month - 1, 1).getDay();
  let done = 0;
  let missedCount = 0;

  const cells = Array.from({ length: count }, (_, i) => {
    const date = new Date(s.year, s.month - 1, i + 1);
    const time = date.getTime();
    const isDone = attended.has(time);
    const missed = isMissed(date, attended);
    if (isDone) done += 1;
    if (missed) missedCount += 1;
    const classes = ['cal-day', `w${date.getDay()}`, isDone && 'done', missed && 'missed',
      time === today && 'today', isOn(time) && 'on'].filter(Boolean).join(' ');
    const label = `${monthDayWeek(date)}${isDone ? ', 쓴 날' : missed ? ', 안 쓴 날' : ''}`;
    return `<button class="${classes}" ${action} data-value="${time}" aria-label="${label}" aria-pressed="${isOn(time)}" ${time > today ? 'disabled' : ''}><span>${i + 1}</span></button>`;
  }).join('');

  return `<div class="card" style="--c:${member.color}">
    ${monthStepper(s)}
    <div class="cal">
      ${WEEKDAYS.map((name, i) => `<div class="cal-head w${i}">${name}</div>`).join('')}
      ${'<div></div>'.repeat(blanks)}${cells}
    </div>
    <div class="cal-legend sub"><span><i class="done"></i>쓴 날 ${done}일</span><span><i class="missed"></i>안 쓴 날 ${missedCount}일</span></div>
    ${extra}
  </div>`;
}

function writePage(ctx) {
  const { data, member, state: s } = ctx;
  const day = new Date(s.day);
  const note = noteFor(member, day, data.notes);

  const rows = visibleCategories(data, note, member).map((c) => {
    const entry = note?.entries.find((e) => e.category?.uuid === c.uuid);
    const written = !!entry && (entry.minutes > 0 || !!entry.comment);
    const status = !written ? '아직 안 씀' : entry.minutes > 0 ? durationText(entry.minutes) : '코멘트만';
    return `<div class="labeled"><span class="${written ? '' : 'sub-color'}"><span class="mark ${written ? 'ok' : ''}">${written ? '✓' : '○'}</span>${esc(c.name)}</span><span class="sub">${status}</span></div>`;
  }).join('');

  return `${calendar(ctx, { isOn: (time) => time === s.day })}
    <h3>${monthDayWeek(day)}${note ? ` · 합계 ${durationText(note.totalMinutes)}` : ''}</h3>
    <button class="primary wide add-button" data-action="writeNote" data-date="${s.day}">${note ? '이날 노트 고치기' : '이날 노트 쓰기'}</button>
    ${rows ? `<div class="card list">${rows}</div>` : ''}`;
}

// ── 보기: 달력·기간 고르기 + 합계 + 읽은 한글책 + 주별 통계 + 노트 내용 ──

/** 고른 기간 (끝 제외) */
function readInterval(s) {
  if (s.range === 'day') return { start: new Date(s.day), end: addDays(new Date(s.day), 1) };
  if (s.range === 'custom') return { start: new Date(s.start), end: addDays(new Date(s.end), 1) };
  return monthInterval(s.year, s.month);
}

/** 보기 달력에서 날짜를 누르면: 기간 선택은 시작일 → 마지막 날 차례로, 나머지는 그날 하루 보기 */
export function pickReadDay(s, time) {
  if (s.range !== 'custom') {
    s.day = time;
    s.range = 'day';
  } else if (s.picksEnd) {
    [s.start, s.end] = time < s.start ? [time, s.start] : [s.start, time];
    s.picksEnd = false;
  } else {
    s.start = time;
    s.end = time;
    s.picksEnd = true;
  }
}

/** 날짜 칸에서 시작일·마지막 날을 직접 고름 (오늘 뒤로는 못 감) */
export function setReadDate(s, key, date) {
  const time = Math.min(startOfDay(date).getTime(), startOfDay(new Date()).getTime());
  s[key] = time;
  if (key === 'start') s.end = Math.max(s.end, time);
  else s.start = Math.min(s.start, time);
  s.picksEnd = false;
  showMonthOf(s, time);
}

/** 하루씩 넘기기 */
export function moveReadDay(s, delta) {
  const next = addDays(new Date(s.day), delta);
  s.day = Math.min(next.getTime(), startOfDay(new Date()).getTime());
  showMonthOf(s, s.day);
}

function showMonthOf(s, time) {
  const date = new Date(time);
  s.year = date.getFullYear();
  s.month = date.getMonth() + 1;
}

/** 올해가 아닌 날이 있으면 연도까지 (2025년 12월 30일 ~ 2026년 1월 3일) */
function periodTitle(start, end) {
  const year = new Date().getFullYear();
  const withYear = start.getFullYear() !== year || end.getFullYear() !== year;
  const text = (date) => (withYear ? `${date.getFullYear()}년 ` : '') + monthDay(date);
  return `${text(start)} ~ ${text(end)}`;
}

function rangeControls(s) {
  const today = startOfDay(new Date()).getTime();
  if (s.range === 'day') {
    return `<div class="stepper read-controls">
      <button data-action="readDayStep" data-delta="-1" aria-label="전날">‹</button>
      <b>${monthDayWeek(new Date(s.day))}</b>
      <button data-action="readDayStep" data-delta="1" aria-label="다음 날" ${s.day >= today ? 'disabled' : ''}>›</button>
    </div>`;
  }
  if (s.range === 'custom') {
    const max = dateInputValue(new Date(today));
    return `<div class="read-controls date-range">
      <input type="date" data-change="readDate" data-key="start" aria-label="시작일" max="${max}" value="${dateInputValue(new Date(s.start))}">
      <span>~</span>
      <input type="date" data-change="readDate" data-key="end" aria-label="마지막 날" max="${max}" value="${dateInputValue(new Date(s.end))}">
    </div>
    <div class="sub center">${s.picksEnd ? '이제 달력에서 마지막 날을 눌러 주세요.' : '달력에서 시작일과 마지막 날을 차례로 눌러도 돼요.'}</div>`;
  }
  return '<div class="sub center read-controls">날짜를 누르면 그날 하루만 볼 수 있어요.</div>';
}

function booksCard(data, member, interval) {
  const books = readBooks(data.records, member, 'korean', interval);
  return `<h3>읽은 한글책${books.length ? ` · ${books.length}권` : ''}</h3>
    <div class="card">${books.length ? `<div class="cover-strip">${books.map((x) => `
      <div class="cover-item">${cover(x.book, 64)}
        <div class="clamp2">${esc(x.book.title)}</div>
        <div class="sub">${[x.pages > 0 && `${x.pages}쪽`, x.isFinished && '다 읽음'].filter(Boolean).join('<br>')}</div>
      </div>`).join('')}</div>` : '<span class="sub">이 기간에 책벌레에 기록한 한글책이 없어요.</span>'}</div>`;
}

/** 주별 통계. 하루 보기에서는 그날이 들어 있는 한 주 전체 */
function weeksCard(data, member, s, interval) {
  const target = s.range === 'day' ? weekInterval(new Date(s.day)) : interval;
  const weeks = studyWeeks(data.notes, member, target);
  const names = studyByCategory(data.notes, member, target).map((x) => x.name);
  const color = (name) => SERIES_COLORS[names.indexOf(name) % SERIES_COLORS.length];
  return `<h3>${s.range === 'day' ? '이날이 있는 주' : '주별 통계'}</h3>
    <div class="card list">${weeks.length ? weeks.map((w) => `<div class="entry">
      <div class="note-head"><b>${monthDay(w.interval.start)} ~ ${monthDay(addDays(w.interval.end, -1))}</b><b>${durationText(w.minutes)}</b></div>
      <div class="sub week-sub">하루 평균 ${durationText(w.dailyAverage)} · 공부한 날 ${w.days}일</div>
      ${hBars(w.items.map((x) => ({ ...x, color: color(x.name) })), durationText)}
    </div>`).join('') : '<div class="entry sub">이 기간에는 학습 시간이 없어요.</div>'}</div>
    <p class="sub foot">월요일부터 일요일까지 한 주로 세요. 시간이 없는 주는 빼고 보여줘요.</p>`;
}

function readPage(ctx) {
  const { data, member, state: s } = ctx;
  const interval = readInterval(s);
  const notes = data.notes
    .filter((n) => n.member?.uuid === member.uuid && isIn(interval, n.date))
    .sort((a, b) => b.date - a.date);
  const isOn = (time) => (s.range === 'day' ? time === s.day : s.range === 'custom' && time >= s.start && time <= s.end);
  const title = s.range === 'day' ? monthDayWeek(new Date(s.day))
    : s.range === 'custom' ? periodTitle(new Date(s.start), new Date(s.end)) : `${s.year}년 ${s.month}월`;

  return `${segmented('range', [['day', '하루'], ['month', '한 달'], ['custom', '기간 선택']], s.range)}
    ${calendar(ctx, { isOn, action: 'data-action="readDay"', extra: rangeControls(s) })}
    <h3>${title}</h3>
    <div class="card">
      <div class="labeled"><span>학습 시간</span><span>${durationText(studyMinutes(data.notes, member, interval))}</span></div>
      ${s.range === 'day' ? '' : `<div class="labeled"><span>일 평균</span><span>${durationText(dailyAverage(data.notes, member, interval))}</span></div>
      <div class="labeled"><span>쓴 날</span><span>${notes.filter(isWritten).length}일</span></div>`}
    </div>
    ${booksCard(data, member, interval)}
    ${weeksCard(data, member, s, interval)}
    ${notes.length ? '' : '<div class="card sub">이 기간에 쓴 학습노트가 없어요.</div>'}
    ${notes.map((n) => `
      <h3 class="with-button"><span>${monthDayWeek(n.date)} · ${durationText(n.totalMinutes)}</span>
        <button class="ghost" data-action="openNote" data-id="${n.uuid}">고치기</button></h3>
      <div class="card list">
        ${n.entries.map((e) => `<div class="entry">
          <div class="note-head"><b>${esc(e.name || '영역 없음')}</b><span class="sub">${e.minutes > 0 ? durationText(e.minutes) : ''}</span></div>
          ${e.comment ? `<div class="sub pre">${esc(e.comment)}</div>` : ''}
        </div>`).join('')}
        ${n.memo ? `<div class="entry"><div class="sub b">메모</div><div class="pre">${esc(n.memo)}</div></div>` : ''}
        ${!n.entries.length && !n.memo ? '<div class="entry sub">적은 내용이 없어요.</div>' : ''}
      </div>`).join('')}`;
}
