// 가족 책벌레 웹: 시작, 로그인, 탭 전환, 화면 그리기
import * as cloud from './cloud.js';
import { buildData } from './model.js';
import { sampleItems } from './sample.js';
import { esc } from './util.js';
import { avatar } from './views/common.js';
import * as home from './views/home.js';
import * as bookworm from './views/bookworm.js';
import * as recommend from './views/recommend.js';
import * as study from './views/study.js';
import * as stats from './views/stats.js';
import * as material from './views/material.js';
import { recordDetail } from './views/detail.js';
import * as forms from './views/forms.js';
import * as edit from './edit.js';
import { shortError, uploadBatches } from './packupload.js';
import { searchBooks, fetchCover } from './books.js';
import { noteFor } from './stats.js';

const VIEWS = { home, bookworm, study, stats, material };
const TITLES = { home: '홈', bookworm: '책벌레', study: '학습노트', stats: '통계', material: '입시자료' };

const app = {
  data: null,
  /** iCloud에서 받은 원본 항목 ('종류.uuid' → { type, uuid, payload, imageURL }) */
  items: new Map(),
  /** 지금 열린 창 (다시 그릴 때 씀) */
  sheet: null,
  role: null,
  sample: false,
  config: null,
  tab: VIEWS[localStorage.getItem('tab')] ? localStorage.getItem('tab') : 'home',
  memberID: localStorage.getItem('selectedMemberID') || '',
  states: {
    home: {},
    bookworm: { ...bookworm.initialState },
    study: study.initialState(),
    stats: { ...stats.initialState },
    material: { ...material.initialState },
  },
};

const $ = (id) => document.getElementById(id);

async function loadConfig() {
  try {
    return (await import('../config.js')).CONFIG;
  } catch {
    return (await import('../config.example.js')).CONFIG;
  }
}

// ── 시작 화면 (로그인 / 안내) ──

function showGate(html, { signIn = false } = {}) {
  document.body.classList.add('gated');
  $('gate-message').innerHTML = html;
  $('apple-sign-in-button').hidden = !signIn;
}

function showError(error) {
  console.error(error);
  const text = String(error?.message ?? error?._reason ?? error);
  const code = error?.code ?? error?._ckErrorCode ?? '';
  const hint = /AUTHENTICATION_FAILED|API Token/i.test(`${code} ${text}`)
    ? '<p>API 토큰이 맞지 않아요. CloudKit 콘솔에서 <b>Production</b> 환경으로 만든 토큰인지, 허용 주소가 이 사이트인지 확인해 주세요. (docs/WEB_GUIDE.md 1번)</p>'
    : '';
  showGate(`
    <h2>가족 기록을 불러오지 못했어요</h2>
    <p class="error">${esc(text)}</p>${hint}
    <p><button class="primary" data-action="reload">다시 시도</button></p>`);
}

async function start() {
  if (new URLSearchParams(location.search).has('sample')) {
    useSample();
    return;
  }
  const config = await loadConfig();
  app.config = config;
  if (!config.apiToken) {
    showGate(`
      <h2>아직 iCloud 연결 설정이 안 됐어요</h2>
      <p>CloudKit 콘솔에서 만든 API 토큰을 <code>web/config.js</code>에 넣어야 가족 기록을 볼 수 있어요.<br>
      (안내: <code>docs/WEB_GUIDE.md</code>)</p>
      <p><button class="primary" data-action="sample">샘플 데이터로 둘러보기</button></p>`);
    return;
  }

  showGate('<h2>iCloud에 연결하는 중…</h2>');
  let user;
  try {
    user = await cloud.setUp(config);
  } catch (error) {
    showError(error);
    return;
  }
  cloud.whenSignedOut().then(() => location.reload());
  if (!user) {
    showGate(`
      <h2>가족 책벌레</h2>
      <p>아이폰 앱에서 쓰는 <b>Apple ID</b>로 로그인하면<br>가족 독서 기록을 볼 수 있어요.</p>`, { signIn: true });
    await cloud.whenSignedIn();
  }
  await loadFamily();
}

async function loadFamily() {
  showGate('<h2>가족 기록을 받는 중…</h2><p id="gate-progress" class="sub"></p>');
  try {
    const result = await cloud.fetchFamily((count) => {
      const el = $('gate-progress');
      if (el) el.textContent = `${count}개 받음`;
    });
    if (!result) {
      showGate(`
        <h2>가족 기록이 없어요</h2>
        <p>이 Apple ID로는 가족 공유가 보이지 않아요.<br>
        아이폰 앱의 <b>설정 → 가족 공유</b>에서 공유를 시작했거나 초대를 받은 Apple ID로 로그인해 주세요.</p>
        <p><button class="primary" data-action="signout">다른 Apple ID로 로그인</button></p>`);
      return;
    }
    app.role = result.role;
    setItems(result.items);
    showApp();
  } catch (error) {
    showError(error);
  }
}

function useSample() {
  app.sample = true;
  app.role = 'sample';
  setItems(sampleItems());
  showApp();
}

function setItems(items) {
  app.items = new Map(items.map((item) => [`${item.type}.${String(item.uuid).toUpperCase()}`, { ...item, uuid: String(item.uuid).toUpperCase() }]));
  app.data = buildData([...app.items.values()]);
}

// ── 저장 ──

let toastTimer;
function toast(text) {
  const el = $('toast');
  // 창이 열려 있으면 창 위에 보이도록 창 안으로 옮김
  const parent = $('sheet').open ? $('sheet') : document.body;
  if (el.parentElement !== parent) parent.appendChild(el);
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function formError(form, text) {
  const el = (form ?? $('sheet-body')).querySelector('.form-error');
  if (el) {
    el.textContent = text;
    el.hidden = !text;
    if (text) el.scrollIntoView({ block: 'nearest' });
  } else if (text) {
    alert(text);
  }
}

/**
 * 바뀐 것을 iCloud에 올리고 화면 데이터에 반영합니다. (샘플은 이 화면에서만 바뀜)
 * @param change edit.js가 만든 { saves, deletes } 또는 { error }
 */
async function commit(change, form = null) {
  if (change.error) {
    formError(form, change.error);
    return false;
  }
  const button = form?.querySelector('button[type="submit"]');
  const label = button?.textContent;
  if (button) { button.disabled = true; button.textContent = '저장하는 중…'; }
  let urls = new Map();
  try {
    if (!app.sample) urls = await cloud.saveItems(change.saves, change.deletes);
  } catch (error) {
    console.error(error);
    formError(form, `저장하지 못했어요. ${error?.message ?? error}\n인터넷 연결을 확인하고 다시 눌러 주세요.`);
    return false;
  } finally {
    if (button) { button.disabled = false; button.textContent = label; }
  }
  applyChange(change, urls);
  render();
  toast(app.sample ? '샘플이라 이 화면에서만 바뀌어요 (iCloud에 저장 안 함)' : '저장했어요. 아이폰 앱을 열면 함께 보여요.');
  return true;
}

/** 저장한 것을 화면 데이터에 반영 */
function applyChange(change, urls) {
  for (const item of change.saves) {
    const key = `${item.type}.${item.uuid}`;
    const old = app.items.get(key);
    // 방금 올린 파일은 iCloud 주소, 없으면(샘플) 이 화면에서만 쓰는 주소
    const fileURL = item.blob ? urls.get(key) ?? URL.createObjectURL(item.blob) : null;
    app.items.set(key, { type: item.type, uuid: item.uuid, payload: item.payload, imageURL: fileURL ?? item.imageURL ?? old?.imageURL ?? null });
  }
  for (const key of change.deletes) app.items.delete(key);
  app.data = buildData([...app.items.values()]);
}

function closeSheet() {
  app.sheet = null;
  $('sheet').close();
}

function ctx() {
  return { data: app.data, member: currentMember() };
}

function showSheet(sheet) {
  app.sheet = sheet;
  let html = '';
  switch (sheet.type) {
    case 'pick': html = forms.pickBook(ctx(), sheet.kind); break;
    case 'entry': {
      const book = app.data.books.find((b) => b.uuid === sheet.bookID);
      if (!book) { closeSheet(); return; }
      html = forms.entryForm(ctx(), { book, kind: sheet.kind, memberID: sheet.memberID });
      break;
    }
    case 'book': html = forms.bookForm(ctx(), sheet); break;
    case 'record': {
      const record = app.data.records.find((r) => r.uuid === sheet.id);
      if (!record) { closeSheet(); return; }
      html = recordDetail(record, { editable: true }) + forms.recordEditor(record);
      break;
    }
    case 'note': html = forms.noteForm(ctx(), sheet); break;
    case 'goal': {
      const goal = sheet.id ? app.data.goals.find((g) => g.uuid === sheet.id) : null;
      html = forms.goalForm(ctx(), { goal });
      break;
    }
    case 'post': {
      const post = app.data.posts.find((p) => p.uuid === sheet.id);
      if (!post) { closeSheet(); return; }
      html = material.postDetail(ctx(), post);
      break;
    }
    case 'packForm': html = material.packForm(sheet); break;
    case 'postForm': {
      const post = sheet.id ? app.data.posts.find((p) => p.uuid === sheet.id) : null;
      if (sheet.id && !post) { closeSheet(); return; }
      html = material.postForm(ctx(), { post, category: sheet.category });
      break;
    }
    default: return;
  }
  openSheet(html);
}

/** 글 보기 창을 다시 그림 (쓰던 댓글은 남김) */
function reopenPost(id) {
  const draft = $('sheet-body').querySelector('form[data-submit="saveComment"] textarea')?.value ?? '';
  showSheet({ type: 'post', id });
  const input = $('sheet-body').querySelector('form[data-submit="saveComment"] textarea');
  if (input) input.value = draft;
}

const findPost = (id) => app.data.posts.find((p) => p.uuid === id);

function openNoteSheet(memberID, date) {
  const member = app.data.members.find((m) => m.uuid === memberID) ?? currentMember();
  const note = noteFor(member, date, app.data.notes);
  showSheet({ type: 'note', memberID: member.uuid, date: note?.date ?? edit.dayFromInput(edit.dateInputValue(date)), note });
}

/** 새 책 등록 창의 칸들을 읽어 둠 (언어를 바꾸거나 다시 그릴 때) */
function readBookDraft(form) {
  const f = new FormData(form);
  const draft = {};
  for (const key of ['title', 'series', 'volume', 'author', 'publisher', 'pageCount', 'audioMinutes', 'isbn', 'levelID', 'genreID', 'thumbnail', 'language']) {
    draft[key] = f.get(key) ?? '';
  }
  draft.isMedia = f.get('isMedia') === 'on';
  draft.fromSearch = f.get('fromSearch') === '1';
  return draft;
}

// ── 앱 화면 ──

function showApp() {
  document.body.classList.remove('gated');
  const roleText = { owner: '가족 공유 (내가 만듦)', participant: '가족 공유 (참여)', sample: '샘플 데이터' }[app.role] ?? '';
  $('role').textContent = roleText;
  $('refresh').hidden = app.sample;
  render();
}

function currentMember() {
  const members = app.data.members;
  return members.find((m) => m.uuid === app.memberID) ?? members[0] ?? null;
}

function render() {
  if (!app.data) return;
  const member = currentMember();
  if (member && member.uuid !== app.memberID) app.memberID = member.uuid;

  document.querySelectorAll('[data-tab]').forEach((el) => el.classList.toggle('on', el.dataset.tab === app.tab));
  document.title = `${TITLES[app.tab]} · 가족 책벌레`;

  $('chips').innerHTML = app.data.members.map((m) => `
    <button class="chip ${m.uuid === member?.uuid ? 'on' : ''}" data-action="member" data-id="${m.uuid}" style="--c:${m.color}">
      ${avatar(m, 24)}<span>${esc(m.name)}</span>
    </button>`).join('');

  const main = $('main');
  if (!member) {
    main.innerHTML = `<div class="page narrow"><div class="card empty-box">멤버가 없어요. 아이폰 앱의 설정 → 멤버 관리에서 가족을 추가해 주세요.</div></div>`;
    return;
  }

  // 검색칸에 쓰는 중이면 다시 그린 뒤에도 이어서 쓸 수 있게
  const focused = document.activeElement?.dataset?.input;
  const caret = document.activeElement?.selectionStart;

  main.innerHTML = VIEWS[app.tab].render({ data: app.data, member, state: app.states[app.tab] });

  if (focused) {
    const input = main.querySelector(`[data-input="${focused}"]`);
    if (input) {
      input.focus();
      if (caret !== undefined && caret !== null) input.setSelectionRange(caret, caret);
    }
  }
}

function openSheet(html) {
  const sheet = $('sheet');
  const same = sheet.open && app.sheet && $('sheet-body').dataset.type === app.sheet.type;
  const scroll = sheet.scrollTop;
  $('sheet-body').innerHTML = html;
  $('sheet-body').dataset.type = app.sheet?.type ?? '';
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = same ? scroll : 0;
}

function parseValue(raw) {
  if (raw === 'null') return null;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^-?\d+$/.test(raw)) return Number(raw);
  return raw;
}

// ── 버튼·선택 처리 ──

const actions = {
  tab(el) {
    app.tab = el.dataset.tab;
    localStorage.setItem('tab', app.tab);
    closeSheet();
    render();
    window.scrollTo(0, 0);
  },
  member(el) {
    app.memberID = el.dataset.id;
    localStorage.setItem('selectedMemberID', app.memberID);
    render();
  },
  set(el) {
    const state = app.states[app.tab];
    const key = el.dataset.key;
    state[key] = parseValue(el.dataset.value ?? el.value);
    if (app.tab === 'bookworm' && key === 'kind') {
      state.status = null;
      state.sort = 'recent';
    }
    if (app.tab === 'stats' && key === 'section' && state.section !== 'study') {
      state.metric = state.section === 'reading' ? 'pages' : 'focusedMinutes';
    }
    render();
  },
  step(el) {
    const state = app.states[app.tab];
    const delta = Number(el.dataset.delta);
    if (el.dataset.key === 'month') {
      const date = new Date(state.year, state.month - 1 + delta, 1);
      state.year = date.getFullYear();
      state.month = date.getMonth() + 1;
    } else {
      state.year += delta;
    }
    render();
  },
  toggle(el) {
    app.states[app.tab][el.dataset.key] = el.checked;
    render();
  },
  openRecord(el) {
    showSheet({ type: 'record', id: el.dataset.id });
  },
  openNote(el) {
    const note = app.data.notes.find((n) => n.uuid === el.dataset.id);
    if (note) showSheet({ type: 'note', memberID: note.member?.uuid ?? currentMember().uuid, date: note.date, note });
  },

  // ── 책추천 ──
  recommend(el) {
    recommend.choose(app.states.bookworm.recommend, el.dataset.key, el.dataset.value);
    render();
  },

  // ── 기록 입력 ──
  addRecord(el) {
    showSheet({ type: 'pick', kind: el.dataset.kind || app.states.bookworm.kind || 'reading' });
  },
  pickBook(el) {
    showSheet({ type: 'entry', bookID: el.dataset.id, kind: el.dataset.kind, memberID: currentMember().uuid });
  },
  addSession(el) {
    const record = app.data.records.find((r) => r.uuid === el.dataset.id);
    if (record?.book) showSheet({ type: 'entry', bookID: record.book.uuid, kind: record.kind, memberID: record.member?.uuid ?? currentMember().uuid });
  },
  entryMember(el) {
    const form = el.closest('form');
    showSheet({ ...app.sheet, memberID: el.value });
    if (form) formError(null, '');
  },
  newBook(el) {
    showSheet({ type: 'book', kind: el.dataset.kind, draft: {}, results: null, query: '' });
  },
  backToPick(el) {
    showSheet({ type: 'pick', kind: el.dataset.kind });
  },
  useResult(el) {
    const result = app.sheet?.results?.[Number(el.dataset.index)];
    if (!result) return;
    const form = $('sheet-body').querySelector('form[data-submit="saveBook"]');
    const old = form ? readBookDraft(form) : {};
    const series = old.series ?? '';
    const level = edit.inheritedLevel(app.data.books, series, result.language);
    showSheet({ ...app.sheet, results: null, draft: {
      ...old, title: result.title, author: result.author, publisher: result.publisher,
      pageCount: result.pageCount || '', isbn: result.isbn, language: result.language,
      thumbnail: result.thumbnail, fromSearch: true, levelID: level?.uuid ?? old.levelID ?? '',
    } });
  },
  async deleteSession(el) {
    const record = app.data.records.find((r) => r.uuid === el.dataset.record);
    const session = record?.sessions.find((x) => x.uuid === el.dataset.id);
    if (!session || !confirm('이 날의 기록을 지울까요?')) return;
    if (await commit(edit.deleteSession(session))) showSheet({ type: 'record', id: record.uuid });
  },
  async deleteRecord(el) {
    const record = app.data.records.find((r) => r.uuid === el.dataset.id);
    if (!record || !confirm('이 기록을 삭제할까요?\n날짜별 기록도 함께 삭제돼요. 책장의 책 정보는 남아 있어요.')) return;
    if (await commit(edit.deleteRecord(record), el.closest('form'))) closeSheet();
  },

  // ── 학습노트 ──
  readDay(el) {
    study.pickReadDay(app.states.study, Number(el.dataset.value));
    render();
  },
  readDayStep(el) {
    study.moveReadDay(app.states.study, Number(el.dataset.delta));
    render();
  },
  readDate(el) {
    const date = edit.dayFromInput(el.value);
    if (date) study.setReadDate(app.states.study, el.dataset.key, date);
    render();
  },
  writeNote(el) {
    openNoteSheet(currentMember().uuid, el.dataset.date ? new Date(Number(el.dataset.date)) : new Date());
  },
  noteReload(el) {
    const form = el.closest('form');
    const f = new FormData(form);
    const date = edit.dayFromInput(f.get('date'));
    if (date) openNoteSheet(f.get('member'), date);
  },
  async deleteNote(el) {
    const note = app.data.notes.find((n) => n.uuid === el.dataset.id);
    if (!note || !confirm('이 날의 학습노트를 삭제할까요?')) return;
    if (await commit(edit.deleteNote(note), el.closest('form'))) closeSheet();
  },

  // ── 입시자료 ──
  openPost(el) {
    showSheet({ type: 'post', id: el.dataset.id });
  },
  writePost() {
    showSheet({ type: 'postForm', id: null, category: app.states.material.category });
  },
  openPack() {
    showSheet({ type: 'packForm' });
  },
  editPost(el) {
    showSheet({ type: 'postForm', id: el.dataset.id });
  },
  async pinPost(el) {
    const post = findPost(el.dataset.id);
    if (!post) return;
    el.disabled = true;
    if (await commit(edit.pinPost(post))) reopenPost(post.uuid);
    else el.disabled = false;
  },
  async deletePost(el) {
    const post = findPost(el.dataset.id);
    if (!post || !confirm('이 글을 삭제할까요?\n첨부 파일과 댓글도 함께 지워지고 되돌릴 수 없어요.')) return;
    if (await commit(edit.deletePost(post), el.closest('form'))) closeSheet();
  },
  async deleteComment(el) {
    const comment = findPost(el.dataset.post)?.comments.find((c) => c.uuid === el.dataset.id);
    if (!comment || !confirm('이 댓글을 삭제할까요?')) return;
    if (await commit(edit.deleteComment(comment))) reopenPost(el.dataset.post);
  },

  // ── 도전 ──
  newGoal() {
    showSheet({ type: 'goal', id: null });
  },
  editGoal(el) {
    showSheet({ type: 'goal', id: el.dataset.id });
  },
  goalMetric(el) {
    const form = el.closest('form');
    form.querySelector('.goal-scope').hidden = el.value === 'studyMinutes';
    form.querySelector('.goal-unit').textContent = { pages: '쪽', books: '권' }[el.value] ?? '분';
  },
  goalPeriod(el) {
    const form = el.closest('form');
    const now = new Date();
    let start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let end;
    if (el.dataset.period === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    } else if (el.dataset.period === 'year') {
      start = new Date(now.getFullYear(), 0, 1);
      end = new Date(now.getFullYear(), 11, 31);
    } else {
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 29);
    }
    form.startDate.value = edit.dateInputValue(start);
    form.endDate.value = edit.dateInputValue(end);
  },
  async deleteGoal(el) {
    const goal = app.data.goals.find((g) => g.uuid === el.dataset.id);
    if (!goal || !confirm('이 도전을 삭제할까요?')) return;
    if (await commit(edit.deleteGoal(goal), el.closest('form'))) closeSheet();
  },
  period(el) {
    const ctx = { data: app.data, member: currentMember(), state: app.states.stats };
    const html = stats.periodDetail(ctx, Number(el.dataset.index));
    if (html) openSheet(html);
    else render();
  },
  closeSheet() {
    closeSheet();
  },
  refresh() {
    loadFamily();
  },
  sample() {
    useSample();
  },
  signout() {
    cloud.signOut();
    setTimeout(() => location.reload(), 300);
  },
  reload() {
    location.reload();
  },
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action], [data-tab]');
  if (!el || el.disabled) return;
  if (el.dataset.tab && !el.dataset.action) {
    actions.tab(el);
    return;
  }
  const handler = actions[el.dataset.action];
  if (handler) {
    event.preventDefault();
    handler(el);
  }
});

document.addEventListener('change', (event) => {
  const el = event.target.closest('[data-change]');
  if (el) actions[el.dataset.change]?.(el);
});

let searchTimer;
document.addEventListener('input', (event) => {
  const el = event.target.closest('[data-input]');
  if (!el) return;
  app.states[app.tab][el.dataset.input] = el.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(render, 150);
});

// ── 입력 창 저장 ──

const submits = {
  async saveEntry(form) {
    const f = new FormData(form);
    const member = app.data.members.find((m) => m.uuid === f.get('member'));
    const book = app.data.books.find((b) => b.uuid === form.dataset.book);
    const change = edit.saveEntry(app.data, {
      member, book, kind: form.dataset.kind, date: edit.dayFromInput(f.get('date')),
      startPage: f.get('startPage') ?? '', endPage: f.get('endPage') ?? '', minutes: f.get('minutes') ?? '',
      audioLength: f.get('audioLength') ?? '', status: f.get('status') ?? 'reading',
      rating: f.get('rating'), review: f.get('review'),
    });
    if (await commit(change, form)) closeSheet();
  },
  async searchBook(form) {
    const query = new FormData(form).get('query');
    const bookForm = $('sheet-body').querySelector('form[data-submit="saveBook"]');
    const draft = bookForm ? readBookDraft(bookForm) : {};
    showSheet({ ...app.sheet, draft, query, searching: true });
    try {
      const results = await searchBooks(query, app.config?.googleBooksApiKey ?? '');
      showSheet({ ...app.sheet, draft, query, searching: false, results });
    } catch (error) {
      showSheet({ ...app.sheet, draft, query, searching: false, results: [] });
      formError(null, String(error?.message ?? error));
    }
  },
  async saveBook(form) {
    const draft = readBookDraft(form);
    const result = edit.saveBook(app.data, draft);
    if (result.error) {
      formError(form, result.error);
      return;
    }
    if (!(await commit(result, form))) return;
    // 표지: 찾은 책이면 표지 이미지를 함께 올려 봄 (안 되면 아이폰 앱에서 넣으면 돼요)
    if (draft.thumbnail) {
      const key = `Book.${result.book.uuid}`;
      const item = app.items.get(key);
      if (item) item.imageURL = draft.thumbnail;
      if (!app.sample) {
        const blob = await fetchCover(draft.thumbnail);
        if (blob) {
          try {
            const url = await cloud.saveImage('Book', result.book.uuid, blob);
            if (url && item) item.imageURL = url;
          } catch (error) {
            console.warn('표지 올리기 실패', error);
          }
        }
      }
      app.data = buildData([...app.items.values()]);
    }
    showSheet({ type: 'entry', bookID: result.book.uuid, kind: form.dataset.kind, memberID: currentMember().uuid });
  },
  async updateRecord(form) {
    const record = app.data.records.find((r) => r.uuid === form.dataset.id);
    if (!record) return;
    const f = new FormData(form);
    if (await commit(edit.updateRecord(record, { status: f.get('status'), rating: f.get('rating'), review: f.get('review') }), form)) {
      showSheet({ type: 'record', id: record.uuid });
    }
  },
  async saveNote(form) {
    const f = new FormData(form);
    const member = app.data.members.find((m) => m.uuid === f.get('member'));
    const date = edit.dayFromInput(f.get('date'));
    const note = member && date ? noteFor(member, date, app.data.notes) : null;
    const values = {};
    for (const category of app.data.categories) {
      // 입력은 시간·분, 저장은 분 하나로
      const minutes = (Number(f.get(`hr-${category.uuid}`)) || 0) * 60 + (Number(f.get(`min-${category.uuid}`)) || 0);
      values[category.uuid] = { minutes, comment: f.get(`com-${category.uuid}`) ?? '' };
    }
    if (await commit(edit.saveNote(app.data, { member, date, note, values, memo: f.get('memo') }), form)) closeSheet();
  },
  async savePost(form) {
    const f = new FormData(form);
    const change = edit.savePost({
      post: form.dataset.id ? findPost(form.dataset.id) ?? null : null, category: f.get('category'),
      member: app.data.members.find((m) => m.uuid === f.get('member')) ?? null,
      title: f.get('title'), content: f.get('content'), isPinned: f.get('isPinned') === 'on',
      files: f.getAll('files').filter((x) => x.name), removedFileIDs: f.getAll('removeFile'),
    });
    if (await commit(change, form)) showSheet({ type: 'post', id: change.uuid });
  },
  /** 글 묶음 파일: 먼저 확인하고(1), 한 번 더 누르면 조금씩 나눠 올림(2). 이미 있는 것은 건너뜀 */
  async importPack(form) {
    const button = form.querySelector('button[type="submit"]');
    if (app.pack?.running) return;
    if (!app.sheet?.summary) {
      const file = new FormData(form).get('pack');
      if (!file?.name) { formError(form, '묶음 파일을 골라 주세요.'); return; }
      button.disabled = true;
      button.textContent = '읽는 중…';
      let plan;
      try {
        plan = edit.planPack(JSON.parse(await file.text()), new Set(app.items.keys()));
      } catch (error) {
        console.error(error);
        plan = { error: '묶음 파일을 읽지 못했어요. 파일을 확인해 주세요.' };
      }
      button.disabled = false;
      button.textContent = '확인하기';
      if (plan.error) { formError(form, plan.error); return; }
      app.pack = plan;
      showSheet({ type: 'packForm', summary: plan.summary, sample: app.sample });
      return;
    }
    const { batches } = app.pack;
    app.pack.running = true;
    let count = 0;
    button.disabled = true;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    try {
      const failed = await uploadBatches(batches, async (batch, overwrite) => {
        const saves = batch.map(edit.packItem);
        return { saves, urls: app.sample ? new Map() : await cloud.saveItems(saves, [], { overwrite }) };
      }, {
        onSaved: (_, { saves, urls }) => { applyChange({ saves, deletes: [] }, urls); count += saves.length; },
        onProgress: (done, total, again) => {
          button.textContent = `${again ? '다시 연결하는 중…' : '올리는 중…'} ${done} / ${total}`;
        },
      });
      app.pack = null;
      render();
      if (failed.length) {
        showSheet({ type: 'packForm' });
        formError(null, `${count}개를 올렸고 ${failed.length}개는 올리지 못했어요. 같은 파일을 다시 고르면 남은 것만 올려요.\n${failed.slice(0, 5).map((f) => f.payload.name ?? f.payload.title ?? '댓글').join(', ')}`);
        return;
      }
      closeSheet();
      toast(app.sample ? '샘플이라 이 화면에서만 보여요 (iCloud에 저장 안 함)' : '모두 올렸어요. 아이폰 앱을 열면 함께 보여요.');
    } catch (error) {
      console.error(error);
      app.pack = null;
      render();
      showSheet({ type: 'packForm' });
      formError(null, `${shortError(error)} 이번에 ${count}개까지 올렸어요.\n같은 파일을 다시 고르면 남은 것만 올려요.`);
    } finally {
      window.removeEventListener('beforeunload', warn);
    }
  },
  async saveComment(form) {
    const post = findPost(form.dataset.id);
    if (!post) return;
    const f = new FormData(form);
    const member = app.data.members.find((m) => m.uuid === f.get('member'));
    if (await commit(edit.saveComment(post, member, f.get('content')), form)) {
      showSheet({ type: 'post', id: post.uuid });
    }
  },
  async saveGoal(form) {
    const f = new FormData(form);
    const goal = form.dataset.id ? app.data.goals.find((g) => g.uuid === form.dataset.id) : null;
    const change = edit.saveGoal({
      goal, member: app.data.members.find((m) => m.uuid === f.get('member')),
      title: f.get('title'), metric: f.get('metric'), scope: f.get('scope') ?? 'all', target: f.get('target'),
      startDate: edit.dayFromInput(f.get('startDate')), endDate: edit.dayFromInput(f.get('endDate')),
    });
    if (await commit(change, form)) closeSheet();
  },
};

document.addEventListener('submit', (event) => {
  const form = event.target.closest('form[data-submit]');
  if (!form) return;
  event.preventDefault();
  formError(form, '');
  submits[form.dataset.submit]?.(form);
});

// 새 책 등록: 언어를 바꾸면 그 언어의 책단계로, 시리즈를 쓰면 책단계 이어받기
document.addEventListener('change', (event) => {
  const form = event.target.closest('form[data-submit="saveBook"]');
  if (!form || !app.sheet || app.sheet.type !== 'book') return;
  const name = event.target.name;
  if (name !== 'language' && name !== 'series') return;
  const draft = readBookDraft(form);
  const level = edit.inheritedLevel(app.data.books, draft.series, draft.language);
  if (level) draft.levelID = level.uuid;
  else if (name === 'language') draft.levelID = '';
  showSheet({ ...app.sheet, draft });
});

// 책 고르기 창: 찾는 글자로 목록 거르기
document.addEventListener('input', (event) => {
  const el = event.target.closest('[data-filter]');
  if (!el) return;
  const words = el.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  $('sheet-body').querySelectorAll(`.${el.dataset.filter} [data-search]`).forEach((row) => {
    row.hidden = !words.every((w) => row.dataset.search.includes(w));
  });
});

// 창 바깥(어두운 부분)을 누르면 닫기
$('sheet').addEventListener('click', (event) => {
  if (event.target === $('sheet')) closeSheet();
});
$('sheet').addEventListener('close', () => { app.sheet = null; });

start().catch(showError);
