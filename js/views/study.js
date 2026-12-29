// 학습노트: '쓰기'(출석 달력에서 날짜를 골라 쓰기)와 '보기'(한 달 노트 읽기)
import { esc, durationText, monthDayWeek, monthInterval, startOfDay, isIn } from '../util.js';
import { studyMinutes, dailyAverage, noteFor, attendedDays, isMissed, isWritten } from '../stats.js';
import { visibleCategories } from '../edit.js';
import { segmented } from './common.js';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 처음 열 때: 쓰기 화면, 이번 달, 오늘 */
export function initialState() {
  const now = new Date();
  return { mode: 'write', year: now.getFullYear(), month: now.getMonth() + 1, day: startOfDay(now).getTime() };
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

function calendar({ data, member, state: s }) {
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
      time === today && 'today', time === s.day && 'on'].filter(Boolean).join(' ');
    const label = `${monthDayWeek(date)}${isDone ? ', 쓴 날' : missed ? ', 안 쓴 날' : ''}`;
    return `<button class="${classes}" data-action="set" data-key="day" data-value="${time}" aria-label="${label}" aria-pressed="${time === s.day}" ${time > today ? 'disabled' : ''}><span>${i + 1}</span></button>`;
  }).join('');

  return `<div class="card" style="--c:${member.color}">
    ${monthStepper(s)}
    <div class="cal">
      ${WEEKDAYS.map((name, i) => `<div class="cal-head w${i}">${name}</div>`).join('')}
      ${'<div></div>'.repeat(blanks)}${cells}
    </div>
    <div class="cal-legend sub"><span><i class="done"></i>쓴 날 ${done}일</span><span><i class="missed"></i>안 쓴 날 ${missedCount}일</span></div>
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

  return `${calendar(ctx)}
    <h3>${monthDayWeek(day)}${note ? ` · 합계 ${durationText(note.totalMinutes)}` : ''}</h3>
    <button class="primary wide add-button" data-action="writeNote" data-date="${s.day}">${note ? '이날 노트 고치기' : '이날 노트 쓰기'}</button>
    ${rows ? `<div class="card list">${rows}</div>` : ''}`;
}

// ── 보기: 한 달 요약 + 노트 내용 ──

function readPage({ data, member, state: s }) {
  const interval = monthInterval(s.year, s.month);
  const notes = data.notes
    .filter((n) => n.member?.uuid === member.uuid && isIn(interval, n.date))
    .sort((a, b) => b.date - a.date);

  return `<div class="card">
      ${monthStepper(s)}
      <div class="labeled"><span>학습 시간</span><span>${durationText(studyMinutes(data.notes, member, interval))}</span></div>
      <div class="labeled"><span>일 평균</span><span>${durationText(dailyAverage(data.notes, member, interval))}</span></div>
      <div class="labeled"><span>쓴 날</span><span>${notes.filter(isWritten).length}일</span></div>
    </div>
    ${notes.length ? '' : '<div class="card sub">이 달에 쓴 학습노트가 없어요.</div>'}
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
