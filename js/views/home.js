// 홈: 선택한 멤버의 이번 달/올해 합계, 진행 중인 도전, 읽는 중인 책, 가족 전체(올해)
import { esc, num, durationText, periodInterval } from '../util.js';
import { LANGUAGES, lastActivityDate, lastEndPage, totalPages, progress, memberDisplayName } from '../model.js';
import { totals, minutes, studyMinutes, goalProgress } from '../stats.js';
import { avatar, cover, goalCard, progressBar, emptyBox } from './common.js';

const totalsText = (t) => `${num(t.pages)}쪽 (${t.books}권)`;
const tag = (text, color) => `<span class="tag" style="background:${color}">${text}</span>`;

export function render({ data, member }) {
  const { records, notes } = data;
  const month = periodInterval('thisMonth');
  const year = periodInterval('thisYear');

  const rows = LANGUAGES.map((l) => `
    <div>${tag(l.short, l.tint)}</div>
    <div>${totalsText(totals(records, member, l.id, month))}</div>
    <div>${totalsText(totals(records, member, l.id, year))}</div>`).join('');

  const listenRows = [['focusedListening', '집중'], ['backgroundListening', '흘려']].map(([kind, label]) => `
    <div>${tag(label, '#ff9500d9')}</div>
    <div>${durationText(minutes(records, kind, member, null, month))}</div>
    <div>${durationText(minutes(records, kind, member, null, year))}</div>`).join('');

  const summary = `
    <div class="card">
      <div class="member-head">${avatar(member, 40)}<div><b>${esc(member.name)}</b>${member.grade ? `<div class="sub">${esc(member.grade)}</div>` : ''}</div></div>
      <div class="sum-grid">
        <div></div><div class="sub b">이번 달</div><div class="sub b">올해</div>
        ${rows}
        <div class="line"></div>
        <div><b class="small">합계</b></div>
        <div><b>${totalsText(totals(records, member, null, month))}</b></div>
        <div><b>${totalsText(totals(records, member, null, year))}</b></div>
        <div class="line"></div>
        ${listenRows}
        <div>${tag('학습', '#34c759d9')}</div>
        <div>${durationText(studyMinutes(notes, member, month))}</div>
        <div>${durationText(studyMinutes(notes, member, year))}</div>
      </div>
    </div>`;

  const active = data.goals
    .filter((g) => g.member?.uuid === member.uuid)
    .sort((a, b) => a.endDate - b.endDate)
    .map((g) => ({ g, p: goalProgress(g, data) }))
    .filter(({ p }) => p.state === 'active' || p.state === 'achieved')
    .slice(0, 3);
  const goals = active.length
    ? `<section><h3>진행 중인 도전</h3>${active.map(({ g, p }) => goalCard(g, p, true)).join('')}</section>`
    : '';

  const readingNow = records
    .filter((r) => r.member?.uuid === member.uuid && r.kind === 'reading' && r.status === 'reading')
    .sort((a, b) => lastActivityDate(b) - lastActivityDate(a));
  const reading = `
    <section><h3 class="with-button">읽는 중 <button class="ghost" data-action="addRecord" data-kind="reading">+ 기록하기</button></h3>
      ${readingNow.length ? readingNow.map((r) => {
        const rate = progress(r);
        return `<button class="card row" data-action="openRecord" data-id="${r.uuid}">
          ${cover(r.book, 36)}
          <div class="row-body">
            <div class="row-title">${esc(r.book?.title ?? '')}</div>
            ${rate !== null ? `${progressBar(rate)}<div class="sub">${lastEndPage(r)} / ${r.book.pageCount}쪽</div>` : `<div class="sub">${totalPages(r)}쪽 읽음</div>`}
          </div>
        </button>`;
      }).join('') : emptyBox('읽는 중인 책이 없어요.')}
    </section>`;

  const family = `
    <section><h3>가족 전체 (올해)</h3>
      <div class="card list">
        ${data.members.map((m) => `
          <div class="family-row">
            ${avatar(m, 28)}
            <div>
              <b>${esc(memberDisplayName(m))}</b>
              ${LANGUAGES.map((l) => `<div class="sub">${l.short}  ${totalsText(totals(records, m, l.id, year))}</div>`).join('')}
              <div class="sub">듣기  집중 ${durationText(minutes(records, 'focusedListening', m, null, year))} · 흘려 ${durationText(minutes(records, 'backgroundListening', m, null, year))}</div>
              <div class="sub">학습  ${durationText(studyMinutes(notes, m, year))}</div>
            </div>
          </div>`).join('')}
      </div>
    </section>`;

  return `<div class="page home">
    <div class="col">${summary}${goals}${reading}</div>
    <div class="col">${family}</div>
  </div>`;
}
