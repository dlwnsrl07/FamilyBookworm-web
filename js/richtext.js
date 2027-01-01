// 입시자료 글 내용의 꾸미기 표시 (앱 Services/MaterialText.swift와 같은 규칙)
// - [사진:파일이름] 또는 [사진:파일이름|600x400] 한 줄: 그 자리에 첨부한 사진
// - <b>굵게</b>, <c #0000ff>글자색</c>
// 그 밖의 글자는 모두 그대로 (HTML로 실행되지 않게 esc)
import { esc } from './util.js';

const PHOTO = /^\[사진:(.+?)(?:\|(\d+)x(\d+))?\]$/;
const TAGS = /(<\/?b>|<c #[0-9A-Fa-f]{6}>|<\/c>)/;

/** 글 속 인터넷 주소(http·https)만 누를 수 있게 */
export function linked(text) {
  return String(text ?? '').split(/(https?:\/\/[^\s<>"']+)/).map((part, i) => {
    if (i % 2 === 0) return esc(part);
    const url = part.replace(/[.,!?)\]]+$/, '');
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>${esc(part.slice(url.length))}`;
  }).join('');
}

function styled(text) {
  let bold = false;
  let color = null;
  return text.split(TAGS).map((part, i) => {
    if (i % 2 === 1) {
      if (part === '<b>') bold = true;
      else if (part === '</b>') bold = false;
      else if (part === '</c>') color = null;
      else color = part.slice(3, 10);
      return '';
    }
    if (!part) return '';
    if (!bold && !color) return linked(part);
    return `<span class="${bold ? 'rich-b' : ''}${color ? ' rich-c' : ''}"${color ? ` style="--c:${color}"` : ''}>${linked(part)}</span>`;
  }).join('');
}

const photoOf = (line) => (line.startsWith('[사진:') ? line.trim().match(PHOTO) : null);

/** 글 안에서 보여주는 사진 파일 이름 */
export function photoNames(content) {
  return new Set(String(content ?? '').split('\n').map(photoOf).filter(Boolean).map((m) => m[1]));
}

/** 글 → HTML (글자와 사진을 쓴 순서대로) */
export function richText(content, files) {
  const out = [];
  let lines = [];
  const flush = () => {
    if (lines.length) out.push(`<div class="post-content">${styled(lines.join('\n'))}\n</div>`);
    lines = [];
  };
  for (const line of String(content ?? '').split('\n')) {
    const match = photoOf(line);
    if (!match) { lines.push(line); continue; }
    flush();
    const [, name, w, h] = match;
    const file = files.find((f) => f.name === name);
    if (!file?.url) { out.push(`<div class="sub post-photo">🖼 볼 수 없는 사진이에요 (${esc(name)})</div>`); continue; }
    const size = Number(w) > 0 && Number(h) > 0 ? ` width="${w}" height="${h}"` : '';
    out.push(`<img class="post-photo" src="${esc(file.url)}" alt="${esc(name)}"${size} loading="lazy" referrerpolicy="no-referrer">`);
  }
  flush();
  return out.join('');
}

/** 꾸미기 표시와 사진 줄을 뺀 글자 (목록·검색) */
export function plainText(content) {
  const text = String(content ?? '');
  const body = text.includes('[사진:') ? text.split('\n').filter((line) => !photoOf(line)).join('\n') : text;
  return body.includes('<') ? body.replace(new RegExp(TAGS, 'g'), '') : body;
}

export const previewText = (content) => plainText(String(content ?? '').slice(0, 800)).split('\n').map((x) => x.trim()).filter(Boolean).join(' ');
