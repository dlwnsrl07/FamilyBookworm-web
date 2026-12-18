// 도전: 진행 중 / 시작 전 / 지난 도전 (성공·미달성)
import { goalProgress } from '../stats.js';
import { goalCard, emptyBox } from './common.js';

export const initialState = { allMembers: false };

export function render({ data, member, state: s }) {
  const items = data.goals
    .filter((g) => s.allMembers || g.member?.uuid === member.uuid)
    .map((g) => ({ g, p: goalProgress(g, data) }));

  const current = items.filter(({ p }) => p.state === 'active' || p.state === 'achieved')
    .sort((a, b) => a.g.endDate - b.g.endDate);
  const upcoming = items.filter(({ p }) => p.state === 'upcoming')
    .sort((a, b) => a.g.startDate - b.g.startDate);
  const finished = items.filter(({ p }) => p.state === 'succeeded' || p.state === 'failed')
    .sort((a, b) => b.g.endDate - a.g.endDate);
  const success = finished.filter(({ p }) => p.state === 'succeeded').length;

  const section = (title, list, empty) => `
    <h3>${title}</h3>
    ${list.length ? list.map(({ g, p }) => `<div class="clickable" data-action="editGoal" data-id="${g.uuid}" title="눌러서 고치기">${goalCard(g, p)}</div>`).join('') : emptyBox(empty)}`;

  return `<div class="page narrow">
    <button class="primary wide add-button" data-action="newGoal">+ 새 도전 만들기</button>
    ${data.members.length > 1 ? `<div class="card"><label class="toggle"><input type="checkbox" data-change="toggle" data-key="allMembers" ${s.allMembers ? 'checked' : ''}> 가족 모두 보기</label></div>` : ''}
    ${items.length === 0
      ? emptyBox('도전이 없어요. 위의 버튼으로 만들어 보세요.')
      : `${section('진행 중', current, '진행 중인 도전이 없어요.')}
         ${upcoming.length ? section('시작 전', upcoming, '') : ''}
         ${section(`지난 도전 (성공 ${success} · 미달성 ${finished.length - success})`, finished, '아직 끝난 도전이 없어요.')}`}
  </div>`;
}
