// Builds the per-socket filtered view of a Room. The only rule-mandated secrecy in
// 马戏团 (no hidden roles, unlike 皇帝的新装): stamina stays hidden during the secret
// simultaneous action phase, and each round only publicly reveals the *current top-3
// by score*'s four-dimension attributes — everyone else's attribute values (both now
// and in round-by-round history) stay hidden from other players, though a player can
// always see their own.

import type { AttributeSet, RoundResult } from '../shared/types.js';
import type { Room } from './gameManager.js';

function topThreeFromScores(scores: Record<string, number>): Set<string> {
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  return new Set(sorted.slice(0, 3).map(([id]) => id));
}

function visibleAttrs(
  attrs: AttributeSet | undefined,
  ownerId: string,
  viewerId: string,
  top3: Set<string>,
): AttributeSet | null {
  if (!attrs) return null;
  if (ownerId === viewerId || top3.has(ownerId)) return attrs;
  return null;
}

function filterRoundResult(r: RoundResult, viewerId: string): RoundResult {
  const top3 = topThreeFromScores(r.cumulativeScoreAfter);
  const filterMap = (rec: Record<string, AttributeSet>) => {
    const out: Record<string, AttributeSet> = {};
    for (const [pid, v] of Object.entries(rec)) {
      const vis = visibleAttrs(v, pid, viewerId, top3);
      if (vis) out[pid] = vis;
    }
    return out;
  };
  return {
    ...r,
    attributesBefore: filterMap(r.attributesBefore),
    attributesAfter: filterMap(r.attributesAfter),
  };
}

export function buildPlayerView(room: Room, viewerId: string) {
  const top3 = topThreeFromScores(room.cumulativeScore);
  const isAction = room.phase === 'action';

  return {
    roomId: room.roomId,
    hostId: room.hostId,
    started: room.started,
    phase: room.phase,
    roundIndex: room.roundIndex,
    viewerId,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      connected: p.connected,
      score: room.cumulativeScore[p.id] ?? 0,
      attributes: visibleAttrs(room.attributes[p.id], p.id, viewerId, top3),
    })),
    dimensionAssignment: room.dimensionAssignment,
    registrations: room.registrations,
    registrationOrder: room.registrationOrder,
    registrationPickNumber: room.registrationPickNumber,
    registrationTurn: room.registrationOrder[room.registrationTurnIndex] ?? null,
    stamina: isAction
      ? { [viewerId]: room.stamina[viewerId] ?? null }
      : room.stamina,
    staminaSubmitted: [...room.submittedStaminaIds],
    settlements: room.settlements,
    assists: room.assists,
    assistPending: [...room.assistPending],
    roundResults: room.roundResults.map((r) => filterRoundResult(r, viewerId)),
    fileNumber: room.fileNumber,
  };
}
