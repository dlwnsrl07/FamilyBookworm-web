// 통계 계산 (앱의 ReadingStats · StudyStats · GoalProgress와 같은 규칙). 저장하지 않고 항상 기록에서 계산합니다.
//
// - 권수 = 기간 안에 '다 읽음'이 된 기록 수 (완료일 기준)
// - 쪽수 = 기간 안 하루 기록의 쪽수 합 (읽는 중인 책 포함)
// - 시간 = 기간 안 하루 기록의 분 합계
// - '취소' 기록은 제외, '중지'는 쪽수·시간만 포함
// - 기간은 start <= date < end
import { isIn, yearInterval, startOfDay, addDays, daysBetween, durationText, num, compareText } from './util.js';
import { METRICS, SCOPES, languageInfo } from './model.js';

/** 통계에 포함되는 기록인지 */
export function isCounted(record, member, language, kind = 'reading') {
  if (record.kind !== kind || record.status === 'cancelled') return false;
  if (member && record.member?.uuid !== member.uuid) return false;
  if (language && record.book?.language !== language) return false;
  return true;
}

export function totals(records, member, language, interval) {
  const result = { pages: 0, books: 0 };
  for (const r of records) {
    if (!isCounted(r, member, language)) continue;
    for (const s of r.sessions) if (isIn(interval, s.date)) result.pages += s.pages;
    if (r.status === 'finished' && r.finishedDate && isIn(interval, r.finishedDate)) result.books += 1;
  }
  return result;
}

export function minutes(records, kind, member, language, interval) {
  let total = 0;
  for (const r of records) {
    if (!isCounted(r, member, language, kind)) continue;
    for (const s of r.sessions) if (isIn(interval, s.date)) total += s.minutes;
  }
  return total;
}

/** 기간 안에 활동(하루 기록 또는 완료)이 있었는지 */
export function hasActivity(record, interval) {
  if (!interval) return true;
  if (record.sessions.some((s) => isIn(interval, s.date))) return true;
  return !!(record.finishedDate && isIn(interval, record.finishedDate));
}

/** 기간 안의 값 하나 */
export function value(metric, data, member, language, interval) {
  switch (metric) {
    case 'studyMinutes': return studyMinutes(data.notes, member, interval);
    case 'pages': return totals(data.records, member, language, interval).pages;
    case 'books': return totals(data.records, member, language, interval).books;
    case 'focusedMinutes': return minutes(data.records, 'focusedListening', member, language, interval);
    case 'backgroundMinutes': return minutes(data.records, 'backgroundListening', member, language, interval);
    default: return 0;
  }
}

/** 기록 하나가 기간 안에 보탠 값 */
export function amount(metric, record, interval) {
  switch (metric) {
    case 'pages':
      return record.sessions.filter((s) => isIn(interval, s.date)).reduce((t, s) => t + s.pages, 0);
    case 'books':
      return record.status === 'finished' && record.finishedDate && isIn(interval, record.finishedDate) ? 1 : 0;
    case 'focusedMinutes':
    case 'backgroundMinutes':
      return record.sessions.filter((s) => isIn(interval, s.date)).reduce((t, s) => t + s.minutes, 0);
    default:
      return 0;
  }
}

/** 기간 안에 값이 있는 기록들 (막대를 눌렀을 때의 책 목록) */
export function contributingRecords(metric, records, member, language, interval) {
  const kind = METRICS[metric].kind;
  if (!kind) return [];
  return records
    .filter((r) => isCounted(r, member, language, kind))
    .map((r) => ({ record: r, amount: amount(metric, r, interval) }))
    .filter((x) => x.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

/** 기간 안에 읽은 책들 (독서 기록, 최근에 읽은 책부터). 여러 회차여도 책은 한 번만, '취소'는 제외 */
export function readBooks(records, member, language, interval) {
  const items = new Map();
  for (const r of records) {
    if (!r.book || !isCounted(r, member, language)) continue;
    const sessions = r.sessions.filter((s) => s.pages > 0 && isIn(interval, s.date));
    const finished = r.status === 'finished' && !!r.finishedDate && isIn(interval, r.finishedDate);
    const dates = sessions.map((s) => s.date.getTime());
    if (finished) dates.push(r.finishedDate.getTime());
    if (!dates.length) continue;
    const item = items.get(r.book.uuid) ?? { book: r.book, pages: 0, isFinished: false, lastDate: 0 };
    item.pages += sessions.reduce((t, s) => t + s.pages, 0);
    item.isFinished = item.isFinished || finished;
    item.lastDate = Math.max(item.lastDate, ...dates);
    items.set(r.book.uuid, item);
  }
  return [...items.values()].sort((a, b) => b.lastDate - a.lastDate || compareText(a.book.title, b.book.title));
}

/** 책단계별·영역별로 나눈 값 */
export function breakdown(metric, axis, records, member, language, interval) {
  const kind = METRICS[metric].kind;
  if (!kind) return [];
  const items = new Map();
  for (const r of records) {
    if (!isCounted(r, member, language, kind)) continue;
    const v = amount(metric, r, interval);
    if (v <= 0) continue;
    let name;
    let order;
    if (axis === 'level') {
      const level = r.book?.level;
      if (level) {
        name = level.language === 'english' ? `영어 ${level.name}` : level.name;
        order = (level.language === 'english' ? 1000 : 0) + level.sortOrder;
      } else {
        name = '단계 없음';
        order = 10000;
      }
    } else {
      const genre = r.book?.genre;
      name = genre ? genre.name : '영역 없음';
      order = genre ? genre.sortOrder : 10000;
    }
    const item = items.get(name) ?? { name, value: 0, order };
    item.value += v;
    items.set(name, item);
  }
  return [...items.values()].sort((a, b) => a.order - b.order || compareText(a.name, b.name));
}

/** 기록이 있는 첫 해부터 올해까지 */
export function readingYears(records, now = new Date()) {
  const thisYear = now.getFullYear();
  let first = thisYear;
  for (const r of records) {
    for (const s of r.sessions) first = Math.min(first, s.date.getFullYear());
    if (r.finishedDate) first = Math.min(first, r.finishedDate.getFullYear());
  }
  return range(first, thisYear);
}

function range(from, to) {
  const out = [];
  for (let y = from; y <= to; y++) out.push(y);
  return out;
}

/** 값을 단위와 함께 (1,200쪽 · 5권 · 1시간 20분) */
export function metricText(metric, v) {
  if (metric === 'pages') return `${num(v)}쪽`;
  if (metric === 'books') return `${v}권`;
  return durationText(v);
}

// ── 학습노트 ──

const noteCounted = (note, member) => !member || note.member?.uuid === member.uuid;

export function studyMinutes(notes, member, interval) {
  let total = 0;
  for (const n of notes) if (noteCounted(n, member) && isIn(interval, n.date)) total += n.totalMinutes;
  return total;
}

export function studyDays(notes, member, interval) {
  const days = new Set();
  for (const n of notes) {
    if (noteCounted(n, member) && isIn(interval, n.date) && n.totalMinutes > 0) {
      days.add(startOfDay(n.date).getTime());
    }
  }
  return days.size;
}

/** 기간 중 오늘까지 지난 날 수 (오늘 포함) */
export function elapsedDays(interval, now = new Date()) {
  const tomorrow = addDays(startOfDay(now), 1);
  const end = interval.end < tomorrow ? interval.end : tomorrow;
  if (end <= interval.start) return 0;
  return daysBetween(interval.start, end);
}

export function dailyAverage(notes, member, interval, now = new Date()) {
  const days = elapsedDays(interval, now);
  if (days <= 0) return 0;
  return Math.round(studyMinutes(notes, member, interval) / days);
}

export function studyByCategory(notes, member, interval) {
  const items = new Map();
  for (const n of notes) {
    if (!noteCounted(n, member) || !isIn(interval, n.date)) continue;
    for (const e of n.entries) {
      if (e.minutes <= 0) continue;
      const name = e.name || '영역 없음';
      const item = items.get(name) ?? { name, value: 0, order: e.order };
      item.value += e.minutes;
      items.set(name, item);
    }
  }
  return [...items.values()].sort((a, b) => a.order - b.order || compareText(a.name, b.name));
}

// ── 주별 (월요일~일요일, 앱 StudyStats.weeks와 같음) ──

/** 그 날이 들어 있는 한 주 (월요일 0시 ~ 다음 월요일 0시) */
export function weekInterval(date) {
  const day = startOfDay(date);
  const start = addDays(day, -((day.getDay() + 6) % 7));
  return { start, end: addDays(start, 7) };
}

/** 기간을 주로 나눈 통계 (최근 주부터, 학습 시간이 없는 주는 뺌). 기간 밖의 날은 세지 않음 */
export function studyWeeks(notes, member, interval, now = new Date()) {
  const result = [];
  // 기간 안의 노트만 추려서 주마다 셈
  notes = notes.filter((n) => noteCounted(n, member) && isIn(interval, n.date));
  for (let week = weekInterval(interval.start); week.start < interval.end && week.start <= now; week = weekInterval(week.end)) {
    const part = {
      start: week.start > interval.start ? week.start : interval.start,
      end: week.end < interval.end ? week.end : interval.end,
    };
    const total = studyMinutes(notes, member, part);
    if (total <= 0) continue;
    result.push({
      interval: part, minutes: total, dailyAverage: dailyAverage(notes, member, part, now),
      days: studyDays(notes, member, part), items: studyByCategory(notes, member, part),
    });
  }
  return result.reverse();
}

/** 통계에서 따로 보는 과목 (앱의 StudySubject): 영역 이름에 과목 글자가 들어 있으면 셈 */
export const STUDY_SUBJECTS = [
  { id: 'math', label: '수학', color: '#ff9500' },
  { id: 'academy', label: '학원', color: '#5856d6' },
];

export const matchesSubject = (subject, categoryName) => String(categoryName ?? '').includes(subject.label);

/** 과목의 기간 합계와 평균. 기간이 null이면 하루 평균은 0 */
export function subjectTotals(subject, notes, member, interval, now = new Date()) {
  let minutes = 0;
  const days = new Set();
  for (const n of notes) {
    if (!noteCounted(n, member) || !isIn(interval, n.date)) continue;
    const sum = n.entries.reduce((t, e) => t + (matchesSubject(subject, e.name) ? e.minutes : 0), 0);
    if (sum <= 0) continue;
    minutes += sum;
    days.add(startOfDay(n.date).getTime());
  }
  const elapsed = interval ? elapsedDays(interval, now) : 0;
  return {
    minutes,
    days: days.size,
    dailyAverage: elapsed > 0 ? Math.round(minutes / elapsed) : 0,
    activeDayAverage: days.size > 0 ? Math.round(minutes / days.size) : 0,
  };
}

// ── 출석 (학습노트를 쓴 날) ──

/** 시간·코멘트·메모 중 하나라도 적은 노트인지 */
export function isWritten(note) {
  return !!note.memo || note.entries.some((e) => e.minutes > 0 || !!e.comment);
}

/** 멤버가 학습노트를 쓴 날들 (0시 시각 숫자) */
export function attendedDays(notes, member) {
  return new Set(notes.filter((n) => noteCounted(n, member) && isWritten(n)).map((n) => startOfDay(n.date).getTime()));
}

const firstDays = new WeakMap();
function firstDay(attended) {
  if (!firstDays.has(attended)) firstDays.set(attended, Math.min(...attended));
  return firstDays.get(attended);
}

/** 안 쓴 날인지: 첫 노트를 쓴 뒤부터 어제까지 중 노트가 없는 날 */
export function isMissed(day, attended, now = new Date()) {
  if (!attended.size) return false;
  const time = day.getTime();
  return time > firstDay(attended) && time < startOfDay(now).getTime() && !attended.has(time);
}

/** 한 달의 날짜별 학습 시간 { 일: 분 } */
export function studyDaily(notes, member, month) {
  const result = {};
  for (const n of notes) {
    if (!noteCounted(n, member) || !isIn(month, n.date)) continue;
    const day = n.date.getDate();
    result[day] = (result[day] ?? 0) + n.totalMinutes;
  }
  return result;
}

export function studyYears(notes, now = new Date()) {
  const thisYear = now.getFullYear();
  const first = notes.reduce((m, n) => Math.min(m, n.date.getFullYear()), thisYear);
  return range(first, thisYear);
}

export function noteFor(member, date, notes) {
  if (!member) return null;
  return notes.find((n) => n.member?.uuid === member.uuid
    && n.date.getFullYear() === date.getFullYear()
    && n.date.getMonth() === date.getMonth()
    && n.date.getDate() === date.getDate()) ?? null;
}

// ── 도전(목표) ──

/** 시작일 0시 ~ 마지막 날 다음날 0시 */
export function goalInterval(goal) {
  const start = startOfDay(goal.startDate);
  const lastDay = startOfDay(goal.endDate > goal.startDate ? goal.endDate : goal.startDate);
  return { start, end: addDays(lastDay, 1) };
}

export function goalTitle(goal) {
  if (goal.title) return goal.title;
  const parts = [];
  const language = SCOPES[goal.scope].language;
  if (language) parts.push(languageInfo(language).label);
  parts.push(METRICS[goal.metric].label);
  parts.push(metricText(goal.metric, goal.target));
  return parts.join(' ');
}

export const GOAL_STATE_LABEL = {
  upcoming: '시작 전', active: '진행 중', achieved: '달성!', succeeded: '성공', failed: '미달성',
};

export function goalProgress(goal, data, now = new Date()) {
  const interval = goalInterval(goal);
  const current = value(goal.metric, data, goal.member, SCOPES[goal.scope].language, interval);
  const target = Math.max(0, goal.target);
  const today = startOfDay(now);
  const reached = target > 0 && current >= target;

  let state;
  if (today < interval.start) state = 'upcoming';
  else if (today >= interval.end) state = reached ? 'succeeded' : 'failed';
  else state = reached ? 'achieved' : 'active';

  let daysLeft = 0;
  let dailyNeeded = 0;
  if (state === 'active' || state === 'achieved') {
    daysLeft = Math.max(1, daysBetween(today, interval.end));
    dailyNeeded = Math.ceil(Math.max(0, target - current) / daysLeft);
  } else if (state === 'upcoming') {
    daysLeft = daysBetween(interval.start, interval.end);
    dailyNeeded = daysLeft > 0 ? Math.ceil(target / daysLeft) : 0;
  }

  return {
    current, target, state, daysLeft, dailyNeeded,
    rate: target > 0 ? Math.min(1, current / target) : 0,
    percentText: target > 0 ? `${Math.round((current / target) * 100)}%` : '-',
  };
}

export { yearInterval };

// ── 기록한 날 (홈의 연속 기록·이번 주, 앱 ActivityStats와 같음) ──

/** 멤버가 기록한 날들 (하루 시작 시각의 숫자) */
export function activeDays(data, member) {
  const days = new Set();
  for (const r of data.records) {
    if (r.member?.uuid !== member.uuid || r.status === 'cancelled') continue;
    for (const s of r.sessions) if (s.pages > 0 || s.minutes > 0) days.add(startOfDay(s.date).getTime());
  }
  for (const n of data.notes) {
    if (n.member?.uuid === member.uuid && n.totalMinutes > 0) days.add(startOfDay(n.date).getTime());
  }
  return days;
}

/** 오늘(오늘 기록이 없으면 어제)부터 거꾸로 이어진 기록한 날 수 */
export function streak(days, now = new Date()) {
  let day = startOfDay(now);
  if (!days.has(day.getTime())) day = addDays(day, -1);
  let count = 0;
  while (days.has(day.getTime())) {
    count += 1;
    day = addDays(day, -1);
  }
  return count;
}

/** 이번 주 월요일~일요일 */
export function thisWeek(now = new Date()) {
  const today = startOfDay(now);
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}
