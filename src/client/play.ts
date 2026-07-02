import { DIMENSIONS, DIMENSION_LABEL } from '../shared/types.js';
import type { ArchiveData, AttributeSet, Dimension, GroupLabel, ShowPosition } from '../shared/types.js';
import { ROLES } from '../shared/roles.js';
import { renderArchive } from './archive.js';

declare const io: (opts?: Record<string, unknown>) => any;

const socket = io();
const SHOW_NAME: Record<number, string> = { 1: '节目一', 2: '节目二', 3: '节目三', 4: '节目四' };

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el;
}

function showScreen(id: string): void {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(id).classList.add('active');
}

function showPanel(id: string): void {
  document.querySelectorAll('#screen-game .panel').forEach((p) => p.classList.add('hidden'));
  $(id).classList.remove('hidden');
}

// ── session persistence for reconnect ──
let myName = '';
let myRoomId = '';

function saveSession(): void {
  localStorage.setItem('circusSession', JSON.stringify({ name: myName, roomId: myRoomId }));
}
function loadSession(): { name: string; roomId: string } | null {
  const raw = localStorage.getItem('circusSession');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// ── lobby ──
$('btn-create').addEventListener('click', () => {
  const name = ($('inp-name') as HTMLInputElement).value.trim();
  if (!name) { $('lobby-error').textContent = '请输入名字'; return; }
  myName = name;
  socket.emit('create-room', { name }, (res: { ok?: true; error?: string; roomId?: string }) => {
    if (res.error) { $('lobby-error').textContent = res.error; return; }
    myRoomId = res.roomId!;
    saveSession();
    showScreen('screen-waiting');
  });
});

$('btn-join').addEventListener('click', () => {
  const name = ($('inp-name') as HTMLInputElement).value.trim();
  const roomId = ($('inp-room') as HTMLInputElement).value.trim().toUpperCase();
  if (!name) { $('lobby-error').textContent = '请输入名字'; return; }
  if (!roomId) { $('lobby-error').textContent = '请输入房间码'; return; }
  myName = name;
  socket.emit('join-room', { name, roomId }, (res: { ok?: true; error?: string; roomId?: string }) => {
    if (res.error) { $('lobby-error').textContent = res.error; return; }
    myRoomId = res.roomId!;
    saveSession();
    showScreen('screen-waiting');
  });
});

$('btn-start').addEventListener('click', () => {
  socket.emit('start-game', {}, (res: { error?: string }) => {
    if (res.error) alert(res.error);
  });
});

$('btn-end-free').addEventListener('click', () => {
  socket.emit('end-free', {}, (res: { error?: string }) => { if (res.error) alert(res.error); });
});

$('btn-next-round').addEventListener('click', () => {
  socket.emit('next-round', {}, (res: { error?: string }) => { if (res.error) alert(res.error); });
});

// ── state rendering ──
interface ViewPlayer {
  id: string; name: string; role: string | null; connected: boolean;
  score: number; attributes: AttributeSet | null;
}
interface ViewState {
  roomId: string; hostId: string; started: boolean; phase: string; roundIndex: number; viewerId: string;
  players: ViewPlayer[];
  dimensionAssignment: Record<ShowPosition, Dimension> | null;
  registrations: Array<{ playerId: string; show: ShowPosition; group: GroupLabel }>;
  registrationTurn: string | null;
  registrationPickNumber: 1 | 2;
  stamina: Record<string, AttributeSet | null>;
  staminaSubmitted: string[];
  settlements: any[] | null;
  assists: Record<string, { invitedPlayerId: string; accepted: boolean }>;
  assistPending: ShowPosition[];
  roundResults: any[];
  fileNumber: string;
}

let staminaDraft: AttributeSet = { shock: 0, skill: 0, joy: 0, mystery: 0 };
let lastPhase = '';
let archiveShown = false;

function playerName(state: ViewState, id: string): string {
  return state.players.find((p) => p.id === id)?.name ?? id;
}

function renderWaiting(state: ViewState): void {
  $('room-code').textContent = state.roomId;
  const list = $('player-list');
  list.innerHTML = state.players.map((p) => `
    <div class="player-item${p.connected ? '' : ' disconnected'}">
      <span>${p.name}</span>
      ${p.id === state.hostId ? '<span class="host-badge">房主</span>' : ''}
    </div>`).join('');
  const startBtn = $('btn-start');
  const isHost = state.hostId === state.viewerId;
  startBtn.classList.toggle('hidden', !isHost);
  (startBtn as HTMLButtonElement).disabled = state.players.length !== 8;
  $('wait-hint').textContent = state.players.length < 8
    ? `等待玩家加入（${state.players.length}/8）`
    : isHost ? '人数已满，可以开始' : '等待房主开始游戏';
}

function renderHeader(state: ViewState): void {
  $('hdr-round').textContent = state.roundIndex ? `第 ${state.roundIndex} 轮` : '';
  const phaseLabel: Record<string, string> = {
    registration: '报名阶段', free: '自由阶段', action: '行动阶段', assist: '助演阶段',
    roundEnd: '本轮结算', ended: '演出结束',
  };
  $('hdr-phase').textContent = phaseLabel[state.phase] ?? '';
  const me = state.players.find((p) => p.id === state.viewerId);
  $('hdr-role').textContent = me?.role ? ROLES[me.role as keyof typeof ROLES]?.label ?? '' : '';
}

function renderRegistration(state: ViewState): void {
  const turnName = state.registrationTurn ? playerName(state, state.registrationTurn) : '';
  const isMe = state.registrationTurn === state.viewerId;
  $('reg-turn').innerHTML = state.registrationTurn
    ? `第 ${state.registrationPickNumber} 次选位 · 轮到 <b style="color:var(--gold)">${isMe ? '你' : turnName}</b>`
    : '';

  const grid = $('reg-grid');
  grid.innerHTML = ([1, 2, 3, 4] as ShowPosition[]).map((show) => {
    const dim = state.dimensionAssignment?.[show];
    const groups = (['A', 'B'] as GroupLabel[]).map((group) => {
      const members = state.registrations.filter((r) => r.show === show && r.group === group);
      const full = members.length >= 2;
      const rows = members.map((m) => `<div class="member-row"><span>${playerName(state, m.playerId)}</span></div>`).join('');
      const canPick = isMe && !full && !(state.registrationPickNumber === 2 &&
        state.registrations.some((r) => r.playerId === state.viewerId && r.show === show));
      return `<div class="group-panel">
        <div class="group-tag"><span>${group} 组</span></div>
        ${rows}
        ${canPick ? `<button class="slot-btn" data-show="${show}" data-group="${group}">选择此位置</button>` : ''}
      </div>`;
    }).join('');
    return `<div class="show-card">
      <div class="show-hdr"><span class="show-name">${SHOW_NAME[show]}</span><span class="show-dim">${dim ? DIMENSION_LABEL[dim] : ''}</span></div>
      <div class="group-pair">${groups}</div>
    </div>`;
  }).join('');

  grid.querySelectorAll<HTMLButtonElement>('.slot-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const show = Number(btn.dataset.show) as ShowPosition;
      const group = btn.dataset.group as GroupLabel;
      socket.emit('registration-pick', { show, group }, (res: { error?: string }) => { if (res.error) alert(res.error); });
    });
  });
}

function renderFree(state: ViewState): void {
  $('btn-end-free').classList.toggle('hidden', state.hostId !== state.viewerId);
}

function renderAction(state: ViewState): void {
  const submitted = state.staminaSubmitted.includes(state.viewerId);
  const controls = $('action-controls');
  const waitEl = $('action-wait');
  if (submitted) {
    controls.innerHTML = '';
    waitEl.classList.remove('hidden');
    const n = state.staminaSubmitted.length;
    waitEl.innerHTML = `<div class="waiting-label">已提交，等待其他玩家…</div><div class="waiting-progress">${n} / ${state.players.length}</div>`;
    return;
  }
  waitEl.classList.add('hidden');
  const remaining = 5 - DIMENSIONS.reduce((s, d) => s + staminaDraft[d], 0);
  controls.innerHTML = `
    ${DIMENSIONS.map((d) => `
      <div class="dim-row">
        <span class="dim-name">${DIMENSION_LABEL[d]}</span>
        <div class="dim-stepper">
          <button data-dim="${d}" data-delta="-1" ${staminaDraft[d] <= 0 ? 'disabled' : ''}>−</button>
          <span class="dim-value">${staminaDraft[d]}</span>
          <button data-dim="${d}" data-delta="1" ${remaining <= 0 ? 'disabled' : ''}>+</button>
        </div>
      </div>`).join('')}
    <div class="stamina-remaining">剩余 <b>${remaining}</b> 点</div>
    <button id="btn-submit-stamina" class="btn" ${remaining !== 0 ? 'disabled' : ''}>提交分配</button>
  `;
  controls.querySelectorAll<HTMLButtonElement>('.dim-stepper button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = btn.dataset.dim as Dimension;
      const delta = Number(btn.dataset.delta);
      staminaDraft[d] = Math.max(0, staminaDraft[d] + delta);
      renderAction(state);
    });
  });
  const submitBtn = document.getElementById('btn-submit-stamina');
  submitBtn?.addEventListener('click', () => {
    socket.emit('submit-stamina', { vector: staminaDraft }, (res: { error?: string }) => {
      if (res.error) { alert(res.error); return; }
      staminaDraft = { shock: 0, skill: 0, joy: 0, mystery: 0 };
    });
  });
}

function renderAssist(state: ViewState): void {
  const controls = $('assist-controls');
  const parts: string[] = [];
  for (const show of state.assistPending) {
    const settlement = state.settlements?.find((s) => s.show === show);
    if (!settlement) continue;
    const winnerGroup: string[] = settlement.winner === 'A' ? settlement.groupA : settlement.groupB;
    const loserGroup: string[] = settlement.winner === 'A' ? settlement.groupB : settlement.groupA;
    const existing = state.assists[show];

    if (existing && !existing.accepted && existing.invitedPlayerId === state.viewerId) {
      parts.push(`<div class="show-card">
        <div class="show-hdr"><span class="show-name">${SHOW_NAME[show]}</span></div>
        <p style="font-size:.88rem; margin-bottom:.6rem;">你被邀请担任本节目助演，是否接受？</p>
        <div class="assist-choice">
          <button class="btn" data-show="${show}" data-accept="1">接受</button>
          <button class="btn secondary" data-show="${show}" data-accept="0">拒绝</button>
        </div>
      </div>`);
    } else if (!existing && winnerGroup?.[0] === state.viewerId) {
      const choices = loserGroup.map((pid) =>
        `<button class="btn secondary" data-show="${show}" data-invite="${pid}">邀请 ${playerName(state, pid)}</button>`).join('');
      parts.push(`<div class="show-card">
        <div class="show-hdr"><span class="show-name">${SHOW_NAME[show]}</span></div>
        <p style="font-size:.88rem; margin-bottom:.6rem;">你的组上台了，是否邀请落败方助演？</p>
        <div class="assist-choice">${choices}<button class="btn secondary" data-show="${show}" data-invite="">不邀请</button></div>
      </div>`);
    } else {
      parts.push(`<div class="waiting-state">${SHOW_NAME[show]} · 等待助演决定…</div>`);
    }
  }
  controls.innerHTML = parts.join('') || '<div class="waiting-state">等待其他节目的助演决定…</div>';

  controls.querySelectorAll<HTMLButtonElement>('[data-invite]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const show = Number(btn.dataset.show) as ShowPosition;
      const invitedPlayerId = btn.dataset.invite || null;
      socket.emit('assist-invite', { show, invitedPlayerId }, (res: { error?: string }) => { if (res.error) alert(res.error); });
    });
  });
  controls.querySelectorAll<HTMLButtonElement>('[data-accept]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const show = Number(btn.dataset.show) as ShowPosition;
      const accepted = btn.dataset.accept === '1';
      socket.emit('assist-response', { show, accepted }, (res: { error?: string }) => { if (res.error) alert(res.error); });
    });
  });
}

function renderRoundEnd(state: ViewState): void {
  const latest = state.roundResults[state.roundResults.length - 1];
  const summary = $('roundend-summary');
  if (latest) {
    const myDelta = latest.scoreDeltas[state.viewerId] ?? 0;
    summary.innerHTML = `<div class="roundend-show"><div class="re-hdr"><span>你本轮得分</span><span class="re-you">${myDelta > 0 ? '+' : ''}${myDelta}</span></div></div>`;
  }
  const board = $('leaderboard');
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  board.innerHTML = `<h4>当前排名</h4>${sorted.map((p) => `
    <div class="lb-row">
      <span>${p.name}${p.id === state.viewerId ? '（你）' : ''}</span>
      <span>${p.score} 分${p.attributes ? ` <span class="lb-attrs">震${p.attributes.shock}/技${p.attributes.skill}/欢${p.attributes.joy}/神${p.attributes.mystery}</span>` : ''}</span>
    </div>`).join('')}`;
  const nextBtn = $('btn-next-round');
  nextBtn.classList.toggle('hidden', state.hostId !== state.viewerId);
  nextBtn.textContent = state.roundIndex >= 4 ? '查看终幕档案' : '下一轮';
}

// Once the finale archive is on screen we stay there — ignore any further state
// pushes (e.g. a reconnect broadcast) that would otherwise swap back to the game.
function showArchive(data: ArchiveData): void {
  if (archiveShown) return;
  archiveShown = true;
  showScreen('screen-archive');
  window.scrollTo(0, 0);
  renderArchive(data);
}

function render(state: ViewState): void {
  if (archiveShown) return;
  if (state.phase !== 'lobby' && lastPhase !== state.phase) staminaDraft = { shock: 0, skill: 0, joy: 0, mystery: 0 };
  lastPhase = state.phase;

  if (!state.started) { renderWaiting(state); showScreen('screen-waiting'); return; }
  showScreen('screen-game');
  renderHeader(state);

  if (state.phase === 'registration') { showPanel('panel-registration'); renderRegistration(state); }
  else if (state.phase === 'free') { showPanel('panel-free'); renderFree(state); }
  else if (state.phase === 'action') { showPanel('panel-action'); renderAction(state); }
  else if (state.phase === 'assist') { showPanel('panel-assist'); renderAssist(state); }
  else if (state.phase === 'roundEnd') { showPanel('panel-roundend'); renderRoundEnd(state); }
  else if (state.phase === 'ended') { showPanel('panel-ended'); }
}

socket.on('state', (state: ViewState) => render(state));

socket.on('archive-data', (data: ArchiveData) => {
  showArchive(data);
});

// ── reconnect on load / socket reconnect ──
const banner = $('conn-banner');
socket.on('connect', () => {
  banner.classList.add('hidden');
  const session = loadSession();
  if (session) {
    myName = session.name;
    myRoomId = session.roomId;
    socket.emit('reconnect-room', { name: session.name, roomId: session.roomId }, (res: { ok?: true; error?: string }) => {
      if (res.ok) showScreen('screen-waiting');
    });
  }
});
socket.on('disconnect', () => { banner.classList.remove('hidden'); });
