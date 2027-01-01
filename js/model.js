// 가족 기록 데이터: iCloud 레코드(Item: 종류.uuid + payload JSON) → 서로 연결된 객체
import { swiftDate, compareText } from './util.js';

export const LANGUAGES = [
  { id: 'korean', label: '한글책', short: '한글', tint: '#30b0c7' },
  { id: 'english', label: '영어책', short: '영어', tint: '#5856d6' },
];
export const languageInfo = (id) => LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];

export const KINDS = [
  { id: 'reading', label: '독서', short: '독서' },
  { id: 'focusedListening', label: '집중듣기', short: '집중' },
  { id: 'backgroundListening', label: '흘려듣기', short: '흘려' },
];
export const kindInfo = (id) => KINDS.find((k) => k.id === id) ?? KINDS[0];

export const STATUSES = [
  { id: 'reading', label: '읽는 중', color: '#007aff' },
  { id: 'finished', label: '다 읽음', color: '#34c759' },
  { id: 'paused', label: '중지', color: '#ff9500' },
  { id: 'cancelled', label: '취소', color: '#8e8e93' },
];
export const statusInfo = (id) => STATUSES.find((s) => s.id === id) ?? STATUSES[0];
export const isActiveStatus = (id) => id === 'reading' || id === 'paused';

export const MEMBER_COLORS = {
  teal: '#30b0c7', pink: '#ff2d55', orange: '#ff9500', purple: '#af52de',
  blue: '#007aff', green: '#34c759', brown: '#a2845e',
};

export const RATING_TEXT = ['평가 안 함', '아주 재미없다', '재미없다', '보통이다', '재미있다', '아주 재미있다'];

/** 통계·목표에서 세는 값 (StatsMetric) */
export const METRICS = {
  pages: { label: '쪽수', unit: '쪽', kind: 'reading', minutes: false },
  books: { label: '권수', unit: '권', kind: 'reading', minutes: false },
  focusedMinutes: { label: '집중듣기', unit: '분', kind: 'focusedListening', minutes: true },
  backgroundMinutes: { label: '흘려듣기', unit: '분', kind: 'backgroundListening', minutes: true },
  studyMinutes: { label: '학습 시간', unit: '분', kind: null, minutes: true },
};

export const SCOPES = {
  all: { label: '전체', language: null },
  korean: { label: '한글책', language: 'korean' },
  english: { label: '영어책', language: 'english' },
};

/** 입시자료 종류 (MaterialCategory) */
export const MATERIAL_CATEGORIES = [
  { id: 'news', label: '입시 정보', color: '#007aff' },
  { id: 'school', label: '학교 정보', color: '#30b0c7' },
  { id: 'study', label: '학습 자료', color: '#af52de' },
  { id: 'exam', label: '기출·문제', color: '#ff9500' },
  { id: 'etc', label: '기타', color: '#8e8e93' },
];
export const materialCategory = (id) => MATERIAL_CATEGORIES.find((c) => c.id === id) ?? MATERIAL_CATEGORIES[4];

const TYPES = ['BookLevel', 'Genre', 'StudyCategory', 'Member', 'Book', 'ReadingRecord',
  'ReadingSession', 'Goal', 'StudyNote', 'StudyEntry', 'Recommend',
  'MaterialPost', 'MaterialComment', 'MaterialFile'];

/**
 * 받은 항목들로 데이터를 만듭니다.
 * @param items [{ type, uuid, payload(객체), imageURL }]
 */
export function buildData(items) {
  const raw = Object.fromEntries(TYPES.map((t) => [t, new Map()]));
  for (const item of items) {
    if (raw[item.type]) raw[item.type].set(item.uuid.toUpperCase(), item);
  }
  const id = (value) => (value ? String(value).toUpperCase() : null);

  const levels = new Map();
  for (const [uuid, { payload: p }] of raw.BookLevel) {
    levels.set(uuid, { uuid, name: p.name ?? '', language: p.languageRaw ?? 'korean', sortOrder: p.sortOrder ?? 0 });
  }
  const genres = new Map();
  for (const [uuid, { payload: p }] of raw.Genre) {
    genres.set(uuid, { uuid, name: p.name ?? '', sortOrder: p.sortOrder ?? 0 });
  }
  const categories = new Map();
  for (const [uuid, { payload: p }] of raw.StudyCategory) {
    categories.set(uuid, {
      uuid, name: p.name ?? '', icon: p.icon ?? '', sortOrder: p.sortOrder ?? 0,
      isHidden: !!p.isHidden, link: p.linkRaw ?? 'none',
      // 이 영역을 쓰는 멤버 (비어 있으면 모두)
      memberIDs: String(p.memberIDsRaw ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean),
    });
  }
  const members = new Map();
  for (const [uuid, { payload: p, imageURL }] of raw.Member) {
    members.set(uuid, {
      uuid, name: p.name ?? '', grade: p.grade ?? '', color: MEMBER_COLORS[p.colorRaw] ?? MEMBER_COLORS.teal,
      sortOrder: p.sortOrder ?? 0, createdAt: swiftDate(p.createdAt), photoURL: imageURL ?? null,
    });
  }
  const books = new Map();
  for (const [uuid, { payload: p, imageURL }] of raw.Book) {
    books.set(uuid, {
      uuid, isbn: p.isbn ?? '', language: p.languageRaw ?? 'korean', title: p.title ?? '',
      series: p.series ?? '', volume: p.volume ?? '', author: p.author ?? '', publisher: p.publisher ?? '',
      pageCount: p.pageCount ?? 0, audioMinutes: p.audioMinutes ?? 0,
      level: levels.get(id(p.levelID)) ?? null, genre: genres.get(id(p.genreID)) ?? null,
      source: p.sourceRaw ?? 'manual', createdAt: swiftDate(p.createdAt), coverURL: imageURL ?? null,
    });
  }
  const records = new Map();
  for (const [uuid, { payload: p }] of raw.ReadingRecord) {
    records.set(uuid, {
      uuid, member: members.get(id(p.memberID)) ?? null, book: books.get(id(p.bookID)) ?? null,
      kind: p.kindRaw ?? 'reading', status: p.statusRaw ?? 'reading', rating: p.rating ?? 0,
      review: p.review ?? '', startDate: swiftDate(p.startDate), finishedDate: swiftDate(p.finishedDate),
      round: p.round ?? 1, sessions: [],
    });
  }
  for (const [uuid, { payload: p }] of raw.ReadingSession) {
    const record = records.get(id(p.recordID));
    if (!record) continue;
    record.sessions.push({
      uuid, date: swiftDate(p.date), startPage: p.startPage ?? 0, endPage: p.endPage ?? 0,
      pages: p.pages ?? 0, minutes: p.minutes ?? 0,
    });
  }
  const goals = [];
  for (const [uuid, { payload: p }] of raw.Goal) {
    goals.push({
      uuid, member: members.get(id(p.memberID)) ?? null, title: p.title ?? '',
      startDate: swiftDate(p.startDate), endDate: swiftDate(p.endDate), metric: METRICS[p.metricRaw] ? p.metricRaw : 'books',
      target: p.target ?? 0, scope: SCOPES[p.scopeRaw] ? p.scopeRaw : 'all', createdAt: swiftDate(p.createdAt),
    });
  }
  const notes = new Map();
  for (const [uuid, { payload: p }] of raw.StudyNote) {
    notes.set(uuid, {
      uuid, member: members.get(id(p.memberID)) ?? null, date: swiftDate(p.date), memo: p.memo ?? '',
      createdAt: swiftDate(p.createdAt), entries: [],
    });
  }
  for (const [uuid, { payload: p }] of raw.StudyEntry) {
    const note = notes.get(id(p.noteID));
    if (!note) continue;
    const category = categories.get(id(p.categoryID)) ?? null;
    note.entries.push({
      uuid, category, name: category?.name ?? p.categoryName ?? '', order: category?.sortOrder ?? 10000,
      minutes: p.minutes ?? 0, comment: p.comment ?? '',
    });
  }

  // 입시자료
  const posts = new Map();
  for (const [uuid, { payload: p }] of raw.MaterialPost) {
    const member = members.get(id(p.memberID)) ?? null;
    posts.set(uuid, {
      uuid, member, author: member?.name ?? p.authorName ?? '', category: materialCategory(p.categoryRaw).id,
      title: p.title ?? '', content: p.content ?? '', isPinned: !!p.isPinned, createdAt: swiftDate(p.createdAt),
      comments: [], files: [],
    });
  }
  for (const [uuid, { payload: p }] of raw.MaterialComment) {
    const member = members.get(id(p.memberID)) ?? null;
    posts.get(id(p.postID))?.comments.push({
      uuid, member, author: member?.name ?? p.authorName ?? '', content: p.content ?? '', createdAt: swiftDate(p.createdAt),
    });
  }
  for (const [uuid, { payload: p, imageURL }] of raw.MaterialFile) {
    const name = p.name ?? '파일';
    // iCloud 주소의 ${f} 자리에 파일 이름을 넣으면 그 이름으로 열림
    const url = imageURL ? imageURL.replace('${f}', encodeURIComponent(name)) : null;
    posts.get(id(p.postID))?.files.push({ uuid, name, byteCount: p.byteCount ?? 0, sortOrder: p.sortOrder ?? 0, url });
  }
  for (const post of posts.values()) {
    post.comments.sort((a, b) => a.createdAt - b.createdAt);
    post.files.sort((a, b) => a.sortOrder - b.sortOrder);
  }

  // 추천도서 목록 (아이폰 앱이 올린 Resources/Recommend.json 그대로)
  const recommend = [...raw.Recommend.values()].flatMap(({ payload: p }) => p.books ?? []).map((b) => ({
    category: b.c, group: b.g ?? '', month: b.m ?? 0, week: b.w ?? 0, level: b.l ?? '',
    title: b.t ?? '', author: b.a ?? '', publisher: b.p ?? '', series: b.s ?? '', isbn: b.i ?? '',
    coverURL: /^https:/.test(b.v ?? '') ? b.v : null,
  }));

  for (const record of records.values()) {
    record.sessions.sort((a, b) => a.date - b.date);
  }
  for (const note of notes.values()) {
    note.entries.sort((a, b) => a.order - b.order || compareText(a.name, b.name));
    note.totalMinutes = note.entries.reduce((sum, e) => sum + e.minutes, 0);
  }

  return {
    members: [...members.values()].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt),
    books: [...books.values()],
    records: [...records.values()],
    goals,
    notes: [...notes.values()].sort((a, b) => b.date - a.date),
    categories: [...categories.values()].sort((a, b) => a.sortOrder - b.sortOrder),
    levels: [...levels.values()],
    genres: [...genres.values()],
    recommend,
    posts: [...posts.values()].sort((a, b) => b.createdAt - a.createdAt),
    itemCount: items.length,
  };
}

// 기록 하나에서 계산하는 값 (ReadingRecord의 계산 속성)

export const totalPages = (r) => r.sessions.reduce((s, x) => s + x.pages, 0);
export const totalMinutes = (r) => r.sessions.reduce((s, x) => s + x.minutes, 0);
export const lastEndPage = (r) => r.sessions.reduce((m, x) => Math.max(m, x.endPage), 0);

export function lastActivityDate(r) {
  const last = r.sessions.length ? r.sessions[r.sessions.length - 1].date : r.startDate;
  if (r.finishedDate && (!last || r.finishedDate > last)) return r.finishedDate;
  return last ?? new Date(0);
}

/** 진행률 0~1, 모르면 null */
export function progress(r) {
  if (r.kind === 'reading') {
    const count = r.book?.pageCount ?? 0;
    if (count <= 0) return null;
    if (r.status === 'finished') return 1;
    return Math.min(1, lastEndPage(r) / count);
  }
  if (r.kind === 'focusedListening') {
    const audio = r.book?.audioMinutes ?? 0;
    if (audio <= 0) return null;
    if (r.status === 'finished') return 1;
    return Math.min(1, totalMinutes(r) / audio);
  }
  return null;
}

export function seriesText(book) {
  if (!book) return '';
  if (!book.series) return book.volume;
  return book.volume ? `${book.series} #${book.volume}` : book.series;
}

export function memberDisplayName(m) {
  return m.grade ? `${m.name} (${m.grade})` : m.name;
}
