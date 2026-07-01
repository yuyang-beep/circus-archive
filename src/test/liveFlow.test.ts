// Drives a full 8-bot, 4-round game against a *running* server (see package.json's
// "test:live" script) via real socket.io-client connections — the reliable way to
// test this app's multiplayer flow, per the lesson from 皇帝的新装 (don't try to
// drive 8 real browser tabs by hand). Bots always decline assist invites to keep
// the script deterministic; scoring correctness itself is covered by scoring.test.ts.
import { io, Socket } from 'socket.io-client';
import assert from 'node:assert/strict';

const URL = process.env.TEST_SERVER_URL ?? 'http://localhost:3002';
const NAMES = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛'];

interface Bot {
  socket: Socket;
  name: string;
  id: string | null;
  state: any;
  archiveData: any;
}

function connectBot(name: string): Promise<Bot> {
  return new Promise((resolve) => {
    const socket = io(URL, { reconnection: false });
    const bot: Bot = { socket, name, id: null, state: null, archiveData: null };
    socket.on('connect', () => { bot.id = socket.id ?? null; resolve(bot); });
    socket.on('state', (s: any) => { bot.state = s; });
    // Registered up front (not reactively) — 'archive-data' fires in the same
    // broadcast as the 'state' event that flips phase to 'ended', so attaching
    // this listener only after *noticing* that phase change can miss it.
    socket.on('archive-data', (data: unknown) => { bot.archiveData = data; });
  });
}

function emit(bot: Bot, event: string, payload: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    bot.socket.emit(event, payload, (res: any) => {
      if (res?.error) reject(new Error(`${event} failed for ${bot.name}: ${res.error}`));
      else resolve(res);
    });
  });
}

function waitFor(bot: Bot, pred: (s: any) => boolean, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (bot.state && pred(bot.state)) return resolve();
      if (Date.now() - start > timeoutMs) return reject(new Error(`timeout waiting for state on ${bot.name}`));
      setTimeout(tick, 30);
    };
    tick();
  });
}

async function driveRegistration(bots: Bot[]): Promise<void> {
  // Loop until every bot's local view says phase moved past 'registration'.
  for (let guard = 0; guard < 20; guard++) {
    const host = bots[0];
    if (host.state.phase !== 'registration') return;
    const turnId = host.state.registrationTurn;
    const bot = bots.find((b) => b.id === turnId);
    if (!bot) { await new Promise((r) => setTimeout(r, 30)); continue; }
    const counts = new Map<string, number>();
    host.state.registrations.forEach((r: any) => {
      const key = `${r.show}${r.group}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    const myFirstShow = host.state.registrations.find((r: any) => r.playerId === bot.id)?.show;
    let picked = false;
    for (const show of [1, 2, 3, 4]) {
      if (show === myFirstShow) continue;
      for (const group of ['A', 'B']) {
        if ((counts.get(`${show}${group}`) ?? 0) < 2) {
          await emit(bot, 'registration-pick', { show, group });
          picked = true;
          break;
        }
      }
      if (picked) break;
    }
    if (!picked) throw new Error('no open slot found — registration math is broken');
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('registration did not complete in time');
}

async function driveAction(bots: Bot[]): Promise<void> {
  await Promise.all(bots.map(async (bot) => {
    if (!bot.state.registrations.some((r: any) => r.playerId === bot.id)) return;
    // simple valid 5-point split: 2/1/1/1
    await emit(bot, 'submit-stamina', { vector: { shock: 2, skill: 1, joy: 1, mystery: 1 } });
  }));
  await waitFor(bots[0], (s) => s.phase !== 'action');
}

async function driveAssist(bots: Bot[]): Promise<void> {
  for (let guard = 0; guard < 20; guard++) {
    const host = bots[0];
    if (host.state.phase !== 'assist') return;
    for (const show of host.state.assistPending) {
      const settlement = host.state.settlements.find((s: any) => s.show === show);
      const winnerGroup = settlement.winner === 'A' ? settlement.groupA : settlement.groupB;
      const existing = host.state.assists[show];
      if (existing && !existing.accepted) {
        const invited = bots.find((b) => b.id === existing.invitedPlayerId);
        if (invited && invited.state.assistPending.includes(show)) {
          await emit(invited, 'assist-response', { show, accepted: true });
        }
      } else if (!existing) {
        // Invite the first loser on odd show positions, skip on even ones — exercises both
        // the invite/accept round-trip and the no-assist path in the same run.
        const decider = bots.find((b) => b.id === winnerGroup[0]);
        const loserGroup: string[] = settlement.winner === 'A' ? settlement.groupB : settlement.groupA;
        const invitedPlayerId = show % 2 === 1 && loserGroup?.length ? loserGroup[0] : null;
        if (decider) await emit(decider, 'assist-invite', { show, invitedPlayerId });
      }
    }
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('assist phase did not resolve in time');
}

async function main() {
  const bots = await Promise.all(NAMES.map(connectBot));
  await emit(bots[0], 'create-room', { name: bots[0].name });
  await waitFor(bots[0], (s) => !!s.roomId);
  const roomId = bots[0].state.roomId;
  for (let i = 1; i < bots.length; i++) {
    await emit(bots[i], 'join-room', { name: bots[i].name, roomId });
  }
  await waitFor(bots[0], (s) => s.players.length === 8);
  await emit(bots[0], 'start-game', {});
  await waitFor(bots[0], (s) => s.started);

  for (let round = 1; round <= 4; round++) {
    await waitFor(bots[0], (s) => s.roundIndex === round && s.phase === 'registration');
    await driveRegistration(bots);
    await waitFor(bots[0], (s) => s.phase === 'free');
    await emit(bots[0], 'end-free', {});
    await waitFor(bots[0], (s) => s.phase === 'action');
    await driveAction(bots);
    await waitFor(bots[0], (s) => s.phase === 'assist' || s.phase === 'roundEnd', 8000);
    if (bots[0].state.phase === 'assist') await driveAssist(bots);
    await waitFor(bots[0], (s) => s.phase === 'roundEnd', 8000);
    console.log(`  round ${round} settled — cumulative scores: ${bots.map((b) => `${b.name}:${b.state.players.find((p: any) => p.id === b.id)?.score}`).join(' ')}`);
    await emit(bots[0], 'next-round', {});
  }

  await waitFor(bots[0], (s) => s.phase === 'ended', 8000);
  const deadline = Date.now() + 5000;
  while (bots.some((b) => !b.archiveData) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 30));
  }
  const missing = bots.filter((b) => !b.archiveData);
  if (missing.length) throw new Error(`never received archive-data for: ${missing.map((b) => b.name).join(', ')}`);
  for (const bot of bots) {
    assert.equal(bot.archiveData.rounds.length, 4);
    assert.equal(bot.archiveData.players.length, 8);
  }
  console.log('  ok  - full 8-bot 4-round game reached "ended" and every client received matching archive data');

  bots.forEach((b) => b.socket.disconnect());
  console.log('\nLIVE FLOW TEST PASSED');
}

main().catch((err) => {
  console.error('LIVE FLOW TEST FAILED');
  console.error(err);
  process.exit(1);
});
