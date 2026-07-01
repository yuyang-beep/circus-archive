// Pure settlement engine for 马戏团, implementing 《马戏团 游戏规则终稿》plus the
// user's 2026-07-01/02 amendments (5 stamina/round; group four-dimension validity
// gate with 报名失败/轮空; per-show — not aggregated — 报名分). No I/O, no randomness:
// every random/host decision (dimension permutation, role draw) is an *input*, not
// something this module decides. Safe to run both server-side (Node) and client-side
// (the archive page) since it has zero DOM/Node dependencies of its own.

import type {
  ArchiveData,
  AttributeSet,
  ComputedGame,
  Dimension,
  GroupLabel,
  Player,
  RoundInput,
  RoundResult,
  ShowPosition,
  ShowSettlement,
} from './types.js';
import { DIMENSIONS, SHOW_GROWTH, SHOW_GROWTH_ASSISTED, SHOW_POSITIONS } from './types.js';
import { ROLES } from './roles.js';

function zeroAttr(): AttributeSet {
  return { shock: 0, skill: 0, joy: 0, mystery: 0 };
}

function cloneAttr(a: AttributeSet): AttributeSet {
  return { ...a };
}

function sumVectors(a: AttributeSet, b: AttributeSet): AttributeSet {
  return {
    shock: a.shock + b.shock,
    skill: a.skill + b.skill,
    joy: a.joy + b.joy,
    mystery: a.mystery + b.mystery,
  };
}

function attrTotal(a: AttributeSet): number {
  return a.shock + a.skill + a.joy + a.mystery;
}

function isFullyNonZero(a: AttributeSet): boolean {
  return DIMENSIONS.every((d) => a[d] > 0);
}

function addPartial(base: AttributeSet, delta: Partial<AttributeSet> | undefined): AttributeSet {
  if (!delta) return cloneAttr(base);
  const out = cloneAttr(base);
  for (const d of DIMENSIONS) out[d] += delta[d] ?? 0;
  return out;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Deterministic fallback when a player entitled to +3 didn't specify a split: dump it all into their current lowest dimension (ties broken by dimension order). */
function defaultFreeSplit(current: AttributeSet): Partial<AttributeSet> {
  let lowest: Dimension = DIMENSIONS[0];
  for (const d of DIMENSIONS) if (current[d] < current[lowest]) lowest = d;
  return { [lowest]: 3 } as Partial<AttributeSet>;
}

function findGroup(
  input: RoundInput,
  show: ShowPosition,
  group: GroupLabel,
): [string, string] | null {
  const ids = input.registrations
    .filter((r) => r.show === show && r.group === group)
    .map((r) => r.playerId);
  if (ids.length !== 2) return null;
  return [ids[0], ids[1]];
}

function regScore(
  playerId: string,
  dim: Dimension,
  stamina: Record<string, AttributeSet>,
  attrs: Record<string, AttributeSet>,
): number {
  const s = stamina[playerId]?.[dim] ?? 0;
  const v = attrs[playerId]?.[dim] ?? 0;
  return s * v;
}

function groupStaminaSum(pair: [string, string] | null, stamina: Record<string, AttributeSet>): AttributeSet {
  if (!pair) return zeroAttr();
  const a = stamina[pair[0]] ?? zeroAttr();
  const b = stamina[pair[1]] ?? zeroAttr();
  return sumVectors(a, b);
}

/**
 * Exported separately from resolveRound so the live server can reveal each show's
 * stage winner (registration validity + A/B comparison) *before* assist invitations
 * are collected, then feed the completed `assists` back into resolveRound afterward.
 */
export function settleShow(
  show: ShowPosition,
  input: RoundInput,
  attrs: Record<string, AttributeSet>,
): ShowSettlement {
  const dim = input.dimensionAssignment[show];
  const groupA = findGroup(input, show, 'A');
  const groupB = findGroup(input, show, 'B');

  const groupARegScores: Record<string, number> = {};
  const groupBRegScores: Record<string, number> = {};
  if (groupA) for (const p of groupA) groupARegScores[p] = regScore(p, dim, input.stamina, attrs);
  if (groupB) for (const p of groupB) groupBRegScores[p] = regScore(p, dim, input.stamina, attrs);

  const groupAValid = !!groupA && isFullyNonZero(groupStaminaSum(groupA, input.stamina));
  const groupBValid = !!groupB && isFullyNonZero(groupStaminaSum(groupB, input.stamina));

  const totalA = groupA ? groupARegScores[groupA[0]] + groupARegScores[groupA[1]] : 0;
  const totalB = groupB ? groupBRegScores[groupB[0]] + groupBRegScores[groupB[1]] : 0;

  const settlement: ShowSettlement = {
    show,
    dimension: dim,
    groupA,
    groupB,
    groupARegScores,
    groupBRegScores,
    groupAValid,
    groupBValid,
    outcome: 'bye',
    winner: null,
    winnerRegScoreTotal: null,
    assist: null,
    assistedTotal: null,
    comparisonTotal: null,
    succeeded: null,
    autoSucceededByCascade: false,
    deltas: {},
  };

  if (!groupAValid && !groupBValid) {
    settlement.outcome = 'bye';
    return settlement;
  }
  if (!groupAValid) {
    settlement.outcome = 'staged';
    settlement.winner = 'B';
    settlement.winnerRegScoreTotal = totalB;
  } else if (!groupBValid) {
    settlement.outcome = 'staged';
    settlement.winner = 'A';
    settlement.winnerRegScoreTotal = totalA;
  } else {
    const lowerWins = show === 1 || show === 2;
    if (totalA === totalB) {
      const attrSumA = (groupA ? attrs[groupA[0]][dim] + attrs[groupA[1]][dim] : 0);
      const attrSumB = (groupB ? attrs[groupB[0]][dim] + attrs[groupB[1]][dim] : 0);
      if (attrSumA === attrSumB) {
        settlement.outcome = 'skip';
        return settlement;
      }
      settlement.winner = attrSumA > attrSumB ? 'A' : 'B';
    } else if (lowerWins) {
      settlement.winner = totalA < totalB ? 'A' : 'B';
    } else {
      settlement.winner = totalA > totalB ? 'A' : 'B';
    }
    settlement.outcome = 'staged';
    settlement.winnerRegScoreTotal = settlement.winner === 'A' ? totalA : totalB;
  }

  // Assist phase — only the losing side may be invited.
  const assistInput = input.assists[show];
  if (assistInput) {
    const loserGroup = settlement.winner === 'A' ? groupB : groupA;
    const invitedIsLoser = !!loserGroup && loserGroup.includes(assistInput.invitedPlayerId);
    settlement.assist = assistInput;
    if (invitedIsLoser && assistInput.accepted) {
      const bonus = attrs[assistInput.invitedPlayerId]?.[dim] ?? 0;
      settlement.assistedTotal = round1(settlement.winnerRegScoreTotal! + bonus);
    }
  }
  settlement.comparisonTotal = settlement.assistedTotal ?? settlement.winnerRegScoreTotal;
  return settlement;
}

function applySequentialSuccess(shows: ShowSettlement[]): void {
  let lastRealTotal: number | null = null;
  let prevSucceeded = true; // sentinel: show 1 has no precondition regardless
  for (const s of shows) {
    if (s.outcome !== 'staged') {
      s.succeeded = null;
      prevSucceeded = false;
      continue;
    }
    if (s.show === 1) {
      s.succeeded = true;
    } else if (!prevSucceeded) {
      s.succeeded = true;
      s.autoSucceededByCascade = true;
    } else {
      s.succeeded = s.comparisonTotal! > (lastRealTotal ?? -Infinity);
    }
    if (s.succeeded) {
      lastRealTotal = s.comparisonTotal;
      prevSucceeded = true;
    } else {
      prevSucceeded = false;
    }
  }
}

function grantFreeAttribute(
  playerId: string,
  attrs: Record<string, AttributeSet>,
  input: RoundInput,
  deltas: Record<string, { score: number; attributeGrowth: Partial<AttributeSet> }>,
): void {
  const explicit = input.freeAllocations?.[playerId];
  const split = explicit && Object.values(explicit).reduce((s, v) => s + (v ?? 0), 0) === 3
    ? explicit
    : defaultFreeSplit(attrs[playerId]);
  deltas[playerId] = { score: 0, attributeGrowth: split };
}

function settleShowDeltas(
  s: ShowSettlement,
  attrs: Record<string, AttributeSet>,
  input: RoundInput,
): void {
  const loser = s.winner === 'A' ? s.groupB : s.winner === 'B' ? s.groupA : null;
  const winnerGroup = s.winner === 'A' ? s.groupA : s.winner === 'B' ? s.groupB : null;

  if (s.outcome === 'bye' || s.outcome === 'skip') {
    for (const p of [...(s.groupA ?? []), ...(s.groupB ?? [])]) {
      grantFreeAttribute(p, attrs, input, s.deltas);
    }
    return;
  }

  // staged: losing side always gets the +3 free split, regardless of the winner's later fate.
  if (loser) for (const p of loser) grantFreeAttribute(p, attrs, input, s.deltas);

  const assisterId =
    s.assist && s.assist.accepted && s.assistedTotal !== null ? s.assist.invitedPlayerId : null;

  if (s.succeeded && winnerGroup) {
    const assisted = assisterId !== null;
    const growth = assisted ? SHOW_GROWTH_ASSISTED[s.show] : SHOW_GROWTH[s.show];
    for (const p of winnerGroup) {
      const regs = s.winner === 'A' ? s.groupARegScores : s.groupBRegScores;
      s.deltas[p] = { score: regs[p], attributeGrowth: { [s.dimension]: growth } as Partial<AttributeSet> };
    }
    if (assisterId) {
      s.deltas[assisterId] = { score: round1(s.assistedTotal! / 2), attributeGrowth: {} };
    }
  } else if (winnerGroup) {
    // staged but failed to beat the sequential baseline: everyone involved scores 0, no growth.
    for (const p of winnerGroup) s.deltas[p] = { score: 0, attributeGrowth: {} };
    if (assisterId) s.deltas[assisterId] = { score: 0, attributeGrowth: {} };
  }
}

export function resolveRound(
  players: Player[],
  attributesBefore: Record<string, AttributeSet>,
  cumulativeScoreBefore: Record<string, number>,
  input: RoundInput,
  roundIndex: number,
): RoundResult {
  const shows = SHOW_POSITIONS.map((show) => settleShow(show, input, attributesBefore));
  applySequentialSuccess(shows);
  for (const s of shows) settleShowDeltas(s, attributesBefore, input);

  const registeredIds = new Set(input.registrations.map((r) => r.playerId));
  const scoreDeltas: Record<string, number> = {};
  const attributesAfter: Record<string, AttributeSet> = {};
  players.forEach((p) => {
    scoreDeltas[p.id] = 0;
    attributesAfter[p.id] = cloneAttr(attributesBefore[p.id]);
  });

  for (const s of shows) {
    for (const [pid, d] of Object.entries(s.deltas)) {
      scoreDeltas[pid] += d.score;
      attributesAfter[pid] = addPartial(attributesAfter[pid], d.attributeGrowth);
    }
  }

  // 本轮选择不参与 — anyone not in any show's group this round still gets the +3 free split.
  const satOutDeltas: Record<string, { score: number; attributeGrowth: Partial<AttributeSet> }> = {};
  for (const p of players) {
    if (!registeredIds.has(p.id)) {
      grantFreeAttribute(p.id, attributesAfter, input, satOutDeltas);
      const d = satOutDeltas[p.id];
      scoreDeltas[p.id] += d.score;
      attributesAfter[p.id] = addPartial(attributesAfter[p.id], d.attributeGrowth);
    }
  }

  const cumulativeScoreAfter: Record<string, number> = {};
  players.forEach((p) => {
    cumulativeScoreAfter[p.id] = (cumulativeScoreBefore[p.id] ?? 0) + scoreDeltas[p.id];
  });

  return {
    roundIndex,
    dimensionAssignment: input.dimensionAssignment,
    shows,
    scoreDeltas,
    attributesBefore: Object.fromEntries(players.map((p) => [p.id, cloneAttr(attributesBefore[p.id])])),
    attributesAfter,
    cumulativeScoreAfter,
  };
}

export function computeGame(data: ArchiveData): ComputedGame {
  const { players, rounds } = data;
  let attrs: Record<string, AttributeSet> = {};
  let scores: Record<string, number> = {};
  players.forEach((p) => {
    attrs[p.id] = cloneAttr(ROLES[p.role].base);
    scores[p.id] = 0;
  });

  const roundResults: RoundResult[] = [];
  rounds.forEach((input, i) => {
    const result = resolveRound(players, attrs, scores, input, i + 1);
    attrs = result.attributesAfter;
    scores = result.cumulativeScoreAfter;
    roundResults.push(result);
  });

  let bestScore = -Infinity;
  players.forEach((p) => { if (scores[p.id] > bestScore) bestScore = scores[p.id]; });
  const tiedOnScore = players.filter((p) => scores[p.id] === bestScore);
  let winnerIds: string[];
  if (tiedOnScore.length === 1) {
    winnerIds = [tiedOnScore[0].id];
  } else {
    let bestAttr = -Infinity;
    tiedOnScore.forEach((p) => { const t = attrTotal(attrs[p.id]); if (t > bestAttr) bestAttr = t; });
    winnerIds = tiedOnScore.filter((p) => attrTotal(attrs[p.id]) === bestAttr).map((p) => p.id);
  }

  return { roundResults, finalScores: scores, finalAttributes: attrs, winnerIds };
}
