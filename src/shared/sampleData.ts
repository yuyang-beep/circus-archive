import type { ArchiveData } from './types.js';

// Sample archived game — one full 8-player, 4-round playthrough, computed live by
// scoring.ts. Swap for a real session export when live data is available; the shape
// is the contract. Structurally generated (every player registers for exactly 2
// distinct shows, every show's two groups have exactly 2 members, every stamina
// vector sums to 5) then hand-embedded here — see gen_sample.cjs used to build it.
export const SAMPLE_DATA: ArchiveData = {
  fileNumber: '011',
  players: [
    { id: 'p1', name: '玩家1', role: 'trapeze' },
    { id: 'p2', name: '玩家2', role: 'tamer' },
    { id: 'p3', name: '玩家3', role: 'strongman' },
    { id: 'p4', name: '玩家4', role: 'tightrope' },
    { id: 'p5', name: '玩家5', role: 'acrobat' },
    { id: 'p6', name: '玩家6', role: 'equestrian' },
    { id: 'p7', name: '玩家7', role: 'clown' },
    { id: 'p8', name: '玩家8', role: 'magician' },
  ],
  viewerId: 'p1',
  rounds: [
    {
      dimensionAssignment: { 1: 'shock', 2: 'skill', 3: 'joy', 4: 'mystery' },
      registrations: [
        { playerId: 'p1', show: 1, group: 'A' }, { playerId: 'p2', show: 1, group: 'B' },
        { playerId: 'p3', show: 2, group: 'A' }, { playerId: 'p4', show: 2, group: 'B' },
        { playerId: 'p5', show: 3, group: 'A' }, { playerId: 'p6', show: 3, group: 'B' },
        { playerId: 'p7', show: 4, group: 'A' }, { playerId: 'p8', show: 4, group: 'B' },
        { playerId: 'p4', show: 1, group: 'A' }, { playerId: 'p5', show: 1, group: 'B' },
        { playerId: 'p6', show: 2, group: 'A' }, { playerId: 'p7', show: 2, group: 'B' },
        { playerId: 'p8', show: 3, group: 'A' }, { playerId: 'p1', show: 3, group: 'B' },
        { playerId: 'p2', show: 4, group: 'A' }, { playerId: 'p3', show: 4, group: 'B' },
      ],
      stamina: {
        p1: { shock: 2, skill: 1, joy: 2, mystery: 0 },
        p2: { shock: 2, skill: 0, joy: 1, mystery: 2 },
        p3: { shock: 1, skill: 2, joy: 0, mystery: 2 },
        p4: { shock: 2, skill: 2, joy: 0, mystery: 1 },
        p5: { shock: 2, skill: 1, joy: 2, mystery: 0 },
        p6: { shock: 0, skill: 2, joy: 2, mystery: 1 },
        p7: { shock: 1, skill: 2, joy: 0, mystery: 2 },
        p8: { shock: 0, skill: 1, joy: 2, mystery: 2 },
      },
      assists: { 2: { invitedPlayerId: 'p4', accepted: false } },
    },
    {
      dimensionAssignment: { 1: 'skill', 2: 'joy', 3: 'mystery', 4: 'shock' },
      registrations: [
        { playerId: 'p2', show: 1, group: 'A' }, { playerId: 'p3', show: 1, group: 'B' },
        { playerId: 'p4', show: 2, group: 'A' }, { playerId: 'p5', show: 2, group: 'B' },
        { playerId: 'p6', show: 3, group: 'A' }, { playerId: 'p7', show: 3, group: 'B' },
        { playerId: 'p8', show: 4, group: 'A' }, { playerId: 'p1', show: 4, group: 'B' },
        { playerId: 'p5', show: 1, group: 'A' }, { playerId: 'p6', show: 1, group: 'B' },
        { playerId: 'p7', show: 2, group: 'A' }, { playerId: 'p8', show: 2, group: 'B' },
        { playerId: 'p1', show: 3, group: 'A' }, { playerId: 'p2', show: 3, group: 'B' },
        { playerId: 'p3', show: 4, group: 'A' }, { playerId: 'p4', show: 4, group: 'B' },
      ],
      stamina: {
        p1: { shock: 2, skill: 0, joy: 1, mystery: 2 },
        p2: { shock: 1, skill: 2, joy: 0, mystery: 2 },
        p3: { shock: 2, skill: 2, joy: 0, mystery: 1 },
        p4: { shock: 2, skill: 1, joy: 2, mystery: 0 },
        p5: { shock: 0, skill: 2, joy: 2, mystery: 1 },
        p6: { shock: 1, skill: 2, joy: 0, mystery: 2 },
        p7: { shock: 0, skill: 1, joy: 2, mystery: 2 },
        p8: { shock: 2, skill: 1, joy: 2, mystery: 0 },
      },
      assists: { 2: { invitedPlayerId: 'p5', accepted: true } },
    },
    {
      dimensionAssignment: { 1: 'joy', 2: 'mystery', 3: 'shock', 4: 'skill' },
      registrations: [
        { playerId: 'p3', show: 1, group: 'A' }, { playerId: 'p4', show: 1, group: 'B' },
        { playerId: 'p5', show: 2, group: 'A' }, { playerId: 'p6', show: 2, group: 'B' },
        { playerId: 'p7', show: 3, group: 'A' }, { playerId: 'p8', show: 3, group: 'B' },
        { playerId: 'p1', show: 4, group: 'A' }, { playerId: 'p2', show: 4, group: 'B' },
        { playerId: 'p6', show: 1, group: 'A' }, { playerId: 'p7', show: 1, group: 'B' },
        { playerId: 'p8', show: 2, group: 'A' }, { playerId: 'p1', show: 2, group: 'B' },
        { playerId: 'p2', show: 3, group: 'A' }, { playerId: 'p3', show: 3, group: 'B' },
        { playerId: 'p4', show: 4, group: 'A' }, { playerId: 'p5', show: 4, group: 'B' },
      ],
      stamina: {
        p1: { shock: 1, skill: 2, joy: 0, mystery: 2 },
        p2: { shock: 2, skill: 2, joy: 0, mystery: 1 },
        p3: { shock: 2, skill: 1, joy: 2, mystery: 0 },
        p4: { shock: 0, skill: 2, joy: 2, mystery: 1 },
        p5: { shock: 1, skill: 2, joy: 0, mystery: 2 },
        p6: { shock: 0, skill: 1, joy: 2, mystery: 2 },
        p7: { shock: 2, skill: 1, joy: 2, mystery: 0 },
        p8: { shock: 2, skill: 0, joy: 1, mystery: 2 },
      },
      assists: { 2: { invitedPlayerId: 'p6', accepted: true } },
    },
    {
      dimensionAssignment: { 1: 'mystery', 2: 'shock', 3: 'skill', 4: 'joy' },
      registrations: [
        { playerId: 'p4', show: 1, group: 'A' }, { playerId: 'p5', show: 1, group: 'B' },
        { playerId: 'p6', show: 2, group: 'A' }, { playerId: 'p7', show: 2, group: 'B' },
        { playerId: 'p8', show: 3, group: 'A' }, { playerId: 'p1', show: 3, group: 'B' },
        { playerId: 'p2', show: 4, group: 'A' }, { playerId: 'p3', show: 4, group: 'B' },
        { playerId: 'p7', show: 1, group: 'A' }, { playerId: 'p8', show: 1, group: 'B' },
        { playerId: 'p1', show: 2, group: 'A' }, { playerId: 'p2', show: 2, group: 'B' },
        { playerId: 'p3', show: 3, group: 'A' }, { playerId: 'p4', show: 3, group: 'B' },
        { playerId: 'p5', show: 4, group: 'A' }, { playerId: 'p6', show: 4, group: 'B' },
      ],
      stamina: {
        p1: { shock: 2, skill: 2, joy: 0, mystery: 1 },
        p2: { shock: 2, skill: 1, joy: 2, mystery: 0 },
        p3: { shock: 0, skill: 2, joy: 2, mystery: 1 },
        p4: { shock: 1, skill: 2, joy: 0, mystery: 2 },
        p5: { shock: 0, skill: 1, joy: 2, mystery: 2 },
        p6: { shock: 2, skill: 1, joy: 2, mystery: 0 },
        p7: { shock: 2, skill: 0, joy: 1, mystery: 2 },
        p8: { shock: 1, skill: 2, joy: 0, mystery: 2 },
      },
      assists: { 2: { invitedPlayerId: 'p7', accepted: false } },
    },
  ],
};
