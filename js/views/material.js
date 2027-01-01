// 입시자료: 자료 목록, 글 보기(첨부 파일·댓글), 올리기 창 (앱 Views/Material과 같은 규칙)
import { esc, monthDay } from '../util.js';
import { MATERIAL_CATEGORIES, materialCategory, memberDisplayName } from '../model.js';
import { MAX_FILE_COUNT } from '../edit.js';
import { linked, photoNames, plainText, previewText, richText } from '../richtext.js';
import { avatar, emptyBox } from './common.js';

export const initialState = { category: null, search: '' };

/** 방금 / 5분 전 / 3시간 전 / 12월 31일 / 2025년 12월 31일 (앱 MaterialDate와 같음) */
export function postDate(date, now = new Date()) {
  if (!date) return '';
  const seconds = (now - date) / 1000;
  if (seconds < 60) return '방금';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}분 전`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}시간 전`;
  return date.getFullYear() === now.getFullYear() ? monthDay(date) : `${date.getFullYear()}년 ${monthDay(date)}`;
}

export function sizeText(bytes) {
  return bytes < 1048576 ? `${Math.max(1, Math.floor(bytes / 1024))}KB` : `${(bytes / 1048576).toFixed(1)}MB`;
}

/** 가족이 아닌 글쓴이(가져온 글)나 지운 멤버는 회색 동그라미에 이름 첫 글자 */
const authorAvatar = ({ member, author }, size) => avatar(member ?? { name: author, color: '#8e8e93' }, size);

function head(post) {
  const category = materialCategory(post.category);
  return `<div class="post-head">
    ${authorAvatar(post, 28)}
    <div class="grow"><b>${esc(post.author)}</b><div class="sub">${postDate(post.createdAt)}</div></div>
    ${post.isPinned ? '<span title="고정한 글">📌</span>' : ''}
    <span class="badge" style="color:${category.color};background:${category.color}22">${category.label}</span>
  </div>`;
}

export function visiblePosts(posts, s) {
  const query = s.search.trim().toLowerCase();
  const list = posts.filter((p) => (!s.category || p.category === s.category)
    && (!query || [p.title, plainText(p.content), p.author, ...p.files.map((f) => f.name)].join('\n').toLowerCase().includes(query)));
  return [...list.filter((p) => p.isPinned), ...list.filter((p) => !p.isPinned)];
}

function card(post) {
  const inline = photoNames(post.content);
  const [first, ...rest] = post.files.filter((f) => !inline.has(f.name));
  const photos = post.files.filter((f) => inline.has(f.name)).length;
  return `<button class="card post-card" data-action="openPost" data-id="${post.uuid}">
    ${head(post)}
    <div class="post-main">
      <div class="post-title">${esc(post.title)}</div>
      ${post.content ? `<div class="sub post-preview">${esc(previewText(post.content))}</div>` : ''}
    </div>
    <div class="sub post-foot">
      ${photos ? `<span class="nowrap" title="글 속 사진">🖼 ${photos}</span>` : ''}
      ${first ? `<span class="file-name">📎 ${esc(first.name)}</span>${rest.length ? `<span class="nowrap">외 ${rest.length}개</span>` : ''}` : ''}
      <span class="spacer"></span><span class="nowrap">💬 ${post.comments.length}</span>
    </div>
  </button>`;
}

export function render({ data, state: s }) {
  const list = visiblePosts(data.posts, s);
  return `<div class="page narrow">
    <button class="primary wide add-button" data-action="writePost">+ 자료 올리기</button>
    <div class="pills">${[['null', '전체'], ...MATERIAL_CATEGORIES.map((c) => [c.id, c.label])].map(([value, label]) =>
      `<button class="${value === (s.category ?? 'null') ? 'on' : ''}" data-action="set" data-key="category" data-value="${value}">${label}</button>`).join('')}</div>
    <input type="search" class="search post-search" placeholder="제목·내용·파일 이름 검색" value="${esc(s.search)}" data-input="search">
    <div class="pack-link"><button class="ghost" data-action="openPack">글 묶음 가져오기</button></div>
    ${list.length ? list.map(card).join('') : emptyBox(data.posts.length ? '맞는 자료가 없어요.' : '아직 자료가 없어요. 입시 정보, 학교 안내, 문제지를 PDF나 사진과 함께 올려 보세요.')}
  </div>`;
}

const memberOptions = (data, selectedID) => data.members.map((m) =>
  `<option value="${m.uuid}" ${m.uuid === selectedID ? 'selected' : ''}>${esc(memberDisplayName(m))}</option>`).join('');

function fileItem(file) {
  if (!file.url) return `<div class="file-item"><span class="file-name">📎 ${esc(file.name)}</span><span class="sub nowrap">열 수 없음</span></div>`;
  // 이 화면에서 만든 주소(blob:)는 내려받기로만 (웹 문서가 이 사이트에서 실행되지 않게)
  const open = file.url.startsWith('blob:') ? `download="${esc(file.name)}"` : 'target="_blank" rel="noopener noreferrer"';
  const image = /\.(jpe?g|png|gif|webp)$/i.test(file.name)
    ? `<img src="${esc(file.url)}" alt="${esc(file.name)}" loading="lazy" referrerpolicy="no-referrer">` : '';
  return `<a class="file-item" href="${esc(file.url)}" ${open}>${image}
    <span class="file-name">📎 ${esc(file.name)}</span><span class="sub nowrap">${sizeText(file.byteCount)}</span></a>`;
}

/** 글 보기 창 */
export function postDetail({ data, member }, post) {
  const inline = photoNames(post.content);
  return `
    ${head(post)}
    <h2 class="post-heading">${esc(post.title)}</h2>
    ${richText(post.content, post.files)}
    ${post.files.filter((f) => !inline.has(f.name)).map(fileItem).join('')}
    <h3>댓글 ${post.comments.length}개</h3>
    <div class="list">${post.comments.length ? post.comments.map((c) => `
      <div class="entry comment">${authorAvatar(c, 28)}
        <div class="grow"><b>${esc(c.author)}</b> <span class="sub">${postDate(c.createdAt)}</span><div class="pre">${linked(c.content)}</div></div>
        <button class="icon danger" data-action="deleteComment" data-post="${post.uuid}" data-id="${c.uuid}" aria-label="댓글 삭제" title="댓글 삭제">✕</button>
      </div>`).join('') : '<div class="entry sub">첫 댓글을 남겨 보세요.</div>'}</div>
    <form data-submit="saveComment" data-id="${post.uuid}">
      <label class="labeled"><span>댓글 쓰는 사람</span><select name="member">${memberOptions(data, member.uuid)}</select></label>
      <textarea name="content" rows="2" placeholder="댓글 쓰기"></textarea>
      <p class="form-error" hidden></p>
      <div class="form-line"><span class="spacer"></span><button type="submit" class="primary">댓글 올리기</button></div>
      <div class="form-line post-manage">
        <button type="button" class="danger" data-action="deletePost" data-id="${post.uuid}">글 삭제</button>
        <button type="button" class="ghost" data-action="editPost" data-id="${post.uuid}">고치기</button>
        <button type="button" class="ghost" data-action="pinPost" data-id="${post.uuid}">${post.isPinned ? '고정 풀기' : '맨 위에 고정'}</button>
      </div>
    </form>`;
}

/** 글 묶음 가져오기 창 (summary가 있으면 올리기 전 마지막 확인) */
export function packForm({ summary, sample }) {
  if (!summary) {
    return `<form data-submit="importPack">
      <h2>글 묶음 가져오기</h2>
      <p class="sub">미리 만들어 둔 글 묶음 파일(.json)의 글·사진·댓글을 한 번에 올려요. 고른 다음 개수를 먼저 보여 드려요.</p>
      <input type="file" name="pack" accept=".json,application/json" aria-label="묶음 파일 고르기">
      <p class="form-error" hidden></p>
      <div class="form-foot"><span class="spacer"></span><button type="submit" class="primary">확인하기</button></div>
    </form>`;
  }
  const total = summary.posts + summary.comments + summary.files;
  return `<form data-submit="importPack">
    <h2>글 묶음 가져오기</h2>
    <div class="card">
      <div>글 <b>${summary.posts}개</b> · 사진·파일 <b>${summary.files}개</b> (${sizeText(summary.bytes)}) · 댓글 <b>${summary.comments}개</b></div>
      ${summary.skipped ? `<div class="sub">이미 있는 ${summary.skipped}개는 건너뛰어요.</div>` : ''}
    </div>
    <p class="sub">${sample ? '샘플이라 이 화면에서만 보이고 iCloud에는 저장하지 않아요.' : '가족 iCloud에 저장되고 가족 모두의 아이폰에 보여요. 끝날 때까지 이 창을 닫지 마세요.'}</p>
    <p class="form-error" hidden></p>
    <div class="form-foot"><span class="spacer"></span><button type="submit" class="primary" ${total ? '' : 'disabled'}>${total ? '모두 올리기' : '올릴 것이 없어요'}</button></div>
  </form>`;
}

/** 올리기·고치기 창 */
export function postForm({ data, member }, { post, category }) {
  const selected = post?.category ?? category ?? 'news';
  const authorID = post ? post.member?.uuid : member.uuid;
  return `
    <form data-submit="savePost" data-id="${post?.uuid ?? ''}">
      <h2>${post ? '자료 고치기' : '자료 올리기'}</h2>
      <div class="card">
        <label class="labeled"><span>종류</span><select name="category">${MATERIAL_CATEGORIES.map((c) =>
          `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${c.label}</option>`).join('')}</select></label>
        <label class="labeled"><span>올린 사람</span><select name="member">${authorID ? '' : `<option value="">${esc(post.author)}</option>`}${memberOptions(data, authorID)}</select></label>
      </div>
      <input class="wide" name="title" value="${esc(post?.title ?? '')}" placeholder="제목 (필수)">
      <textarea name="content" rows="6" placeholder="내용. 인터넷 주소를 붙여 넣으면 눌러서 열 수 있어요.">${esc(post?.content ?? '')}</textarea>
      <div class="sub">글 중간에 사진을 넣으려면 한 줄에 [사진:파일이름]을 써 주세요. 예: [사진:사진 1.jpg]. 굵게는 &lt;b&gt;글자&lt;/b&gt;로 쓸 수 있어요.</div>
      <div class="card">
        <b>첨부 파일</b>
        <div class="sub">PDF·사진·문서 등, 파일 하나에 20MB까지 ${MAX_FILE_COUNT}개. 여러 개를 한 번에 고를 수 있어요.</div>
        ${(post?.files ?? []).map((f) => `<label class="toggle file-remove"><input type="checkbox" name="removeFile" value="${f.uuid}"><span class="file-name">${esc(f.name)}</span><span class="nowrap sub">빼기</span></label>`).join('')}
        <input type="file" name="files" multiple aria-label="첨부 파일 고르기">
      </div>
      <label class="toggle"><input type="checkbox" name="isPinned" ${post?.isPinned ? 'checked' : ''}> 맨 위에 고정</label>
      <p class="form-error" hidden></p>
      <div class="form-foot"><span class="spacer"></span><button type="submit" class="primary">${post ? '저장' : '올리기'}</button></div>
    </form>`;
}
