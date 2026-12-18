// 가족 책벌레 웹: 시작, 로그인, 탭 전환, 화면 그리기
import * as cloud from './cloud.js';
import { buildData } from './model.js';
import { sampleItems } from './sample.js';
import { esc } from './util.js';
import { avatar } from './views/common.js';
import * as home from './views/home.js';
import * as bookworm from './views/bookworm.js';
import * as study from './views/study.js';
import * as stats from './views/stats.js';
import * as challenge from './views/challenge.js';
import { recordDetail } from './views/detail.js';

const VIEWS = { home, bookworm, study, stats, challenge };
const TITLES = { home: '홈', bookworm: '책벌레', study: '학습노트', stats: '통계', challenge: '도전' };

const app = {
  data: null,
  role: null,
  sample: false,
  tab: localStorage.getItem('tab') || 'home',
  memberID: localStorage.getItem('selectedMemberID') || '',
  states: {
    home: {},
    bookworm: { ...bookworm.initialState },
    study: {},
    stats: { ...stats.initialState },
    challenge: { ...challenge.initialState },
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
    app.data = buildData(result.items);
    showApp();
  } catch (error) {
    showError(error);
  }
}

function useSample() {
  app.sample = true;
  app.role = 'sample';
  app.data = buildData(sampleItems());
  showApp();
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
  $('sheet-body').innerHTML = html;
  const sheet = $('sheet');
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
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
    $('sheet').close();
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
    const record = app.data.records.find((r) => r.uuid === el.dataset.id);
    if (record) openSheet(recordDetail(record));
  },
  openNote(el) {
    const note = app.data.notes.find((n) => n.uuid === el.dataset.id);
    if (note) openSheet(study.noteDetail(note));
  },
  period(el) {
    const ctx = { data: app.data, member: currentMember(), state: app.states.stats };
    const html = stats.periodDetail(ctx, Number(el.dataset.index));
    if (html) openSheet(html);
    else render();
  },
  closeSheet() {
    $('sheet').close();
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

// 창 바깥(어두운 부분)을 누르면 닫기
$('sheet').addEventListener('click', (event) => {
  if (event.target === $('sheet')) $('sheet').close();
});

start().catch(showError);
