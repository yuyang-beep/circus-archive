import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { Server } from 'socket.io';

import * as gm from './gameManager.js';
import { buildPlayerView } from './playerView.js';
import type { GroupLabel, ShowPosition, StaminaAllocation } from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..', '..');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT ? Number(process.env.PORT) : 3002;

app.get('/', (_req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'play.html'));
});
app.get('/archive', (_req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});
app.use('/dist', express.static(path.join(ROOT, 'dist')));
app.use(express.static(path.join(ROOT, 'public')));

type Ack = (res: { ok?: true; error?: string; roomId?: string }) => void;

function broadcastRoom(room: gm.Room): void {
  room.players.forEach((p) => {
    io.to(p.id).emit('state', buildPlayerView(room, p.id));
  });
  if (room.phase === 'ended') {
    room.players.forEach((p) => {
      io.to(p.id).emit('archive-data', gm.buildArchiveData(room, p.id));
    });
  }
}

io.on('connection', (socket) => {
  socket.on('create-room', ({ name }: { name?: string }, cb?: Ack) => {
    if (!name?.trim()) return cb?.({ error: '请输入名字' });
    const room = gm.createRoom(socket.id, name.trim());
    socket.join(room.roomId);
    socket.data.roomId = room.roomId;
    cb?.({ ok: true, roomId: room.roomId });
    broadcastRoom(room);
  });

  socket.on('join-room', ({ roomId, name }: { roomId?: string; name?: string }, cb?: Ack) => {
    if (!name?.trim()) return cb?.({ error: '请输入名字' });
    const res = gm.joinRoom((roomId || '').toUpperCase(), socket.id, name.trim());
    if ('error' in res) return cb?.({ error: res.error });
    socket.join(res.room.roomId);
    socket.data.roomId = res.room.roomId;
    cb?.({ ok: true, roomId: res.room.roomId });
    broadcastRoom(res.room);
  });

  socket.on('reconnect-room', ({ roomId, name }: { roomId?: string; name?: string }, cb?: Ack) => {
    if (!name?.trim()) return cb?.({ error: '请输入名字' });
    const res = gm.reconnectRoom((roomId || '').toUpperCase(), name.trim(), socket.id);
    if ('error' in res) return cb?.({ error: res.error });
    socket.join(res.room.roomId);
    socket.data.roomId = res.room.roomId;
    cb?.({ ok: true, roomId: res.room.roomId });
    broadcastRoom(res.room);
  });

  function withRoom(cb: Ack | undefined, fn: (room: gm.Room) => { error: string } | void): void {
    const room = gm.rooms.get(socket.data.roomId);
    if (!room) { cb?.({ error: '房间不存在，请重新加入' }); return; }
    const res = fn(room);
    if (res && 'error' in res) { cb?.({ error: res.error }); return; }
    cb?.({ ok: true });
    broadcastRoom(room);
  }

  socket.on('start-game', (_payload: unknown, cb?: Ack) => {
    withRoom(cb, (room) => gm.startGame(room, socket.id));
  });

  socket.on('registration-pick', ({ show, group }: { show: ShowPosition; group: GroupLabel }, cb?: Ack) => {
    withRoom(cb, (room) => gm.submitRegistrationPick(room, socket.id, show, group));
  });

  socket.on('end-free', (_payload: unknown, cb?: Ack) => {
    withRoom(cb, (room) => gm.endFreePhase(room, socket.id));
  });

  socket.on('submit-stamina', ({ vector }: { vector: StaminaAllocation }, cb?: Ack) => {
    withRoom(cb, (room) => gm.submitStamina(room, socket.id, vector));
  });

  socket.on('assist-invite', ({ show, invitedPlayerId }: { show: ShowPosition; invitedPlayerId: string | null }, cb?: Ack) => {
    withRoom(cb, (room) => gm.submitAssistInvite(room, socket.id, show, invitedPlayerId));
  });

  socket.on('assist-response', ({ show, accepted }: { show: ShowPosition; accepted: boolean }, cb?: Ack) => {
    withRoom(cb, (room) => gm.submitAssistResponse(room, socket.id, show, accepted));
  });

  socket.on('next-round', (_payload: unknown, cb?: Ack) => {
    withRoom(cb, (room) => gm.nextRound(room, socket.id));
  });

  socket.on('disconnect', () => {
    const room = gm.leaveRoom(socket.id);
    if (room) broadcastRoom(room);
  });
});

server.listen(PORT, () => {
  console.log(`马戏团 running on port ${PORT}`);
});
