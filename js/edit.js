// 기록 입력 규칙 (6-2단계). 아이폰 앱의 저장 규칙과 똑같이 맞춥니다.
// - 하루 기록: RecordEntryView.save()
// - 상태 바꾸기: RecordDetailView.statusBinding
// - 책 등록: BookFormView.save(), ISBN.normalized, BookClassifier.inheritedLevel
// - 학습노트: StudyNoteFormView.save()
// - 도전: GoalFormView.save()
// - 입시자료: MaterialFormView.save(), MaterialPostView
// 결과는 { saves: [{ type, uuid, payload, isNew }], deletes: ['종류.uuid'] } 로 돌려주고,
// app.js가 iCloud에 올린 뒤 화면 데이터에 반영합니다.
import { startOfDay } from './util.js';
import { isActiveStatus, lastEndPage, totalMinutes, materialCategory } from './model.js';

/** JS Date → Swift 날짜 (2001-01-01부터 초) */
export const toSwift = (date) => (date ? date.getTime() / 1000 - 978307200 : null);
export const newID = () => crypto.randomUUID().toUpperCase();

/** 'YYYY-MM-DD' → 그날. 오늘이면 지금 시각, 아니면 낮 12시 (앱은 고른 날짜에 지금 시각) */
export function dayFromInput(text) {
  const [y, m, d] = String(text).split('-').map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  if (y === now.getFullYear() && m === now.getMonth() + 1 && d === now.getDate()) return now;
  return new Date(y, m - 1, d, 12, 0);
}

export function dateInputValue(date = new Date()) {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

// ── ISBN (Services/ISBN.swift) ──

function checkDigit13(digits) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  return String((10 - (sum % 10)) % 10);
}

/** ISBN-10/13 → 하이픈 없는 ISBN-13. 올바르지 않으면 null */
export function normalizeISBN(text) {
  const chars = [...String(text ?? '').toUpperCase()].filter((c) => /[0-9X]/.test(c));
  if (chars.length === 13) {
    const code = chars.join('');
    if (!/^\d{13}$/.test(code) || !(code.startsWith('978') || code.startsWith('979'))) return null;
    return checkDigit13(code) === code[12] ? code : null;
  }
  if (chars.length === 10) {
    if (!/^\d{9}$/.test(chars.slice(0, 9).join(''))) return null;
    let sum = 0;
    for (let i = 0; i < 10; i++) {
      const c = chars[i];
      if (c === 'X' && i !== 9) return null;
      sum += (c === 'X' ? 10 : Number(c)) * (10 - i);
    }
    if (sum % 11 !== 0) return null;
    const body = `978${chars.slice(0, 9).join('')}`;
    return body + checkDigit13(body);
  }
  return null;
}

export function findBookByISBN(books, isbn13, excludingID = null) {
  if (!isbn13) return null;
  return books.find((b) => b.uuid !== excludingID && b.isbn && normalizeISBN(b.isbn) === isbn13) ?? null;
}

/** 같은 시리즈(같은 언어)의 가장 최근 책의 책단계 */
export function inheritedLevel(books, series, language) {
  const name = String(series ?? '').trim();
  if (!name) return null;
  return books
    .filter((b) => b.series === name && b.language === language && b.level)
    .sort((a, b) => b.createdAt - a.createdAt)[0]?.level ?? null;
}

export function guessLanguage(title) {
  return /[\uAC00-\uD7A3\u3131-\u318E]/.test(title ?? '') ? 'korean' : 'english';
}

// ── 레코드 → payload (SyncCodec 데이터 구조 그대로) ──

function recordPayload(r) {
  return {
    memberID: r.member?.uuid ?? null,
    bookID: r.book?.uuid ?? null,
    kindRaw: r.kind,
    statusRaw: r.status,
    rating: r.rating,
    review: r.review,
    startDate: toSwift(r.startDate ?? new Date()),
    finishedDate: toSwift(r.finishedDate),
    round: r.round,
  };
}

function bookPayload(b) {
  return {
    isbn: b.isbn, languageRaw: b.language, title: b.title, series: b.series, volume: b.volume,
    author: b.author, publisher: b.publisher, pageCount: b.pageCount, audioMinutes: b.audioMinutes,
    levelID: b.level?.uuid ?? null, genreID: b.genre?.uuid ?? null, sourceRaw: b.source,
    createdAt: toSwift(b.createdAt ?? new Date()),
  };
}

const sessionName = (s) => `ReadingSession.${s.uuid}`;

// ── 기록 (독서·집중듣기·흘려듣기) ──

/** 멤버×책×종류의 기록들 (회차 순) */
export function memberRecords(data, member, book, kind) {
  return data.records
    .filter((r) => r.member?.uuid === member.uuid && r.book?.uuid === book.uuid && r.kind === kind)
    .sort((a, b) => a.round - b.round);
}

/** 이어서 기록할 회차 (읽는 중·중지 중 가장 최근) */
export function activeRecord(data, member, book, kind) {
  const list = memberRecords(data, member, book, kind);
  for (let i = list.length - 1; i >= 0; i--) {
    if (isActiveStatus(list[i].status)) return list[i];
  }
  return null;
}

export function nextRound(data, member, book, kind) {
  return Math.max(0, ...memberRecords(data, member, book, kind).map((r) => r.round)) + 1;
}

/** 입력 칸 기본값 (RecordEntryView.prefill) */
export function entryDefaults(data, member, book, kind) {
  const active = activeRecord(data, member, book, kind);
  const values = { startPage: '', endPage: '', minutes: '', status: 'reading', rating: active?.rating ?? 0, review: active?.review ?? '' };
  if (kind === 'reading') {
    const lastEnd = active ? lastEndPage(active) : 0;
    if (book.pageCount > 0) {
      if (lastEnd < book.pageCount) {
        values.startPage = lastEnd + 1;
        values.endPage = book.pageCount;
      }
      values.status = 'finished';
    } else {
      values.startPage = lastEnd + 1;
    }
  } else if (kind === 'focusedListening') {
    const remaining = book.audioMinutes - (active ? totalMinutes(active) : 0);
    if (remaining > 0) values.minutes = remaining;
    if (book.audioMinutes > 0 && (active ? totalMinutes(active) : 0) + (Number(values.minutes) || 0) >= book.audioMinutes) {
      values.status = 'finished';
    }
  } else if (book.audioMinutes > 0) {
    values.minutes = book.audioMinutes;
  }
  return { active, values };
}

/**
 * 하루 기록 저장 (RecordEntryView.save)
 * @param input { member, book, kind, date, startPage, endPage, minutes, audioLength, status, rating, review }
 * @returns { saves, deletes } 또는 { error }
 */
export function saveEntry(data, input) {
  const { member, book, kind, date } = input;
  if (!member) return { error: '멤버를 골라 주세요.' };
  if (!book) return { error: '책을 골라 주세요.' };
  if (!date) return { error: '날짜를 확인해 주세요.' };
  const isReading = kind === 'reading';
  const active = activeRecord(data, member, book, kind);

  let pages = 0;
  const startPage = Number(input.startPage) || 0;
  const endPage = Number(input.endPage) || 0;
  const minutes = Number(input.minutes) || 0;
  if (isReading) {
    if (input.startPage !== '' && input.endPage !== '') {
      if (startPage < 1) return { error: '시작 쪽은 1 이상이어야 해요.' };
      if (endPage < startPage) return { error: '끝 쪽이 시작 쪽보다 작아요.' };
      if (book.pageCount > 0 && endPage > book.pageCount) return { error: `이 책은 ${book.pageCount}쪽까지 있어요.` };
      pages = endPage - startPage + 1;
    }
  } else {
    if (minutes < 0) return { error: '시간을 다시 확인해 주세요.' };
    if (minutes > 24 * 60) return { error: '하루는 1,440분까지예요.' };
    if (minutes === 0 && (kind === 'backgroundListening' || !active)) return { error: '들은 시간을 입력해 주세요.' };
  }

  const saves = [];
  const record = active
    ? { ...active }
    : { uuid: newID(), member, book, kind, status: 'reading', rating: 0, review: '', startDate: date, finishedDate: null, round: nextRound(data, member, book, kind), isNew: true };

  if (isReading && pages > 0) {
    saves.push({ type: 'ReadingSession', uuid: newID(), isNew: true, payload: {
      recordID: record.uuid, date: toSwift(date), startPage, endPage, pages, minutes: 0,
    } });
  } else if (!isReading && minutes > 0) {
    saves.push({ type: 'ReadingSession', uuid: newID(), isNew: true, payload: {
      recordID: record.uuid, date: toSwift(date), startPage: 0, endPage: 0, pages: 0, minutes,
    } });
  }

  // 오디오 길이는 한 번 입력하면 책장에 저장해 가족 모두 씀
  const audioLength = Number(input.audioLength) || 0;
  if (kind === 'focusedListening' && book.audioMinutes === 0 && audioLength > 0) {
    saves.push({ type: 'Book', uuid: book.uuid, isNew: false, payload: bookPayload({ ...book, audioMinutes: audioLength }) });
  }

  record.status = kind === 'backgroundListening' ? 'reading' : input.status;
  record.rating = Number(input.rating) || 0;
  record.review = String(input.review ?? '').trim();
  record.finishedDate = record.status === 'finished' ? date : null;
  if (!record.startDate || date < record.startDate) record.startDate = date;

  saves.unshift({ type: 'ReadingRecord', uuid: record.uuid, isNew: !!record.isNew, payload: recordPayload(record) });
  return { saves, deletes: [] };
}

/** 기록의 상태·평가·감상 고치기 (RecordDetailView) */
export function updateRecord(record, { status, rating, review }) {
  const next = { ...record, rating: Number(rating) || 0, review: String(review ?? '').trim() };
  if (record.kind !== 'backgroundListening' && status) {
    next.status = status;
    if (status === 'finished') {
      if (!record.finishedDate) {
        next.finishedDate = record.sessions.length ? record.sessions[record.sessions.length - 1].date : new Date();
      }
    } else {
      next.finishedDate = null;
    }
  }
  return { saves: [{ type: 'ReadingRecord', uuid: record.uuid, isNew: false, payload: recordPayload(next) }], deletes: [] };
}

export function deleteSession(session) {
  return { saves: [], deletes: [sessionName(session)] };
}

/** 기록 삭제: 날짜별 기록도 함께 (앱은 cascade) */
export function deleteRecord(record) {
  return { saves: [], deletes: [...record.sessions.map(sessionName), `ReadingRecord.${record.uuid}`] };
}

// ── 책 등록 (BookFormView) ──

/**
 * @param input { title, language, series, volume, author, publisher, pageCount, audioMinutes, isbn, levelID, genreID, isMedia, fromSearch }
 */
export function saveBook(data, input) {
  const title = String(input.title ?? '').trim();
  if (!title) return { error: '제목을 입력해 주세요.' };
  const isbnText = String(input.isbn ?? '').trim();
  const isbn13 = normalizeISBN(isbnText);
  if (isbn13) {
    const same = findBookByISBN(data.books, isbn13);
    if (same) return { error: `책장에 이미 있는 책이에요: ${same.title}` };
  }
  const pageCount = Math.max(0, Number(input.pageCount) || 0);
  const audioMinutes = Math.max(0, Number(input.audioMinutes) || 0);
  const isMedia = !!input.isMedia;
  const book = {
    uuid: newID(),
    isbn: isMedia ? '' : (isbn13 ?? isbnText),
    language: input.language === 'english' ? 'english' : 'korean',
    title,
    series: String(input.series ?? '').trim(),
    volume: String(input.volume ?? '').trim(),
    author: String(input.author ?? '').trim(),
    publisher: String(input.publisher ?? '').trim(),
    pageCount: isMedia ? 0 : pageCount,
    audioMinutes,
    level: isMedia ? null : data.levels.find((l) => l.uuid === input.levelID) ?? null,
    genre: isMedia ? null : data.genres.find((g) => g.uuid === input.genreID) ?? null,
    source: isMedia ? 'media' : (input.fromSearch ? 'barcode' : 'manual'),
    createdAt: new Date(),
  };
  return { book, saves: [{ type: 'Book', uuid: book.uuid, isNew: true, payload: bookPayload(book) }], deletes: [] };
}

// ── 학습노트 (StudyNoteFormView) ──

/** 노트에 보일 영역: 숨기지 않았거나 이 노트에 이미 쓴 영역 */
/** 보여줄 영역: 숨기지 않고 이 멤버가 쓰는 영역 + 이 노트에 기록이 있는 영역 (앱 StudyNoteFormView와 같음) */
export function visibleCategories(data, note, member) {
  const used = new Set((note?.entries ?? []).map((e) => e.category?.uuid).filter(Boolean));
  const usedBy = (c) => !member || !c.memberIDs?.length || c.memberIDs.includes(member.uuid);
  return data.categories.filter((c) => (!c.isHidden && usedBy(c)) || used.has(c.uuid));
}

/**
 * @param input { member, date, note(기존 또는 null), values: { [categoryID]: { minutes, comment } }, memo }
 */
export function saveNote(data, input) {
  const { member, note } = input;
  if (!member) return { error: '멤버를 골라 주세요.' };
  const day = startOfDay(input.date);
  const memo = String(input.memo ?? '').trim();
  const filled = [];
  for (const category of visibleCategories(data, note, input.member)) {
    const value = input.values[category.uuid] ?? {};
    const minutes = Math.max(0, Number(value.minutes) || 0);
    const comment = String(value.comment ?? '').trim();
    if (minutes > 0 || comment) filled.push({ category, minutes, comment });
  }
  if (!note && filled.length === 0 && !memo) return { error: '적은 내용이 없어요.' };
  if (filled.some((f) => f.minutes > 24 * 60)) return { error: '하루는 1,440분까지예요.' };

  const saves = [];
  const deletes = [];
  const noteID = note?.uuid ?? newID();
  saves.push({ type: 'StudyNote', uuid: noteID, isNew: !note, payload: {
    memberID: member.uuid,
    date: toSwift(note ? note.date : day),
    memo,
    createdAt: toSwift(note?.createdAt ?? new Date()),
  } });

  const existing = new Map();
  for (const entry of note?.entries ?? []) {
    if (entry.category) existing.set(entry.category.uuid, entry);
  }
  const filledIDs = new Set(filled.map((f) => f.category.uuid));
  for (const [id, entry] of existing) {
    if (!filledIDs.has(id)) deletes.push(`StudyEntry.${entry.uuid}`);
  }
  for (const f of filled) {
    const old = existing.get(f.category.uuid);
    saves.push({ type: 'StudyEntry', uuid: old?.uuid ?? newID(), isNew: !old, payload: {
      noteID, categoryID: f.category.uuid, categoryName: f.category.name, minutes: f.minutes, comment: f.comment,
    } });
  }
  return { saves, deletes };
}

export function deleteNote(note) {
  return { saves: [], deletes: [...note.entries.map((e) => `StudyEntry.${e.uuid}`), `StudyNote.${note.uuid}`] };
}

// ── 도전 (GoalFormView) ──

/**
 * @param input { goal(기존 또는 null), member, title, metric, scope, target, startDate, endDate }
 */
export function saveGoal(input) {
  const { goal, member } = input;
  if (!member) return { error: '멤버를 골라 주세요.' };
  if (!input.startDate || !input.endDate) return { error: '기간을 확인해 주세요.' };
  const start = startOfDay(input.startDate);
  const end = startOfDay(input.endDate);
  if (end < start) return { error: '마지막 날이 시작일보다 빨라요.' };
  const metric = input.metric;
  const hasLanguage = metric !== 'studyMinutes';
  return { saves: [{ type: 'Goal', uuid: goal?.uuid ?? newID(), isNew: !goal, payload: {
    memberID: member.uuid,
    title: String(input.title ?? '').trim(),
    startDate: toSwift(start),
    endDate: toSwift(end),
    metricRaw: metric,
    target: Math.max(1, Number(input.target) || 1),
    scopeRaw: hasLanguage ? input.scope : 'all',
    createdAt: toSwift(goal?.createdAt ?? new Date()),
  } }], deletes: [] };
}

export function deleteGoal(goal) {
  return { saves: [], deletes: [`Goal.${goal.uuid}`] };
}

// ── 입시자료 (MaterialFormView, MaterialPostView) ──

/** 파일 하나의 최대 크기와 글 하나에 넣는 최대 개수 (MaterialFile과 같음) */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_FILE_COUNT = 60;

function postPayload(post) {
  return {
    memberID: post.member?.uuid ?? null, authorName: post.author, categoryRaw: post.category, title: post.title,
    content: post.content, isPinned: post.isPinned, createdAt: toSwift(post.createdAt),
  };
}

/** @param input { post(기존 또는 null), category, member, title, content, isPinned, files(새 File들), removedFileIDs } */
export function savePost(input) {
  const { post, member } = input;
  if (!member && !post) return { error: '올린 사람을 골라 주세요.' };
  const title = String(input.title ?? '').trim();
  if (!title) return { error: '제목을 써 주세요.' };
  const removed = new Set(input.removedFileIDs ?? []);
  const old = post?.files ?? [];
  const files = input.files ?? [];
  const big = files.find((f) => f.size > MAX_FILE_BYTES);
  if (big) return { error: `'${big.name}' 파일이 20MB보다 커서 올릴 수 없어요.` };
  const empty = files.find((f) => f.size === 0);
  if (empty) return { error: `'${empty.name}' 파일이 비어 있어요.` };
  if (old.filter((f) => !removed.has(f.uuid)).length + files.length > MAX_FILE_COUNT) {
    return { error: `파일은 글 하나에 ${MAX_FILE_COUNT}개까지 넣을 수 있어요.` };
  }

  const uuid = post?.uuid ?? newID();
  const now = new Date();
  const order = Math.max(-1, ...old.map((f) => f.sortOrder)) + 1;
  const saves = [{ type: 'MaterialPost', uuid, isNew: !post, payload: postPayload({
    member: member ?? null, author: member?.name ?? post.author, category: materialCategory(input.category).id, title,
    content: String(input.content ?? '').trim(), isPinned: !!input.isPinned, createdAt: post?.createdAt ?? now,
  }) }];
  files.forEach((file, i) => saves.push({ type: 'MaterialFile', uuid: newID(), isNew: true, blob: file, payload: {
    postID: uuid, name: file.name, byteCount: file.size, sortOrder: order + i, createdAt: toSwift(now),
  } }));
  return { uuid, saves, deletes: old.filter((f) => removed.has(f.uuid)).map((f) => `MaterialFile.${f.uuid}`) };
}

export function pinPost(post) {
  return { saves: [{ type: 'MaterialPost', uuid: post.uuid, isNew: false, payload: postPayload({ ...post, isPinned: !post.isPinned }) }], deletes: [] };
}

export function deletePost(post) {
  return { saves: [], deletes: [...post.files.map((f) => `MaterialFile.${f.uuid}`),
    ...post.comments.map((c) => `MaterialComment.${c.uuid}`), `MaterialPost.${post.uuid}`] };
}

export function saveComment(post, member, text) {
  if (!member) return { error: '댓글 쓰는 사람을 골라 주세요.' };
  const content = String(text ?? '').trim();
  if (!content) return { error: '댓글을 써 주세요.' };
  return { saves: [{ type: 'MaterialComment', uuid: newID(), isNew: true, payload: {
    postID: post.uuid, memberID: member.uuid, authorName: member.name, content, createdAt: toSwift(new Date()),
  } }], deletes: [] };
}

export function deleteComment(comment) {
  return { saves: [], deletes: [`MaterialComment.${comment.uuid}`] };
}

// ── 입시자료 글 묶음 가져오기 ──
// { format: 'material-pack', version: 1, posts: [{ uuid, title, author, category, createdAt, content, isPinned,
//   files: [{ uuid, name, byteCount, data(base64) }], comments: [{ uuid, author, content, createdAt }] }] }

const UUID = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/;

/**
 * 묶음 파일을 확인하고 나눠 올릴 순서를 만듭니다. 글 → 댓글 → 파일 순서로 올립니다.
 * @param existing 이미 있는 '종류.uuid' (다시 올리지 않음)
 */
export function planPack(pack, existing) {
  if (pack?.format !== 'material-pack' || pack.version !== 1 || !Array.isArray(pack.posts)) {
    return { error: '입시자료 글 묶음 파일이 아니에요.' };
  }
  const posts = [];
  const comments = [];
  const files = [];
  const now = new Date();
  const when = (text) => { const d = new Date(text); return toSwift(isNaN(d) ? now : d); };
  for (const p of pack.posts) {
    const title = String(p.title ?? '').trim();
    if (!UUID.test(p.uuid) || !title) return { error: '묶음 파일에 제목이나 번호가 없는 글이 있어요.' };
    const list = p.files ?? [];
    if (list.length > MAX_FILE_COUNT) return { error: `'${title}' 글에 파일이 ${MAX_FILE_COUNT}개보다 많아요.` };
    posts.push({ type: 'MaterialPost', uuid: p.uuid, payload: {
      memberID: null, authorName: String(p.author ?? ''), categoryRaw: materialCategory(p.category).id, title,
      content: String(p.content ?? ''), isPinned: !!p.isPinned, createdAt: when(p.createdAt),
    } });
    for (const c of p.comments ?? []) {
      if (!UUID.test(c.uuid)) return { error: `'${title}' 글의 댓글을 읽지 못했어요.` };
      comments.push({ type: 'MaterialComment', uuid: c.uuid, payload: {
        postID: p.uuid, memberID: null, authorName: String(c.author ?? ''), content: String(c.content ?? ''), createdAt: when(c.createdAt),
      } });
    }
    for (const [i, f] of list.entries()) {
      if (!UUID.test(f.uuid) || !f.name || !f.data) return { error: `'${title}' 글의 파일을 읽지 못했어요.` };
      const byteCount = Math.floor(f.data.length / 4) * 3 - (f.data.match(/=*$/)[0].length);
      if (byteCount > MAX_FILE_BYTES) return { error: `'${f.name}' 파일이 20MB보다 커요.` };
      files.push({ type: 'MaterialFile', uuid: f.uuid, base64: f.data, payload: {
        postID: p.uuid, name: String(f.name), byteCount, sortOrder: i, createdAt: when(p.createdAt),
      } });
    }
  }
  const isNew = (item) => !existing.has(`${item.type}.${item.uuid}`);
  const fresh = [posts, comments, files].map((list) => list.filter(isNew));
  const summary = { posts: fresh[0].length, comments: fresh[1].length, files: fresh[2].length,
    skipped: posts.length + comments.length + files.length - fresh.reduce((n, x) => n + x.length, 0),
    bytes: fresh[2].reduce((n, f) => n + f.payload.byteCount, 0) };
  // iCloud 한 번에 올리는 양 제한: 개수 100개, 글자 700KB, 파일 10개·10MB
  const batches = [];
  for (const list of fresh) {
    let batch = [];
    let size = 0;
    for (const item of list) {
      const isFile = item.type === 'MaterialFile';
      const bytes = isFile ? item.payload.byteCount : JSON.stringify(item.payload).length * 3;
      if (batch.length && (batch.length >= (isFile ? 10 : 100) || size + bytes > (isFile ? 10_000_000 : 700_000))) {
        batches.push(batch);
        batch = [];
        size = 0;
      }
      batch.push(item);
      size += bytes;
    }
    if (batch.length) batches.push(batch);
  }
  return { summary, batches };
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf' };

/** 올릴 때 파일 내용을 풀어서 저장 항목으로 */
export function packItem({ base64, ...item }) {
  if (!base64) return { ...item, isNew: true };
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const type = MIME[item.payload.name.split('.').pop().toLowerCase()] ?? 'application/octet-stream';
  return { ...item, isNew: true, blob: new Blob([bytes], { type }) };
}
