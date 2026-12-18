// 학습노트: 선택한 멤버의 노트를 달마다 묶어 보여줍니다 (오늘 노트, 이번 달 합계)
import { esc, durationText, monthDayWeek, periodInterval } from '../util.js';
import { studyMinutes, studyDays, noteFor } from '../stats.js';

function noteRow(note) {
  const entries = note.entries.filter((e) => e.minutes > 0)
    .map((e) => `${e.name} ${durationText(e.minutes)}`).join(' · ');
  return `<button class="row note-row" data-action="openNote" data-id="${note.uuid}">
    <div class="row-body">
      <div class="note-head"><b>${monthDayWeek(note.date)}</b><b class="accent">${durationText(note.totalMinutes)}</b></div>
      ${entries ? `<div class="sub clamp2">${esc(entries)}</div>` : ''}
      ${note.memo ? `<div class="sub clamp1">${esc(note.memo)}</div>` : ''}
    </div>
  </button>`;
}

export function render({ data, member }) {
  const notes = data.notes.filter((n) => n.member?.uuid === member.uuid);
  const today = noteFor(member, new Date(), data.notes);
  const month = periodInterval('thisMonth');

  const groups = [];
  for (const note of notes) {
    const key = `${note.date.getFullYear()}-${note.date.getMonth()}`;
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, title: `${note.date.getFullYear()}년 ${note.date.getMonth() + 1}월`, notes: [] };
      groups.push(group);
    }
    group.notes.push(note);
  }

  const todayCard = `
    <h3>${monthDayWeek(new Date())}</h3>
    <div class="card">
      ${today
        ? `<button class="row" data-action="openNote" data-id="${today.uuid}"><span class="big ok">✓</span><div class="row-body"><b>오늘 노트</b><div class="sub">합계 ${durationText(today.totalMinutes)} · 눌러서 고치기</div></div></button>`
        : `<button class="row" data-action="writeNote"><span class="big">✎</span><div class="row-body"><b>오늘 노트 쓰기</b><div class="sub">아직 오늘 노트가 없어요</div></div></button>`}
      <div class="labeled"><span>이번 달</span><span>${durationText(studyMinutes(data.notes, member, month))} · ${studyDays(data.notes, member, month)}일 공부</span></div>
    </div>`;

  return `<div class="page narrow">
    ${todayCard}
    <button class="ghost wide" data-action="writeNote">+ 다른 날 노트 쓰기 (날짜를 골라요)</button>
    ${notes.length ? '' : `<div class="card sub">아직 쓴 학습노트가 없어요.</div>`}
    ${groups.map((g) => `
      <h3>${g.title} · ${durationText(g.notes.reduce((t, n) => t + n.totalMinutes, 0))}</h3>
      <div class="card list">${g.notes.map(noteRow).join('')}</div>`).join('')}
  </div>`;
}

/** 노트 한 장 자세히 (창) */
export function noteDetail(note) {
  return `
    <h2>${monthDayWeek(note.date)} 학습노트</h2>
    <div class="sub">${esc(note.member?.name ?? '')} · 합계 ${durationText(note.totalMinutes)}</div>
    <div class="list">
      ${note.entries.map((e) => `
        <div class="entry">
          <div class="labeled"><b>${esc(e.name || '영역 없음')}</b><span>${durationText(e.minutes)}</span></div>
          ${e.comment ? `<div class="sub">${esc(e.comment)}</div>` : ''}
        </div>`).join('') || '<div class="sub">기록한 영역이 없어요.</div>'}
    </div>
    ${note.memo ? `<h3>메모</h3><div class="memo">${esc(note.memo)}</div>` : ''}`;
}
