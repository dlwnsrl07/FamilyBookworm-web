// 날짜·글자 도우미 (앱의 DurationFormatter, ChartTicks, Calendar 계산과 같은 규칙)

/** Swift JSONEncoder 기본 날짜(2001-01-01 기준 초) → JS Date */
export function swiftDate(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return new Date((value + 978307200) * 1000);
  const parsed = new Date(value);
  return isNaN(parsed) ? null : parsed;
}

/** 기간 { start, end } 안에 있는지 (시작 포함, 끝 제외). 기간이 null이면 항상 true */
export function isIn(interval, date) {
  if (!interval) return true;
  if (!date) return false;
  return date >= interval.start && date < interval.end;
}

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function daysBetween(a, b) {
  return Math.round((startOfDay(b) - startOfDay(a)) / 86400000);
}

export function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function monthInterval(year, month /* 1~12 */) {
  return { start: new Date(year, month - 1, 1), end: new Date(year, month, 1) };
}

export function yearInterval(year) {
  return { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) };
}

export function monthIntervals(year) {
  return Array.from({ length: 12 }, (_, i) => monthInterval(year, i + 1));
}

/** 이번 달 / 올해 / 전체(null) */
export function periodInterval(period, now = new Date()) {
  if (period === 'thisMonth') return monthInterval(now.getFullYear(), now.getMonth() + 1);
  if (period === 'thisYear') return yearInterval(now.getFullYear());
  return null;
}

export const PERIOD_LABEL = { thisMonth: '이번 달', thisYear: '올해', all: '전체' };

/** 분 → "1시간 20분" */
export function durationText(minutes) {
  if (!(minutes > 0)) return '0분';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}분`;
  if (rest === 0) return `${hours}시간`;
  return `${hours}시간 ${rest}분`;
}

export function num(value) {
  return Number(value || 0).toLocaleString('ko-KR');
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 25. 03. 07. 처럼 */
export function shortDate(date) {
  if (!date) return '';
  const yy = String(date.getFullYear()).slice(2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}. ${mm}. ${dd}.`;
}

/** 2025년 3월 7일 (금) */
export function longDate(date) {
  if (!date) return '';
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]})`;
}

/** 3월 7일 (금) */
export function monthDayWeek(date) {
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]})`;
}

/** 3월 7일 */
export function monthDay(date) {
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

// 그래프 눈금 (ChartTicks와 같음)
function ticks(maxValue, steps) {
  const top = Math.max(maxValue, 1);
  const step = steps.find((s) => Math.ceil(top / s) <= 4) ?? steps[steps.length - 1];
  const last = Math.ceil(top / step) * step;
  const result = [];
  for (let v = 0; v <= last; v += step) result.push(v);
  return result;
}

export function minuteTicks(maxValue) {
  return ticks(maxValue, [10, 20, 30, 60, 120, 180, 300, 600, 1200, 1800, 3000, 6000, 12000, 30000, 60000]);
}

export function countTicks(maxValue) {
  return ticks(maxValue, [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000]);
}

export function minutesTickLabel(minutes) {
  if (minutes === 0) return '0';
  if (minutes < 60) return `${minutes}분`;
  if (minutes % 60 === 0) return `${minutes / 60}시간`;
  return `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`;
}

/** HTML에 넣을 글자 안전하게 */
export function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const collator = new Intl.Collator('ko', { numeric: true });

/** 한국어 정렬 비교 */
export function compareText(a, b) {
  return collator.compare(String(a ?? ''), String(b ?? ''));
}
