// 여러 화면에서 쓰는 작은 조각 (멤버 동그라미, 표지, 상태, 별점, 도전 카드, 기록 한 줄)
import { esc, shortDate, monthDay, durationText } from '../util.js';
import { statusInfo, isActiveStatus, progress, seriesText, lastActivityDate, totalMinutes, totalPages, lastEndPage } from '../model.js';
import { goalTitle, GOAL_STATE_LABEL, metricText } from '../stats.js';

export function avatar(member, size = 36) {
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.45)}px;background:${member.color}`;
  if (member.photoURL) {
    return `<span class="avatar" style="${style}"><img src="${esc(member.photoURL)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  }
  return `<span class="avatar" style="${style}">${esc([...member.name][0] ?? '?')}</span>`;
}

export function cover(book, width = 40) {
  const height = Math.round(width * 1.4);
  const style = `width:${width}px;height:${height}px`;
  if (book?.coverURL) {
    return `<span class="cover" style="${style}"><img src="${esc(book.coverURL)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  }
  return `<span class="cover empty" style="${style}">📖</span>`;
}

export function statusBadge(status) {
  const info = statusInfo(status);
  return `<span class="badge" style="color:${info.color};background:${info.color}22">${info.label}</span>`;
}

export function stars(rating) {
  if (!rating) return '';
  return `<span class="stars" title="${rating}점">${'★'.repeat(rating)}<span class="dim">${'★'.repeat(5 - rating)}</span></span>`;
}

export function progressBar(rate, color = 'var(--accent)') {
  const pct = Math.round(Math.max(0, Math.min(1, rate)) * 100);
  return `<div class="progress"><div style="width:${pct}%;background:${color}"></div></div>`;
}

export function progressText(record) {
  const book = record.book;
  if (record.kind === 'reading') {
    if (book?.pageCount > 0) return `${lastEndPage(record)} / ${book.pageCount}쪽`;
    return `${totalPages(record)}쪽 읽음`;
  }
  if (record.kind === 'focusedListening' && book?.audioMinutes > 0) {
    return `${totalMinutes(record)} / ${book.audioMinutes}분`;
  }
  return `총 ${durationText(totalMinutes(record))}`;
}

/** 기록 목록 한 줄 (누르면 상세) */
export function recordRow(record, extra = '') {
  const book = record.book;
  const series = seriesText(book);
  const date = record.status === 'finished' && record.finishedDate
    ? `완료 ${shortDate(record.finishedDate)}`
    : `최근 ${shortDate(lastActivityDate(record))}`;
  const rate = progress(record);
  return `
    <button class="row record-row" data-action="openRecord" data-id="${record.uuid}">
      ${cover(book, 40)}
      <div class="row-body">
        <div class="row-title">${book?.level ? `<small class="level">${esc(book.level.name)}</small>` : ''}${esc(book?.title ?? '(삭제된 책)')}</div>
        ${series ? `<div class="sub">${esc(series)}</div>` : ''}
        <div class="meta">
          ${record.kind !== 'backgroundListening' ? statusBadge(record.status) : ''}
          ${record.round > 1 ? `<span class="sub">${record.round}회차</span>` : ''}
          <span class="sub">${date}</span>
          <span class="spacer"></span>
          ${stars(record.rating)}
        </div>
        ${record.kind !== 'reading' ? `<div class="sub">${esc(progressText(record))}</div>` : ''}
        ${isActiveStatus(record.status) && rate !== null ? progressBar(rate, statusInfo(record.status).color) : ''}
      </div>
      ${extra ? `<div class="row-extra">${extra}</div>` : ''}
    </button>`;
}

const GOAL_TINT = { achieved: '#34c759', succeeded: '#34c759', failed: '#8e8e93', upcoming: '#8e8e93', active: 'var(--accent)' };

export function goalCard(goal, p, compact = false) {
  const tint = GOAL_TINT[p.state];
  let hint;
  switch (p.state) {
    case 'upcoming': hint = `${p.daysLeft}일 동안`; break;
    case 'active':
      hint = p.dailyNeeded > 0
        ? `남은 ${p.daysLeft}일 · 하루 ${metricText(goal.metric, p.dailyNeeded)}`
        : `남은 ${metricText(goal.metric, p.target - p.current)}`;
      break;
    case 'achieved': hint = `남은 ${p.daysLeft}일`; break;
    case 'succeeded': hint = '잘했어요!'; break;
    default: hint = '다음엔 할 수 있어요';
  }
  const period = `${goal.member ? `${esc(goal.member.name)} · ` : ''}${monthDay(goal.startDate)} ~ ${monthDay(goal.endDate)}`;
  return `
    <div class="card goal ${compact ? 'compact' : ''}">
      <div class="goal-head">
        <div class="goal-title">${esc(goalTitle(goal))}</div>
        <span class="badge" style="color:${tint};background:color-mix(in srgb, ${tint} 15%, transparent)">${GOAL_STATE_LABEL[p.state]}</span>
      </div>
      ${compact ? '' : `<div class="sub">${period}</div>`}
      ${progressBar(p.rate, tint)}
      <div class="goal-foot">
        <b>${metricText(goal.metric, p.current)} / ${metricText(goal.metric, p.target)}</b>
        <span class="sub">${p.percentText}</span>
        <span class="spacer"></span>
        <span class="sub">${hint}</span>
      </div>
    </div>`;
}

export function emptyBox(text) {
  return `<div class="card empty-box">${esc(text)}</div>`;
}

export function segmented(name, options, selected) {
  return `<div class="segmented">${options.map(([value, label]) => `
    <button data-action="set" data-key="${name}" data-value="${esc(value)}" class="${String(value) === String(selected) ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`;
}
