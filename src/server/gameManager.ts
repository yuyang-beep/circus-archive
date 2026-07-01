// Live multiplayer room/phase state machine for 马戏团.
//
// Player identity = current socket id, migrated on reconnect (mirrors 皇帝的新装's
// gameManager.js approach rather than introducing a stable playerId indirection layer).
//
// Two deliberate simplifications where the written rules describe an outcome but not
// a live-UI mechanic, made to keep this shippable rather than blocking on more Q&A:
//  1. Assist invite for a show is decided by group[0] of the winning pair (the rules
//     only say "the winning side" without specifying how a 2-person side agrees live).
//  2. The +3 free-attribute split always uses scoring.ts's deterministic default
//     (dump into the player's current-lowest dimension) rather than collecting a live
//     per-player choice — the total points awarded are always correct either way, this
//     only affects which dimension they land in.

import type {
  ArchiveData,
  AssistDecision,
  AttributeSet,
  Dimension,
  GroupLabel,
  Player,
  RegistrationPick,
  RoleId,
  RoundInput,
  RoundResult,
  ShowPosition,
  ShowSettlement,
  StaminaAllocation,
} from '../shared/types.js';
import { DIMENSIONS, SHOW_POSITIONS } from '../shared/types.js';
import { ROLES } from '../shared/roles.js';
import { resolveRound, settleShow } from '../shared/scoring.js';

export interface RoomPlayer {
  id: string;
  name: string;
  role: RoleId | null;
  connected: boolean;
}

export type Phase = 'lobby' | 'registration' | 'free' | 'action' | 'assist' | 'roundEnd' | 'ended';

export interface Room {
  roomId: string;
  hostId: string;
  players: RoomPlayer[];
  started: boolean;
  phase: Phase;
  roundIndex: number;
  attributes: Record<string, AttributeSet>;
  cumulativeScore: Record<string, number>;
  satOutLastRound: string[];

  dimensionAssignment: Record<ShowPosition, Dimension> | null;
  registrations: RegistrationPick[];
  registrationOrder: string[];
  registrationPickNumber: 1 | 2;
  registrationTurnIndex: number;
  stamina: Record<string, StaminaAllocation>;
  submittedStaminaIds: Set<string>;
  settlements: ShowSettlement[] | null;
  assists: Partial<Record<ShowPosition, AssistDecision>>;
  assistPending: Set<ShowPosition>;
  assistWinnerDecided: Set<ShowPosition>;

  roundResults: RoundResult[];
  roundInputs: RoundInput[];
  fileNumber: string;
}

export const rooms = new Map<string, Room>();

function makeRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id: string;
  do {
    id = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(id));
  return id;
}

function attrTotal(a: AttributeSet): number {
  return a.shock + a.skill + a.joy + a.mystery;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function createRoom(hostSocketId: string, hostName: string): Room {
  const roomId = makeRoomId();
  const room: Room = {
    roomId,
    hostId: hostSocketId,
    players: [{ id: hostSocketId, name: hostName, role: null, connected: true }],
    started: false,
    phase: 'lobby',
    roundIndex: 0,
    attributes: {},
    cumulativeScore: {},
    satOutLastRound: [],
    dimensionAssignment: null,
    registrations: [],
    registrationOrder: [],
    registrationPickNumber: 1,
    registrationTurnIndex: 0,
    stamina: {},
    submittedStaminaIds: new Set(),
    settlements: null,
    assists: {},
    assistPending: new Set(),
    assistWinnerDecided: new Set(),
    roundResults: [],
    roundInputs: [],
    fileNumber: String(Math.floor(Math.random() * 900) + 100),
  };
  rooms.set(roomId, room);
  return room;
}

export function joinRoom(roomId: string, socketId: string, name: string): { room: Room } | { error: string } {
  const room = rooms.get(roomId);
  if (!room) return { error: '房间不存在' };
  if (room.started) return { error: '游戏已经开始' };
  if (room.players.length >= 8) return { error: '房间已满（8人）' };
  room.players.push({ id: socketId, name, role: null, connected: true });
  return { room };
}

export function leaveRoom(socketId: string): Room | null {
  for (const room of rooms.values()) {
    const p = room.players.find((pl) => pl.id === socketId);
    if (p) {
      if (room.started) {
        p.connected = false;
      } else {
        room.players = room.players.filter((pl) => pl.id !== socketId);
        if (room.players.length === 0) { rooms.delete(room.roomId); return null; }
        if (room.hostId === socketId) room.hostId = room.players[0].id;
      }
      return room;
    }
  }
  return null;
}

export function reconnectRoom(roomId: string, name: string, newSocketId: string): { room: Room } | { error: string } {
  const room = rooms.get(roomId);
  if (!room) return { error: '房间不存在，请重新加入' };
  const player = room.players.find((p) => p.name === name);
  if (!player) return { error: '未找到该玩家' };
  const oldId = player.id;
  if (oldId === newSocketId) { player.connected = true; return { room }; }

  player.id = newSocketId;
  player.connected = true;
  if (room.hostId === oldId) room.hostId = newSocketId;

  const remapAttr = <T>(rec: Record<string, T>) => {
    if (oldId in rec) { rec[newSocketId] = rec[oldId]; delete rec[oldId]; }
  };
  remapAttr(room.attributes);
  remapAttr(room.cumulativeScore);
  remapAttr(room.stamina);
  room.registrations.forEach((r) => { if (r.playerId === oldId) r.playerId = newSocketId; });
  room.registrationOrder = room.registrationOrder.map((id) => (id === oldId ? newSocketId : id));
  room.satOutLastRound = room.satOutLastRound.map((id) => (id === oldId ? newSocketId : id));
  if (room.submittedStaminaIds.has(oldId)) { room.submittedStaminaIds.delete(oldId); room.submittedStaminaIds.add(newSocketId); }
  for (const s of room.settlements ?? []) {
    if (s.groupA) s.groupA = s.groupA.map((id) => (id === oldId ? newSocketId : id)) as [string, string];
    if (s.groupB) s.groupB = s.groupB.map((id) => (id === oldId ? newSocketId : id)) as [string, string];
    remapAttr(s.groupARegScores);
    remapAttr(s.groupBRegScores);
    if (s.assist?.invitedPlayerId === oldId) s.assist.invitedPlayerId = newSocketId;
  }
  for (const decision of Object.values(room.assists)) {
    if (decision && decision.invitedPlayerId === oldId) decision.invitedPlayerId = newSocketId;
  }
  return { room };
}

function assignRoles(room: Room): void {
  const roleIds = shuffle(Object.keys(ROLES) as RoleId[]).slice(0, room.players.length);
  room.players.forEach((p, i) => {
    p.role = roleIds[i];
    room.attributes[p.id] = { ...ROLES[roleIds[i]].base };
    room.cumulativeScore[p.id] = 0;
  });
}

export function startGame(room: Room, requesterId: string): { error: string } | void {
  if (room.hostId !== requesterId) return { error: '只有房主可以开始游戏' };
  if (room.players.length !== 8) return { error: '需要恰好8名玩家' };
  assignRoles(room);
  room.started = true;
  beginRound(room);
}

function computeRegistrationOrderPick1(room: Room): string[] {
  const sorted = [...room.players].sort(
    (a, b) => attrTotal(room.attributes[b.id]) - attrTotal(room.attributes[a.id]),
  );
  let order = sorted.map((p) => p.id);
  if (room.satOutLastRound.length) {
    const satSet = new Set(room.satOutLastRound);
    order = [...order.filter((id) => satSet.has(id)), ...order.filter((id) => !satSet.has(id))];
  }
  return order;
}

function beginRound(room: Room): void {
  room.roundIndex += 1;
  room.dimensionAssignment = (() => {
    const perm = shuffle(DIMENSIONS);
    return { 1: perm[0], 2: perm[1], 3: perm[2], 4: perm[3] };
  })();
  room.registrations = [];
  room.registrationOrder = computeRegistrationOrderPick1(room);
  room.registrationPickNumber = 1;
  room.registrationTurnIndex = 0;
  room.stamina = {};
  room.submittedStaminaIds = new Set();
  room.settlements = null;
  room.assists = {};
  room.assistPending = new Set();
  room.assistWinnerDecided = new Set();
  room.phase = 'registration';
}

export function submitRegistrationPick(
  room: Room,
  socketId: string,
  show: ShowPosition,
  group: GroupLabel,
): { error: string } | void {
  if (room.phase !== 'registration') return { error: '当前不是报名阶段' };
  const currentTurn = room.registrationOrder[room.registrationTurnIndex];
  if (currentTurn !== socketId) return { error: '还没轮到你' };
  const slotCount = room.registrations.filter((r) => r.show === show && r.group === group).length;
  if (slotCount >= 2) return { error: '该位置已满' };
  if (room.registrationPickNumber === 2) {
    const firstPick = room.registrations.find((r) => r.playerId === socketId);
    if (firstPick && firstPick.show === show) return { error: '第二次选位不能与第一次相同节目' };
  }
  room.registrations.push({ playerId: socketId, show, group });
  room.registrationTurnIndex += 1;

  if (room.registrationTurnIndex >= room.registrationOrder.length) {
    if (room.registrationPickNumber === 1) {
      room.registrationPickNumber = 2;
      room.registrationOrder = [...room.registrationOrder].reverse();
      room.registrationTurnIndex = 0;
    } else {
      room.phase = 'free';
    }
  }
}

export function endFreePhase(room: Room, requesterId: string): { error: string } | void {
  if (room.hostId !== requesterId) return { error: '只有房主可以结束自由阶段' };
  if (room.phase !== 'free') return { error: '当前不是自由阶段' };
  room.phase = 'action';
}

function staminaIsValid(v: StaminaAllocation): boolean {
  return DIMENSIONS.every((d) => Number.isInteger(v[d]) && v[d] >= 0) &&
    DIMENSIONS.reduce((s, d) => s + v[d], 0) === 5;
}

export function submitStamina(room: Room, socketId: string, vector: StaminaAllocation): { error: string } | void {
  if (room.phase !== 'action') return { error: '当前不是行动阶段' };
  if (!staminaIsValid(vector)) return { error: '体力分配必须是4个非负整数，总和为5' };
  room.stamina[socketId] = vector;
  room.submittedStaminaIds.add(socketId);

  const registered = new Set(room.registrations.map((r) => r.playerId));
  const allIn = room.players.every((p) => !registered.has(p.id) || room.submittedStaminaIds.has(p.id));
  if (allIn) runSettlement1(room);
}

function runSettlement1(room: Room): void {
  const input = currentRoundInput(room);
  room.settlements = SHOW_POSITIONS.map((show) => settleShow(show, input, room.attributes));
  room.assistPending = new Set(room.settlements.filter((s) => s.outcome === 'staged').map((s) => s.show));
  room.phase = room.assistPending.size > 0 ? 'assist' : 'roundEnd';
  if (room.phase === 'roundEnd') finalizeRound(room);
}

function currentRoundInput(room: Room): RoundInput {
  return {
    dimensionAssignment: room.dimensionAssignment!,
    registrations: room.registrations,
    stamina: room.stamina,
    assists: room.assists,
  };
}

/** group[0] of the winning pair decides whether to invite (see file header). Pass invitedPlayerId=null to skip the invite. */
export function submitAssistInvite(
  room: Room,
  socketId: string,
  show: ShowPosition,
  invitedPlayerId: string | null,
): { error: string } | void {
  if (room.phase !== 'assist' || !room.assistPending.has(show)) return { error: '该节目当前不需要助演决定' };
  const s = room.settlements!.find((x) => x.show === show)!;
  const winnerGroup = s.winner === 'A' ? s.groupA : s.groupB;
  const loserGroup = s.winner === 'A' ? s.groupB : s.groupA;
  if (!winnerGroup || winnerGroup[0] !== socketId) return { error: '只有获胜方代表可以决定是否邀请助演' };
  if (room.assistWinnerDecided.has(show)) return { error: '该节目已经决定过了' };
  room.assistWinnerDecided.add(show);

  if (invitedPlayerId === null || !loserGroup || !loserGroup.includes(invitedPlayerId)) {
    room.assistPending.delete(show);
  } else {
    room.assists[show] = { invitedPlayerId, accepted: false };
    // stays in assistPending until the invited player responds
  }
  if (room.assistPending.size === 0) { room.phase = 'roundEnd'; finalizeRound(room); }
}

export function submitAssistResponse(
  room: Room,
  socketId: string,
  show: ShowPosition,
  accepted: boolean,
): { error: string } | void {
  if (room.phase !== 'assist' || !room.assistPending.has(show)) return { error: '该节目当前不需要助演回应' };
  const decision = room.assists[show];
  if (!decision || decision.invitedPlayerId !== socketId) return { error: '你没有被邀请助演' };
  decision.accepted = accepted;
  room.assistPending.delete(show);
  if (room.assistPending.size === 0) { room.phase = 'roundEnd'; finalizeRound(room); }
}

function finalizeRound(room: Room): void {
  const input = currentRoundInput(room);
  const result = resolveRound(room.players as Player[], room.attributes, room.cumulativeScore, input, room.roundIndex);
  room.attributes = result.attributesAfter;
  room.cumulativeScore = result.cumulativeScoreAfter;
  room.roundResults.push(result);
  room.roundInputs.push(input);
  const registered = new Set(room.registrations.map((r) => r.playerId));
  room.satOutLastRound = room.players.filter((p) => !registered.has(p.id)).map((p) => p.id);
}

export function nextRound(room: Room, requesterId: string): { error: string } | void {
  if (room.hostId !== requesterId) return { error: '只有房主可以进入下一轮' };
  if (room.phase !== 'roundEnd') return { error: '本轮尚未结算完毕' };
  if (room.roundIndex >= 4) { room.phase = 'ended'; return; }
  beginRound(room);
}

export function buildArchiveData(room: Room, viewerId?: string): ArchiveData {
  return {
    fileNumber: room.fileNumber,
    players: room.players.map((p) => ({ id: p.id, name: p.name, role: p.role! })),
    viewerId,
    rounds: room.roundInputs,
  };
}
