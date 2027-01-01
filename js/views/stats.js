// 통계: 독서(쪽수·권수) / 듣기(집중·흘려) / 학습노트. 월별(고른 해)·년도별, 가족 모두 비교
import { esc, monthIntervals, yearInterval, monthInterval, durationText } from '../util.js';
import { LANGUAGES, METRICS, languageInfo } from '../model.js';
import {
  value, metricText, breakdown, readingYears, contributingRecords,
  studyMinutes, studyByCategory, studyDaily, studyYears, dailyAverage, studyDays,
  STUDY_SUBJECTS, matchesSubject, subjectTotals,
} from '../stats.js';
import { barChart, legend, hBars, SERIES_COLORS } from '../charts.js';
import { segmented, recordRow } from './common.js';
import * as challenge from './challenge.js';

const now = new Date();
export const initialState = {
  /** 'stats' 통계 / 'challenge' 도전 */
  mode: 'stats', ...challenge.initialState,
  section: 'reading', metric: 'pages', language: null, range: 'monthly',
  year: now.getFullYear(), month: now.getMonth() + 1, compare: false, axis: 'level',
};

const SECTION_METRICS = { reading: ['pages', 'books'], listening: ['focusedMinutes', 'backgroundMinutes'] };

function periods(s, years) {
  if (s.range === 'monthly') {
    return monthIntervals(s.year).map((interval, i) => ({ label: `${i + 1}월`, interval }));
  }
  return years.map((y) => ({ label: `${y}년`, interval: yearInterval(y) }));
}

function yearStepper(s, key = 'year') {
  return `<div class="stepper">
    <button data-action="step" data-key="${key}" data-delta="-1">‹</button>
    <b>${s.year}년${key === 'month' ? ` ${s.month}월` : ''}</b>
    <button data-action="step" data-key="${key}" data-delta="1" ${(key === 'year' ? s.year >= now.getFullYear() : (s.year > now.getFullYear() || (s.year === now.getFullYear() && s.month >= now.getMonth() + 1))) ? 'disabled' : ''}>›</button>
  </div>`;
}

export function render(ctx) {
  const { state: s } = ctx;
  const mode = segmented('mode', [['stats', '통계'], ['challenge', '도전']], s.mode);
  if (s.mode === 'challenge') return `<div class="page narrow">${mode}</div>${challenge.render(ctx)}`;
  const tabs = segmented('section', [['reading', '독서'], ['listening', '듣기'], ['study', '학습노트']], s.section);
  const body = s.section === 'study' ? studyStats(ctx) : readingStats(ctx);
  return `<div class="page narrow">${mode}${tabs}${body}</div>`;
}

function chartMembers({ data, member, state: s }) {
  return s.compare ? data.members : [member];
}

function readingStats(ctx) {
  const { data, member, state: s } = ctx;
  const metric = SECTION_METRICS[s.section].includes(s.metric) ? s.metric : SECTION_METRICS[s.section][0];
  const info = METRICS[metric];
  const members = chartMembers(ctx);
  const list = periods(s, readingYears(data.records));

  const series = members.map((m) => ({
    name: m.name, color: m.color,
    values: list.map((p) => value(metric, data, m, s.language, p.interval)),
  }));

  const who = s.compare ? '가족' : member.name;
  const chartTitle = `${who} ${info.label}${s.language ? ` · ${languageInfo(s.language).label}` : ''}`;

  const table = list.map((p, i) => {
    const text = s.compare
      ? members.map((m, k) => `${esc(m.name)} ${metricText(metric, series[k].values[i])}`).join('<br>')
      : metricText(metric, series[0].values[i]);
    const total = series.reduce((t, x) => t + x.values[i], 0);
    return `<button class="labeled click ${total ? '' : 'dim'}" data-action="period" data-index="${i}"><span>${p.label}</span><span class="right">${text}</span></button>`;
  }).join('');

  const totalInterval = s.range === 'monthly' ? yearInterval(s.year) : null;
  const footer = `${s.range === 'monthly' ? `${s.year}년 합계` : '전체 합계'}: ${members.map((m) => `${esc(m.name)} ${metricText(metric, value(metric, data, m, s.language, totalInterval))}`).join(' · ')}`;

  const axisLabel = s.axis === 'level' ? '책단계별' : '영역별';
  const items = breakdown(metric, s.axis, data.records, s.compare ? null : member, s.language, totalInterval);

  return `
    <div class="card filters">
      ${segmented('metric', SECTION_METRICS[s.section].map((m) => [m, METRICS[m].label]), metric)}
      ${segmented('language', [['null', '전체'], ...LANGUAGES.map((l) => [l.id, l.label])], s.language ?? 'null')}
      ${segmented('range', [['monthly', '월별'], ['yearly', '년도별']], s.range)}
      ${data.members.length > 1 ? `<label class="toggle"><input type="checkbox" data-change="toggle" data-key="compare" ${s.compare ? 'checked' : ''}> 가족 모두 비교</label>` : ''}
    </div>
    <h3>${esc(chartTitle)}</h3>
    <div class="card">
      ${s.range === 'monthly' ? yearStepper(s) : ''}
      ${barChart({ labels: list.map((p) => p.label), series, minutes: info.minutes, action: 'period' })}
      ${s.compare ? legend(series) : ''}
      <div class="sub">막대를 누르면 그 기간의 책 목록을 볼 수 있어요.</div>
    </div>
    <h3>${s.range === 'monthly' ? `${s.year}년 월별 합계` : '년도별 합계'}</h3>
    <div class="card list">${table}</div>
    <div class="sub foot">${footer}</div>
    <h3>${esc(s.compare ? '가족 전체' : member.name)} · ${s.range === 'monthly' ? `${s.year}년` : '전체 기간'} ${axisLabel}</h3>
    <div class="card">
      ${segmented('axis', [['level', '책단계별'], ['genre', '영역별']], s.axis)}
      ${items.length ? hBars(items, (v) => metricText(metric, v)) : '<div class="sub">이 기간에는 기록이 없어요.</div>'}
    </div>`;
}

/** 막대·표의 줄을 눌렀을 때: 그 기간의 기록 목록 (창) */
export function periodDetail(ctx, index) {
  const { data, member, state: s } = ctx;
  if (s.section === 'study') return studyPeriodDetail(ctx, index);
  const metric = SECTION_METRICS[s.section].includes(s.metric) ? s.metric : SECTION_METRICS[s.section][0];
  const p = periods(s, readingYears(data.records))[index];
  if (!p) return '';
  const list = contributingRecords(metric, data.records, s.compare ? null : member, s.language, p.interval);
  const total = list.reduce((t, x) => t + x.amount, 0);
  return `
    <h2>${s.range === 'monthly' ? `${s.year}년 ` : ''}${p.label} ${METRICS[metric].label}</h2>
    <div class="sub">${s.compare ? '가족 전체' : esc(member.name)} · 합계 ${metricText(metric, total)} · ${list.length}개 기록</div>
    <div class="list">${list.map(({ record, amount }) => recordRow(record, `<b>${metricText(metric, amount)}</b>${s.compare ? `<div class="sub">${esc(record.member?.name ?? '')}</div>` : ''}`)).join('') || '<div class="sub pad">이 기간에는 기록이 없어요.</div>'}</div>`;
}

// ── 학습노트 통계 ──

function studyStats(ctx) {
  const { data, member, state: s } = ctx;
  const members = chartMembers(ctx);
  const notes = data.notes;
  const list = periods(s, studyYears(notes));

  // 한 멤버는 영역별로 쌓고, 가족 비교는 멤버별로 나란히
  let series;
  if (s.compare) {
    series = members.map((m) => ({ name: m.name, color: m.color, values: list.map((p) => studyMinutes(notes, m, p.interval)) }));
  } else {
    const names = studyByCategory(notes, member, null).map((x) => x.name);
    series = names.map((name, k) => ({
      name, color: SERIES_COLORS[k % SERIES_COLORS.length],
      values: list.map((p) => studyByCategory(notes, member, p.interval).find((x) => x.name === name)?.value ?? 0),
    }));
  }

  const monthIv = monthInterval(s.year, s.month);
  const summary = members.map((m) => {
    if (s.range === 'monthly') {
      return `<div class="summary">
        ${s.compare ? `<b>${esc(m.name)}</b>` : ''}
        <div class="labeled"><span>${s.month}월 학습 시간</span><span>${durationText(studyMinutes(notes, m, monthIv))}</span></div>
        <div class="labeled"><span>일 평균</span><span>${durationText(dailyAverage(notes, m, monthIv))}</span></div>
        <div class="labeled"><span>공부한 날</span><span>${studyDays(notes, m, monthIv)}일</span></div>
        <div class="labeled"><span>${s.year}년 총 시간</span><span>${durationText(studyMinutes(notes, m, yearInterval(s.year)))}</span></div>
      </div>`;
    }
    const thisYear = yearInterval(now.getFullYear());
    return `<div class="summary">
      ${s.compare ? `<b>${esc(m.name)}</b>` : ''}
      <div class="labeled"><span>전체 학습 시간</span><span>${durationText(studyMinutes(notes, m, null))}</span></div>
      <div class="labeled"><span>올해 학습 시간</span><span>${durationText(studyMinutes(notes, m, thisYear))}</span></div>
      <div class="labeled"><span>올해 일 평균</span><span>${durationText(dailyAverage(notes, m, thisYear))}</span></div>
    </div>`;
  }).join('');

  let daily = '';
  if (s.range === 'monthly') {
    const days = new Date(s.year, s.month, 0).getDate();
    const dailySeries = members.map((m) => {
      const map = studyDaily(notes, m, monthIv);
      return { name: m.name, color: m.color, values: Array.from({ length: days }, (_, i) => map[i + 1] ?? 0) };
    });
    const hasAny = dailySeries.some((x) => x.values.some((v) => v > 0));
    daily = `<h3>${s.month}월 일별 학습 시간</h3>
      <div class="card">
        ${yearStepper(s, 'month')}
        ${hasAny ? barChart({ labels: Array.from({ length: days }, (_, i) => `${i + 1}일`), series: dailySeries, minutes: true, height: 180 }) : '<div class="sub">이 달에는 학습노트가 없어요.</div>'}
        ${s.compare && hasAny ? legend(dailySeries) : ''}
      </div>`;
  }

  const ratioInterval = s.range === 'monthly' ? monthIv : null;
  const categories = studyByCategory(notes, s.compare ? null : member, ratioInterval);
  const ratioTotal = categories.reduce((t, x) => t + x.value, 0);
  const ratio = categories.length
    ? hBars(categories.map((c, k) => ({ ...c, color: SERIES_COLORS[k % SERIES_COLORS.length] })),
      (v) => `${durationText(v)} (${Math.round((v / ratioTotal) * 100)}%)`)
    : '<div class="sub">이 기간에는 학습노트가 없어요.</div>';

  return `
    <div class="card filters">
      ${segmented('range', [['monthly', '월별'], ['yearly', '년도별']], s.range)}
      ${data.members.length > 1 ? `<label class="toggle"><input type="checkbox" data-change="toggle" data-key="compare" ${s.compare ? 'checked' : ''}> 가족 모두 비교</label>` : ''}
    </div>
    <h3>${s.range === 'monthly' ? `${s.year}년 ${s.month}월` : '전체 기간'}</h3>
    <div class="card">${summary}<div class="sub">일 평균 = 기간 합계 ÷ 그 기간의 날 수 (오늘까지)</div></div>
    ${STUDY_SUBJECTS.map((x) => subjectCard(ctx, x, monthIv)).join('')}
    <h3>${s.compare ? '가족' : esc(member.name)} ${s.range === 'monthly' ? `${s.year}년 월별` : '년도별'} 학습 시간</h3>
    <div class="card">
      ${s.range === 'monthly' ? yearStepper(s) : ''}
      ${series.length ? barChart({ labels: list.map((p) => p.label), series, minutes: true, stacked: !s.compare, action: 'period' }) : '<div class="sub">아직 학습노트가 없어요.</div>'}
      ${series.length ? legend(series) : ''}
      ${s.range === 'monthly' ? '<div class="sub">막대를 누르면 그 달을 골라요.</div>' : ''}
    </div>
    ${daily}
    <h3>${s.compare ? '가족 전체' : esc(member.name)} · ${s.range === 'monthly' ? `${s.month}월` : '전체 기간'} 영역별 비율</h3>
    <div class="card">${ratio}</div>`;
}

/** 과목(수학·학원) 카드: 하루 평균을 크게, 한 날 평균·합계 */
function subjectCard(ctx, subject, monthIv) {
  const { data, state: s } = ctx;
  const notes = data.notes;
  const monthly = s.range === 'monthly';
  const title = `<h3>${subject.label} 시간 · ${monthly ? `${s.year}년 ${s.month}월` : '올해'}</h3>`;
  const exists = data.categories.some((c) => matchesSubject(subject, c.name))
    || subjectTotals(subject, notes, null, null).minutes > 0;
  if (!exists) {
    return `${title}<div class="card sub">아이폰 앱의 설정 → 학습노트 영역에서 이름에 '${subject.label}'이 들어간 영역을 추가하면 여기에 시간이 나와요.</div>`;
  }
  const interval = monthly ? monthIv : yearInterval(now.getFullYear());
  const rows = chartMembers(ctx).map((m) => {
    const t = subjectTotals(subject, notes, m, interval);
    const wide = subjectTotals(subject, notes, m, monthly ? yearInterval(s.year) : null);
    return `<div class="summary">
      ${s.compare ? `<b>${esc(m.name)}</b>` : ''}
      <div class="labeled"><span>하루 평균</span><b class="subject-average" style="color:${subject.color}">${durationText(t.dailyAverage)}</b></div>
      <div class="labeled"><span>한 날 평균</span><span>${durationText(t.activeDayAverage)}</span></div>
      <div class="labeled"><span>합계</span><span>${durationText(t.minutes)} · ${t.days}일</span></div>
      ${monthly
        ? `<div class="labeled"><span>${s.year}년 하루 평균</span><span>${durationText(wide.dailyAverage)}</span></div>
      <div class="labeled"><span>${s.year}년 합계</span><span>${durationText(wide.minutes)}</span></div>`
        : `<div class="labeled"><span>전체 기간 합계</span><span>${durationText(wide.minutes)}</span></div>`}
    </div>`;
  }).join('');
  return `${title}<div class="card">${rows}<div class="sub">하루 평균은 안 한 날도 넣고, 한 날 평균은 한 날만 넣어 계산해요.</div></div>`;
}

/** 학습노트 월 막대: 그 달을 고름 (창 없음) */
function studyPeriodDetail(ctx, index) {
  if (ctx.state.range === 'monthly') {
    ctx.state.month = index + 1;
    return null;
  }
  return null;
}
