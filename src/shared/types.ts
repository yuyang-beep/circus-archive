// Shared data model for 马戏团 — the finale archive page and the live server
// both consume/produce these shapes. See scoring.ts for how they're computed.

export type Dimension = 'shock' | 'skill' | 'joy' | 'mystery';

export const DIMENSIONS: Dimension[] = ['shock', 'skill', 'joy', 'mystery'];

export const DIMENSION_LABEL: Record<Dimension, string> = {
  shock: '震撼',
  skill: '技艺',
  joy: '欢笑',
  mystery: '神秘',
};

export type RoleId =
  | 'trapeze'
  | 'tamer'
  | 'strongman'
  | 'tightrope'
  | 'acrobat'
  | 'equestrian'
  | 'clown'
  | 'announcer'
  | 'magician'
  | 'firebreather';

export type AttributeSet = Record<Dimension, number>;

export interface RoleDef {
  id: RoleId;
  label: string;
  base: AttributeSet;
}

export interface Player {
  id: string;
  name: string;
  role: RoleId;
}

export type ShowPosition = 1 | 2 | 3 | 4;
export const SHOW_POSITIONS: ShowPosition[] = [1, 2, 3, 4];

/** Success attribute increment for a show, keyed by position (节目一+1 … 节目四+4). */
export const SHOW_GROWTH: Record<ShowPosition, number> = { 1: 1, 2: 2, 3: 3, 4: 4 };
/** Reduced growth when the show succeeded with an assist. */
export const SHOW_GROWTH_ASSISTED: Record<ShowPosition, number> = { 1: 1, 2: 1, 3: 2, 4: 2 };

export type GroupLabel = 'A' | 'B';

export interface RegistrationPick {
  playerId: string;
  show: ShowPosition;
  group: GroupLabel;
}

/** One player's 5-point stamina vector for the round, spread across all 4 dimensions. */
export type StaminaAllocation = AttributeSet;

export interface AssistDecision {
  invitedPlayerId: string;
  accepted: boolean;
}

export interface RoundInput {
  /** Random 1:1 permutation of the 4 dimensions onto the 4 show positions, drawn fresh each round. */
  dimensionAssignment: Record<ShowPosition, Dimension>;
  /** Each player appears 0-2 times (mandatory slot-filling normally yields exactly 2). */
  registrations: RegistrationPick[];
  /** playerId -> their single stamina vector for the round. */
  stamina: Record<string, StaminaAllocation>;
  /** Winning group may invite one loser per show; absent/undefined = no invitation offered. */
  assists: Partial<Record<ShowPosition, AssistDecision>>;
  /**
   * How a player splits a +3 free-attribute award (A/B loss, sat out, or 报名失败/轮空).
   * Optional per player — resolveRound fills in a deterministic default when absent.
   */
  freeAllocations?: Record<string, Partial<AttributeSet>>;
}

export type StageOutcome = 'staged' | 'bye' | 'skip';
// staged: a real A-vs-B decision happened and one side takes the stage
// bye:    both groups failed the 4-dimension registration validity check (报名失败 both sides)
// skip:   both groups were valid but tied on score and tied on the show's attribute sum

export interface ShowSettlement {
  show: ShowPosition;
  dimension: Dimension;
  groupA: [string, string] | null;
  groupB: [string, string] | null;
  groupARegScores: Record<string, number>;
  groupBRegScores: Record<string, number>;
  groupAValid: boolean;
  groupBValid: boolean;
  outcome: StageOutcome;
  winner: GroupLabel | null;
  winnerRegScoreTotal: number | null;
  assist: AssistDecision | null;
  assistedTotal: number | null;
  /** assistedTotal when assisted, else winnerRegScoreTotal — what the next show compares against. */
  comparisonTotal: number | null;
  /** null when outcome !== 'staged' (nothing to succeed/fail). */
  succeeded: boolean | null;
  /** true when this show succeeded only because the previous show was staged=false (cascade). */
  autoSucceededByCascade: boolean;
  deltas: Record<string, { score: number; attributeGrowth: Partial<AttributeSet> }>;
}

export interface RoundResult {
  roundIndex: number;
  dimensionAssignment: Record<ShowPosition, Dimension>;
  shows: ShowSettlement[];
  scoreDeltas: Record<string, number>;
  attributesBefore: Record<string, AttributeSet>;
  attributesAfter: Record<string, AttributeSet>;
  cumulativeScoreAfter: Record<string, number>;
}

export interface ArchiveData {
  fileNumber: string;
  players: Player[];
  viewerId?: string;
  rounds: RoundInput[];
}

export interface ComputedGame {
  roundResults: RoundResult[];
  finalScores: Record<string, number>;
  finalAttributes: Record<string, AttributeSet>;
  /** Winner(s) — cumulative score, tiebreak by summed final attributes. Array in case of a true tie. */
  winnerIds: string[];
}
