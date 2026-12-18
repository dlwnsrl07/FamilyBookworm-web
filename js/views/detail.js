// 기록 자세히 (창): 책 정보, 진행, 상태·평가, 날짜별 기록
import { esc, num, durationText, longDate } from '../util.js';
import { languageInfo, kindInfo, statusInfo, progress, seriesText, totalPages, totalMinutes, memberDisplayName, RATING_TEXT } from '../model.js';
import { cover, progressBar, stars, progressText } from './common.js';

export function recordDetail(record, { editable = false } = {}) {
  const book = record.book;
  const rate = progress(record);
  const classification = book ? [
    languageInfo(book.language).label,
    book.level?.name, book.genre?.name,
    book.pageCount > 0 ? `${book.pageCount}쪽` : null,
    book.audioMinutes > 0 ? `오디오 ${book.audioMinutes}분` : null,
  ].filter(Boolean).join(' · ') : '';
  const isReading = record.kind === 'reading';
  const sessions = [...record.sessions].reverse();

  return `
    ${book ? `<div class="book-head">
      ${cover(book, 72)}
      <div>
        <h2>${esc(book.title)}</h2>
        ${seriesText(book) ? `<div class="sub">${esc(seriesText(book))}</div>` : ''}
        ${book.author ? `<div class="small">${esc(book.author)}</div>` : ''}
        ${book.publisher ? `<div class="sub">${esc(book.publisher)}</div>` : ''}
        <div class="sub">${esc(classification)}</div>
      </div>
    </div>` : '<h2>(삭제된 책)</h2>'}

    <h3>진행</h3>
    <div class="list">
      ${rate !== null ? `<div class="entry">${progressBar(rate, statusInfo(record.status).color)}<div class="sub">${esc(progressText(record))} (${Math.floor(rate * 100)}%)</div></div>` : ''}
      <div class="labeled"><span>종류</span><span>${kindInfo(record.kind).label}</span></div>
      <div class="labeled"><span>멤버</span><span>${esc(record.member ? memberDisplayName(record.member) : '-')}</span></div>
      ${record.kind !== 'backgroundListening' ? `<div class="labeled"><span>회차</span><span>${record.round}회차</span></div>` : ''}
      ${isReading
        ? `<div class="labeled"><span>읽은 쪽수 합계</span><span>${num(totalPages(record))}쪽</span></div>`
        : `<div class="labeled"><span>들은 시간 합계</span><span>${durationText(totalMinutes(record))}</span></div>`}
      ${record.startDate ? `<div class="labeled"><span>시작일</span><span>${longDate(record.startDate)}</span></div>` : ''}
      ${record.finishedDate ? `<div class="labeled"><span>완료일</span><span>${longDate(record.finishedDate)}</span></div>` : ''}
    </div>

    ${editable && record.book ? `<button class="primary wide" data-action="addSession" data-id="${record.uuid}">+ 오늘 ${record.kind === 'reading' ? '읽은 쪽' : '들은 시간'} 기록하기</button>` : ''}
    <h3>${record.kind === 'backgroundListening' ? '평가' : '상태와 평가'}</h3>
    <div class="list">
      ${record.kind !== 'backgroundListening' ? `<div class="labeled"><span>상태</span><span>${statusInfo(record.status).label}</span></div>` : ''}
      <div class="labeled"><span>평가</span><span>${stars(record.rating)} ${RATING_TEXT[record.rating] ?? ''}</span></div>
      ${record.review ? `<div class="memo">${esc(record.review)}</div>` : ''}
    </div>

    <h3>날짜별 기록</h3>
    <div class="list">
      ${sessions.length ? sessions.map((x) => `
        <div class="labeled"><span>${longDate(x.date)}</span>
          <span class="right">${isReading
            ? `<b>${x.pages}쪽</b>${x.endPage > 0 ? `<div class="sub">${x.startPage} ~ ${x.endPage}쪽</div>` : ''}`
            : `<b>${durationText(x.minutes)}</b>`}</span>
          ${editable ? `<button class="icon danger" data-action="deleteSession" data-record="${record.uuid}" data-id="${x.uuid}" title="이 날 기록 지우기" aria-label="지우기">✕</button>` : ''}
        </div>`).join('') : '<div class="sub">날짜별 기록이 없어요.</div>'}
    </div>`;
}
