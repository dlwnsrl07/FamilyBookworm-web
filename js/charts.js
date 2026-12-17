// SVG 막대그래프 (외부 라이브러리 없이 직접 그림)
import { esc, minuteTicks, countTicks, minutesTickLabel, num } from './util.js';

/**
 * 세로 막대그래프. 그룹(기간)마다 막대 여러 개(나란히) 또는 쌓기.
 * @param {object} o
 * @param {string[]} o.labels     가로축 이름 (1월, 2월 ...)
 * @param {{name:string,color:string,values:number[]}[]} o.series
 * @param {boolean} o.minutes     세로축을 시간으로
 * @param {boolean} o.stacked     쌓아서 그리기
 * @param {string}  o.action      막대를 눌렀을 때 data-action (data-index = 그룹 번호)
 */
export function barChart({ labels, series, minutes = false, stacked = false, action = '', height = 220 }) {
  const groupCount = labels.length;
  let maxValue = 0;
  for (let i = 0; i < groupCount; i++) {
    if (stacked) {
      maxValue = Math.max(maxValue, series.reduce((t, s) => t + (s.values[i] ?? 0), 0));
    } else {
      for (const s of series) maxValue = Math.max(maxValue, s.values[i] ?? 0);
    }
  }
  const ticks = minutes ? minuteTicks(maxValue) : countTicks(maxValue);
  const top = ticks[ticks.length - 1] || 1;

  // 휴대폰에서는 좁게 그려 글자가 너무 작아지지 않게
  const width = window.innerWidth < 600 ? 380 : 640;
  const left = minutes ? 64 : 44;
  const right = 8;
  const topPad = 10;
  const bottom = 24;
  const plotW = width - left - right;
  const plotH = height - topPad - bottom;
  const groupW = plotW / Math.max(groupCount, 1);
  const y = (v) => topPad + plotH - (v / top) * plotH;

  let svg = `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img">`;
  for (const t of ticks) {
    const ty = y(t);
    svg += `<line class="grid" x1="${left}" x2="${width - right}" y1="${ty}" y2="${ty}"/>`;
    svg += `<text class="axis" x="${left - 6}" y="${ty + 4}" text-anchor="end">${esc(minutes ? minutesTickLabel(t) : num(t))}</text>`;
  }

  const barSeries = series.length ? series : [{ name: '', color: '#ccc', values: [] }];
  for (let i = 0; i < groupCount; i++) {
    const gx = left + i * groupW;
    const inner = groupW * 0.72;
    const startX = gx + (groupW - inner) / 2;
    let title = labels[i];
    if (stacked) {
      let base = 0;
      for (const s of barSeries) {
        const v = s.values[i] ?? 0;
        if (v <= 0) continue;
        const y1 = y(base + v);
        const y0 = y(base);
        svg += `<rect x="${startX}" y="${y1}" width="${inner}" height="${Math.max(0, y0 - y1)}" fill="${s.color}" rx="2"/>`;
        base += v;
      }
    } else {
      const w = inner / barSeries.length;
      barSeries.forEach((s, k) => {
        const v = s.values[i] ?? 0;
        const y1 = y(v);
        svg += `<rect x="${startX + k * w + 1}" y="${y1}" width="${Math.max(1, w - 2)}" height="${Math.max(0, topPad + plotH - y1)}" fill="${s.color}" rx="2"/>`;
      });
    }
    title += barSeries.filter((s) => s.name).map((s) => ` · ${s.name} ${minutes ? minutesTickLabel(s.values[i] ?? 0) : num(s.values[i] ?? 0)}`).join('');
    const labelEvery = groupCount > 16 ? 5 : 1;
    if (i % labelEvery === 0 || groupCount <= 16) {
      svg += `<text class="axis" x="${gx + groupW / 2}" y="${height - 6}" text-anchor="middle">${esc(labels[i])}</text>`;
    }
    if (action) {
      svg += `<rect class="hit" x="${gx}" y="${topPad}" width="${groupW}" height="${plotH}" data-action="${esc(action)}" data-index="${i}"><title>${esc(title)}</title></rect>`;
    } else {
      svg += `<rect class="hit nohand" x="${gx}" y="${topPad}" width="${groupW}" height="${plotH}"><title>${esc(title)}</title></rect>`;
    }
  }
  svg += '</svg>';
  return svg;
}

/** 범례 */
export function legend(series) {
  return `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}

/** 가로 막대 목록 (책단계별·영역별) */
export function hBars(items, text, color = 'var(--accent)') {
  const max = Math.max(1, ...items.map((i) => i.value));
  return `<div class="hbars">${items.map((item) => `
    <div class="hbar-row">
      <div class="hbar-name">${esc(item.name)}</div>
      <div class="hbar-track"><div class="hbar-fill" style="width:${(item.value / max) * 100}%;background:${item.color ?? color}"></div></div>
      <div class="hbar-value">${esc(text(item.value))}</div>
    </div>`).join('')}</div>`;
}

export const SERIES_COLORS = ['#007aff', '#34c759', '#ff9500', '#af52de', '#ff2d55', '#30b0c7', '#a2845e', '#5856d6', '#ffcc00', '#8e8e93'];
