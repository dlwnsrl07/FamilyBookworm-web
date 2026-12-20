// 홈: 인사 카드(연속 기록·이번 주), 숫자 타일, 읽는 중, 도전 링, 가족 올해 권수 (앱 HomeView와 같은 모양)
import { esc, num, durationText, periodInterval } from '../util.js';
import { lastActivityDate, lastEndPage, totalPages, progress } from '../model.js';
import { totals, minutes, studyMinutes, goalProgress, activeDays, streak, thisWeek, goalTitle, metricText } from '../stats.js';
import { avatar, cover, progressBar, emptyBox } from './common.js';

const longWeekDate = (d) => d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });

const WEEK_LABELS = ['월', '화', '수', '목', '금', '토', '일'];
const tint = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/** "리안아, 오늘도 한 쪽!" (받침이 없으면 '야', 한글이 아니면 쉼표만) — 앱 HomeView.greeting과 같음 */
export function greeting(name) {
  const chars = [...name];
  const code = chars.length ? chars[chars.length - 1].codePointAt(0) : 0;
  if (!chars.length) return '오늘도 한 쪽!';
  if (code < 0xac00 || code > 0xd7a3) return `${name}, 오늘도 한 쪽!`;
  return `${name}${(code - 0xac00) % 28 === 0 ? '야' : '아'}, 오늘도 한 쪽!`;
}

function tile(title, icon, value, color) {
  return `<div class="stat-tile" style="background:${tint(color, 12)}">
    <div class="stat-title" style="color:${color}">${icon} ${title}</div>
    <div class="stat-value">${value}</div>
  </div>`;
}

export function render({ data, member }) {
  const { records, notes } = data;
  const month = periodInterval('thisMonth');
  const year = periodInterval('thisYear');

  const days = activeDays(data, member);
  const run = streak(days);
  const today = new Date();
  const todayTime = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const week = thisWeek(today).map((d, i) => {
    const done = days.has(d.getTime());
    const cls = done ? 'done' : d.getTime() === todayTime ? 'today' : '';
    return `<span class="week-dot ${cls}" style="--c:${member.color}">${WEEK_LABELS[i]}</span>`;
  }).join('');

  const greet = `
    <div class="greet-card" style="background:${tint(member.color, 12)}">
      <div class="greet-head">
        ${avatar(member, 44)}
        <div class="grow">
          <div class="greet-title">${esc(greeting(member.name))}</div>
          <div class="sub">${longWeekDate(today)}</div>
        </div>
        ${run > 0 ? `<span class="streak" style="background:${tint(member.color, 22)}">🔥 ${run}일 연속</span>` : ''}
      </div>
      <div class="week-row">${week}</div>
    </div>`;

  const listening = minutes(records, 'focusedListening', member, null, month) + minutes(records, 'backgroundListening', member, null, month);
  const tiles = `
    <div class="stat-tiles">
      ${tile('이번 달 읽은 쪽', '📖', `${num(totals(records, member, null, month).pages)}쪽`, '#af52de')}
      ${tile('올해 다 읽은 책', '📚', `${totals(records, member, null, year).books}권`, '#30b0c7')}
      ${tile('이번 달 듣기', '🎧', durationText(listening), '#007aff')}
      ${tile('이번 달 학습', '✏️', durationText(studyMinutes(notes, member, month)), '#ff9500')}
    </div>`;

  const active = data.goals
    .filter((g) => g.member?.uuid === member.uuid)
    .sort((a, b) => a.endDate - b.endDate)
    .map((g) => ({ g, p: goalProgress(g, data) }))
    .filter(({ p }) => p.state === 'active' || p.state === 'achieved')
    .slice(0, 3);
  const goals = active.length
    ? `<section><h3>진행 중인 도전</h3>${active.map(({ g, p }) => goalRing(g, p)).join('')}</section>`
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
            ${rate !== null ? `${progressBar(rate)}<div class="sub">${lastEndPage(r)} / ${r.book.pageCount}쪽 · ${Math.round(rate * 100)}%</div>` : `<div class="sub">${totalPages(r)}쪽 읽음</div>`}
          </div>
        </button>`;
      }).join('') : emptyBox('읽는 중인 책이 없어요.')}
    </section>`;

  const family = `
    <section><h3>우리 가족 올해</h3>
      <div class="family-grid">
        ${data.members.map((m) => `
          <button class="family-chip ${m.uuid === member.uuid ? 'on' : ''}" style="--c:${m.color}" data-action="member" data-id="${m.uuid}">
            ${avatar(m, 28)}
            <span><span class="sub">${esc(m.name)}</span><b>${totals(records, m, null, year).books}권</b></span>
          </button>`).join('')}
      </div>
    </section>`;

  return `<div class="page home">
    <div class="col">${greet}${tiles}${reading}</div>
    <div class="col">${goals}${family}</div>
  </div>`;
}

/** 동그란 진행 링 + 도전 이름 + 남은 날·하루 권장량 (앱 HomeView.goalRow와 같음) */
function goalRing(goal, p) {
  const pct = Math.round(Math.max(0, Math.min(1, p.rate)) * 100);
  const color = p.state === 'achieved' ? '#34c759' : '#30b0c7';
  const amount = `${metricText(goal.metric, p.current)} / ${metricText(goal.metric, p.target)}`;
  const hint = p.state === 'achieved' ? `달성! · ${amount}`
    : p.dailyNeeded > 0 ? `남은 ${p.daysLeft}일 · 하루 ${metricText(goal.metric, p.dailyNeeded)}` : amount;
  return `<div class="card goal-ring">
    <svg width="50" height="50" viewBox="0 0 50 50" aria-hidden="true">
      <circle cx="25" cy="25" r="20" fill="none" stroke="var(--line)" stroke-width="6"/>
      <circle cx="25" cy="25" r="20" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round"
        pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 25 25)"/>
      <text x="25" y="29" text-anchor="middle" font-size="11" font-weight="600" fill="currentColor">${p.percentText}</text>
    </svg>
    <div><div class="goal-title">${esc(goalTitle(goal))}</div><div class="sub">${hint}</div></div>
  </div>`;
}
