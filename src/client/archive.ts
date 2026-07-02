import type { ArchiveData, RoundResult, ShowSettlement } from '../shared/types.js';
import { DIMENSION_LABEL } from '../shared/types.js';
import { computeGame } from '../shared/scoring.js';
import { ROLES } from '../shared/roles.js';

const ROMAN_ROUND = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'];
const ROMAN_RANK = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'];
const SHOW_NAME: Record<number, string> = { 1: '节目一', 2: '节目二', 3: '节目三', 4: '节目四' };
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fmtSigned(n: number): string {
  const r = Math.round(n * 10) / 10;
  return r > 0 ? `+${r}` : `${r}`;
}
function deltaClass(n: number): string {
  return n > 0 ? 'pos' : n < 0 ? 'neg' : 'zero';
}
function byId<T extends { id: string }>(items: T[]): Record<string, T> {
  const map: Record<string, T> = {};
  items.forEach((it) => { map[it.id] = it; });
  return map;
}
function initial(name: string): string {
  return name.trim().slice(0, 1) || '?';
}

function renderHero(data: ArchiveData): void {
  const el = document.getElementById('hero-file');
  if (el) el.textContent = `FILE — ${data.fileNumber} · ARCHIVED`;
}

function countUp(el: HTMLElement, target: number): void {
  if (reduceMotion) { el.textContent = String(target); return; }
  const duration = 1800;
  const start = performance.now();
  function tick(now: number) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function renderTeaser(finalScores: Record<string, number>): void {
  const best = Math.max(...Object.values(finalScores));
  const el = document.getElementById('teaser-score');
  if (!el) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) { countUp(el, best); io.unobserve(entry.target); }
    });
  }, { threshold: 0.6 });
  io.observe(el);
}

function renderTimeline(): void {
  const el = document.getElementById('timeline-bar');
  if (!el) return;
  el.innerHTML = ROMAN_ROUND.map((r, i) => `
    <div class="tl-step reveal" style="--i:${i + 1}">
      <span class="tl-dot"></span>
      <span class="tl-rnum">${r}</span>
    </div>`).join('');
}

function groupPanelHtml(
  settlement: ShowSettlement,
  label: 'A' | 'B',
  players: Record<string, { name: string; role: string }>,
): string {
  const pair = label === 'A' ? settlement.groupA : settlement.groupB;
  const valid = label === 'A' ? settlement.groupAValid : settlement.groupBValid;
  const isWinner = settlement.outcome === 'staged' && settlement.winner === label;
  const isAssister = (pid: string) =>
    settlement.assist?.accepted && settlement.assist.invitedPlayerId === pid;
  const regScores = label === 'A' ? settlement.groupARegScores : settlement.groupBRegScores;

  const rows = (pair ?? []).map((pid, i) => {
    const p = players[pid];
    const assisted = isAssister(pid);
    let delta = 0;
    if (assisted && settlement.assistedTotal !== null) {
      delta = Math.round((settlement.assistedTotal / 2) * 10) / 10;
    } else if (isWinner && settlement.succeeded) {
      delta = regScores[pid] ?? 0;
    }
    return `<div class="member-row">
      <span class="member-name"><span class="avatar" style="--ai:${i}">${initial(p?.name ?? '?')}</span>${p?.name ?? pid}${assisted ? '<span class="assist-flag">助演</span>' : ''}</span>
      <span class="delta ${deltaClass(delta)}">${fmtSigned(delta)}</span>
    </div>`;
  }).join('');

  const badge = !valid
    ? '<span class="invalid-badge">报名失败</span>'
    : isWinner ? '<span class="stage-badge">上台</span>' : '';

  return `<div class="group-panel${isWinner ? ' winner' : ''}">
    <div class="group-tag"><span>${label} 组</span>${badge}</div>
    ${rows}
  </div>`;
}

function showCardHtml(
  s: ShowSettlement,
  players: Record<string, { name: string; role: string }>,
): string {
  let outcomeBadge: string;
  let bodyHtml: string;

  if (s.outcome === 'bye') {
    outcomeBadge = '<span class="show-outcome fail">轮空</span>';
    bodyHtml = `<div class="bye-note">两组均报名失败，本节目轮空</div>
      <div class="group-pair">${groupPanelHtml(s, 'A', players)}${groupPanelHtml(s, 'B', players)}</div>`;
  } else if (s.outcome === 'skip') {
    outcomeBadge = '<span class="show-outcome fail">跳过</span>';
    bodyHtml = `<div class="bye-note">组合总分与属性值双双打平，本节目跳过</div>
      <div class="group-pair">${groupPanelHtml(s, 'A', players)}${groupPanelHtml(s, 'B', players)}</div>`;
  } else {
    outcomeBadge = s.succeeded
      ? `<span class="show-outcome success">成功${s.autoSucceededByCascade ? '（连锁）' : ''}</span>`
      : '<span class="show-outcome fail">表演失败</span>';
    bodyHtml = `<div class="group-pair">${groupPanelHtml(s, 'A', players)}${groupPanelHtml(s, 'B', players)}</div>`;
  }

  return `<div class="show-card">
    <div class="show-hdr">
      <span class="show-name">${SHOW_NAME[s.show]}</span>
      <span class="show-dim">${DIMENSION_LABEL[s.dimension]}</span>
      ${outcomeBadge}
    </div>
    ${bodyHtml}
  </div>`;
}

function renderReplay(data: ArchiveData, roundResults: RoundResult[]): void {
  const players = byId(data.players.map((p) => ({ id: p.id, name: p.name, role: ROLES[p.role].label })));
  const html = roundResults.map((r, ri) => `
    <div class="round-card">
      <div class="round-hdr reveal" style="--i:0">第 ${ROMAN_ROUND[ri]} 局</div>
      ${r.shows.map((s) => showCardHtml(s, players)).join('')}
    </div>`).join('');
  const el = document.getElementById('round-replay');
  if (el) el.innerHTML = html;
}

function renderRanking(
  data: ArchiveData,
  finalScores: Record<string, number>,
  finalAttributes: Record<string, { shock: number; skill: number; joy: number; mystery: number }>,
): void {
  const sorted = [...data.players].sort((a, b) => finalScores[b.id] - finalScores[a.id]);
  let rank = 0;
  let lastScore: number | null = null;
  const rows = sorted.map((p, i) => {
    const score = finalScores[p.id];
    if (score !== lastScore) { rank = i + 1; lastScore = score; }
    const isYou = p.id === data.viewerId;
    const attrs = finalAttributes[p.id];
    return `<div class="final-row reveal${isYou ? ' you' : ''}" style="--i:${i}">
      <span class="final-rank">${ROMAN_RANK[rank - 1] ?? rank}</span>
      <span class="final-name-wrap">
        <span class="avatar in-view">${initial(p.name)}</span>
        <span>
          <span class="final-name">${p.name}${isYou ? '（你）' : ''}</span><br>
          <span class="final-role">${ROLES[p.role].label}</span>
        </span>
      </span>
      <span class="final-score">${fmtSigned(score)} 分</span>
      <span class="final-attrs">
        <span>震撼 <b>${attrs.shock}</b></span>
        <span>技艺 <b>${attrs.skill}</b></span>
        <span>欢笑 <b>${attrs.joy}</b></span>
        <span>神秘 <b>${attrs.mystery}</b></span>
      </span>
    </div>`;
  }).join('');
  const el = document.getElementById('final-ranking');
  if (el) el.innerHTML = rows;
}

function setupRevealObserver(): void {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });
  document.querySelectorAll('.reveal').forEach((t) => io.observe(t));
  // avatars and round-hdr underlines get their own observer since they're added dynamically per row
  const io2 = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        io2.unobserve(entry.target);
      }
    });
  }, { threshold: 0.3 });
  document.querySelectorAll('.avatar:not(.in-view), .round-hdr').forEach((t) => io2.observe(t));
}

function dismissLoadingGate(): void {
  const gate = document.getElementById('loading-gate');
  if (!gate) return;
  const holdMs = reduceMotion ? 0 : 1000;
  setTimeout(() => {
    gate.classList.add('done');
    gate.addEventListener('transitionend', () => gate.remove(), { once: true });
    if (reduceMotion) gate.remove();
  }, holdMs);
}

/**
 * Renders the full finale archive into the DOM (hero, score teaser, timeline,
 * per-show replay, final ranking). The markup targets fixed IDs that live in the
 * `#screen-archive` block of play.html, so this runs inline when a live game ends —
 * there is no standalone archive page/URL anymore.
 */
export function renderArchive(data: ArchiveData): void {
  const { roundResults, finalScores, finalAttributes } = computeGame(data);
  renderHero(data);
  renderTeaser(finalScores);
  renderTimeline();
  renderReplay(data, roundResults);
  renderRanking(data, finalScores, finalAttributes);
  setupRevealObserver();
  dismissLoadingGate();
}
