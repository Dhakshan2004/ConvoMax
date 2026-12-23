import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ALLOWED_REACTION_EMOJIS,
  computeInitials,
  isValidRoomCode,
  type ReactionBroadcastPayload,
  type RoomChatMessage,
  type RoomParticipant,
  type RoomStatePayload,
  type RoomSummary,
} from './shared/protocol.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  deleteMeetingSession,
  endMeetingSession,
  getOrCreateUser,
  isSessionOwnedByUser,
  listSessionsForUser,
  startMeetingSession,
} from './src/db/sessions.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const DEFAULT_ROOM_CODE = 'cmax-849-k2m';
const DEFAULT_ROOM_TITLE = 'Design System Critique';
const MAX_CHAT_HISTORY = 200;
const MAX_MESSAGE_BYTES = 16 * 1024;
const MAX_NAME_LENGTH = 40;
const MAX_TITLE_LENGTH = 60;
const MAX_CHAT_LENGTH = 1000;
const MAX_PARTICIPANTS_PER_ROOM = 24;

const GRADIENT_PALETTE = [
  'from-electric-violet via-royal-purple to-violet-glass',
  'from-indigo-600 via-electric-violet to-violet-surface',
  'from-purple-700 via-fuchsia-700 to-midnight-elevated',
  'from-violet-800 via-purple-900 to-midnight-base',
  'from-fuchsia-700 via-royal-purple to-violet-glass',
  'from-violet-600 via-indigo-700 to-midnight-elevated',
];

interface ClientSession {
  socket: WebSocket;
  participantId: string | null;
  roomCode: string | null;
  isAlive: boolean;
  lastActionTimestamps: number[];
  dbSessionId: number | null;
  dbUid: string | null;
}

const pendingSessionCloseTimers = new Map<number, ReturnType<typeof setTimeout>>();
const SESSION_DISCONNECT_GRACE_MS = 10_000;

function cancelPendingSessionClose(sessionId: number): void {
  const timer = pendingSessionCloseTimers.get(sessionId);
  if (timer) {
    clearTimeout(timer);
    pendingSessionCloseTimers.delete(sessionId);
  }
}

function scheduleSessionEnd(uid: string, sessionId: number, immediate: boolean): void {
  cancelPendingSessionClose(sessionId);
  if (immediate) {
    void endMeetingSession(uid, sessionId).catch((err) => {
      console.error('Failed to close meeting session on leave:', err);
    });
    return;
  }
  const timer = setTimeout(() => {
    pendingSessionCloseTimers.delete(sessionId);
    void endMeetingSession(uid, sessionId).catch((err) => {
      console.error('Failed to close meeting session on disconnect:', err);
    });
  }, SESSION_DISCONNECT_GRACE_MS);
  pendingSessionCloseTimers.set(sessionId, timer);
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

interface RoomRecord {
  roomCode: string;
  title: string;
  createdAt: number;
  startedAt: number | null;
  hostId: string | null;
  participants: Map<string, RoomParticipant>;
  sockets: Map<string, WebSocket>;
  messages: RoomChatMessage[];
  messageIds: Set<string>;
  reactionIds: Set<string>;
  colorCursor: number;
}

const rooms = new Map<string, RoomRecord>();

function getOrCreateRoom(roomCode: string, title?: string): RoomRecord {
  const existing = rooms.get(roomCode);
  if (existing) return existing;

  const now = Date.now();
  const safeTitle = sanitizeText(title ?? '', MAX_TITLE_LENGTH) || 'Team Meeting';
  const room: RoomRecord = {
    roomCode,
    title: safeTitle,
    createdAt: now,
    startedAt: null,
    hostId: null,
    participants: new Map(),
    sockets: new Map(),
    messages: [],
    messageIds: new Set(),
    reactionIds: new Set(),
    colorCursor: 0,
  };
  rooms.set(roomCode, room);
  return room;
}

// Seed default Stitch design room so the initial lobby URL always has a real room ready
getOrCreateRoom(DEFAULT_ROOM_CODE, DEFAULT_ROOM_TITLE);

function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

function generateRoomCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(6);
  let partA = '';
  let partB = '';
  for (let i = 0; i < 3; i++) {
    partA += alphabet[bytes[i] % alphabet.length];
    partB += alphabet[bytes[i + 3] % alphabet.length];
  }
  return `cmax-${partA}-${partB}`;
}

function toRoomSummary(room: RoomRecord): RoomSummary {
  return {
    roomCode: room.roomCode,
    title: room.title,
    participantCount: room.participants.size,
    messageCount: room.messages.length,
    startedAt: room.startedAt ?? room.createdAt,
    createdAt: room.createdAt,
  };
}

function toRoomState(room: RoomRecord): RoomStatePayload {
  return {
    roomCode: room.roomCode,
    title: room.title,
    startedAt: room.startedAt ?? Date.now(),
    hostId: room.hostId,
    participants: Array.from(room.participants.values()),
    messages: room.messages,
  };
}

function sendJson(socket: WebSocket, payload: Record<string, unknown>): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(
  room: RoomRecord,
  payload: Record<string, unknown>,
  excludeParticipantId?: string,
): void {
  const encoded = JSON.stringify(payload);
  for (const [id, sock] of room.sockets.entries()) {
    if (excludeParticipantId && id === excludeParticipantId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(encoded);
    }
  }
}

function allowRateLimitedAction(session: ClientSession, maxPerWindow = 20, windowMs = 4000): boolean {
  const now = Date.now();
  session.lastActionTimestamps = session.lastActionTimestamps.filter((t) => now - t < windowMs);
  if (session.lastActionTimestamps.length >= maxPerWindow) {
    return false;
  }
  session.lastActionTimestamps.push(now);
  return true;
}

function leaveCurrentRoom(session: ClientSession, immediateSessionClose = false): void {
  if (session.dbSessionId !== null && session.dbUid) {
    scheduleSessionEnd(session.dbUid, session.dbSessionId, immediateSessionClose);
    session.dbSessionId = null;
    session.dbUid = null;
  }

  const { roomCode, participantId } = session;
  if (!roomCode || !participantId) return;

  session.roomCode = null;
  session.participantId = null;

  const room = rooms.get(roomCode);
  if (!room) return;

  // Only remove if this socket is still the active socket for that participant
  const currentSocket = room.sockets.get(participantId);
  if (currentSocket && currentSocket !== session.socket) {
    return;
  }

  room.sockets.delete(participantId);
  const removed = room.participants.delete(participantId);
  if (!removed) return;

  if (room.hostId === participantId) {
    const nextParticipant = room.participants.values().next().value as RoomParticipant | undefined;
    if (nextParticipant) {
      room.hostId = nextParticipant.id;
      nextParticipant.isHost = true;
      room.participants.set(nextParticipant.id, nextParticipant);
    } else {
      room.hostId = null;
      room.startedAt = null;
    }
  }

  broadcastToRoom(room, {
    type: 'participant:left',
    participantId,
    hostId: room.hostId,
  });

  if (room.hostId) {
    const newHost = room.participants.get(room.hostId);
    if (newHost) {
      broadcastToRoom(room, {
        type: 'participant:updated',
        participant: newHost,
      });
    }
  }
}

function handleJoinRoom(session: ClientSession, data: Record<string, unknown>): void {
  const rawRoomCode = typeof data.roomCode === 'string' ? data.roomCode.trim().toLowerCase() : '';
  if (!isValidRoomCode(rawRoomCode)) {
    sendJson(session.socket, { type: 'room:error', message: 'Invalid room code format.' });
    return;
  }

  const rawParticipantId = sanitizeText(data.participantId, 64);
  if (!rawParticipantId || !/^[a-zA-Z0-9_-]{4,64}$/.test(rawParticipantId)) {
    sendJson(session.socket, { type: 'room:error', message: 'Invalid participant identifier.' });
    return;
  }

  const displayName = sanitizeText(data.displayName, MAX_NAME_LENGTH) || 'Guest';
  const room = getOrCreateRoom(rawRoomCode, typeof data.roomTitle === 'string' ? data.roomTitle : undefined);

  if (session.roomCode && (session.roomCode !== rawRoomCode || session.participantId !== rawParticipantId)) {
    leaveCurrentRoom(session);
  }

  if (!room.participants.has(rawParticipantId) && room.participants.size >= MAX_PARTICIPANTS_PER_ROOM) {
    sendJson(session.socket, { type: 'room:error', message: 'Room has reached maximum capacity.' });
    return;
  }

  // If replacing an existing socket for the same participant (reconnect), close the old socket
  const previousSocket = room.sockets.get(rawParticipantId);
  if (previousSocket && previousSocket !== session.socket && previousSocket.readyState === WebSocket.OPEN) {
    previousSocket.close(1000, 'Reconnected from another session');
  }

  const existingParticipant = room.participants.get(rawParticipantId);
  const isFirst = room.participants.size === 0 || !room.hostId;
  if (isFirst) {
    room.hostId = rawParticipantId;
  }
  if (!room.startedAt) {
    room.startedAt = Date.now();
  }

  const gradientClass =
    existingParticipant?.gradientClass ??
    GRADIENT_PALETTE[room.colorCursor++ % GRADIENT_PALETTE.length];

  const participant: RoomParticipant = {
    id: rawParticipantId,
    name: displayName,
    initials: computeInitials(displayName),
    gradientClass,
    isHost: room.hostId === rawParticipantId,
    isMuted: data.micOn === false,
    isCameraOn: data.camOn !== false,
    isHandRaised: data.handRaised === true,
    isSpeaking: false,
    isSharing: data.isSharing === true,
    joinedAt: existingParticipant?.joinedAt ?? Date.now(),
  };

  room.participants.set(rawParticipantId, participant);
  room.sockets.set(rawParticipantId, session.socket);
  session.roomCode = rawRoomCode;
  session.participantId = rawParticipantId;

  // Send authoritative room snapshot to joining client
  sendJson(session.socket, {
    type: 'room:state',
    ...toRoomState(room),
  });

  // Notify other peers in the room
  broadcastToRoom(
    room,
    {
      type: existingParticipant ? 'participant:updated' : 'participant:joined',
      participant,
    },
    rawParticipantId,
  );
}

function handleParticipantUpdate(session: ClientSession, data: Record<string, unknown>): void {
  if (!session.roomCode || !session.participantId) return;
  const room = rooms.get(session.roomCode);
  if (!room) return;
  const participant = room.participants.get(session.participantId);
  if (!participant) return;

  let changed = false;

  if (typeof data.displayName === 'string') {
    const nextName = sanitizeText(data.displayName, MAX_NAME_LENGTH);
    if (nextName && nextName !== participant.name) {
      participant.name = nextName;
      participant.initials = computeInitials(nextName);
      changed = true;
    }
  }
  if (typeof data.micOn === 'boolean' && participant.isMuted !== !data.micOn) {
    participant.isMuted = !data.micOn;
    if (participant.isMuted) {
      participant.isSpeaking = false;
    }
    changed = true;
  }
  if (typeof data.camOn === 'boolean' && participant.isCameraOn !== data.camOn) {
    participant.isCameraOn = data.camOn;
    changed = true;
  }
  if (typeof data.handRaised === 'boolean' && participant.isHandRaised !== data.handRaised) {
    participant.isHandRaised = data.handRaised;
    changed = true;
  }
  if (typeof data.isSharing === 'boolean' && participant.isSharing !== data.isSharing) {
    participant.isSharing = data.isSharing;
    changed = true;
  }
  if (typeof data.isSpeaking === 'boolean') {
    const effectiveSpeaking = data.isSpeaking && !participant.isMuted;
    if (participant.isSpeaking !== effectiveSpeaking) {
      participant.isSpeaking = effectiveSpeaking;
      changed = true;
    }
  }

  if (changed) {
    room.participants.set(participant.id, participant);
    broadcastToRoom(room, {
      type: 'participant:updated',
      participant,
    });
  }
}

function handleChatSend(session: ClientSession, data: Record<string, unknown>): void {
  if (!session.roomCode || !session.participantId) return;
  if (!allowRateLimitedAction(session, 15, 4000)) {
    sendJson(session.socket, { type: 'room:error', message: 'Sending messages too quickly.' });
    return;
  }

  const room = rooms.get(session.roomCode);
  if (!room) return;
  const sender = room.participants.get(session.participantId);
  if (!sender) return;

  const text = sanitizeText(data.text, MAX_CHAT_LENGTH);
  if (!text) return;

  const messageId =
    typeof data.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(data.id)
      ? data.id
      : `msg-${crypto.randomUUID()}`;

  // Idempotent guard against duplicate delivery / retries
  if (room.messageIds.has(messageId)) {
    return;
  }

  const message: RoomChatMessage = {
    id: messageId,
    senderId: sender.id,
    senderName: sender.name,
    text,
    timestamp: Date.now(),
  };

  room.messageIds.add(messageId);
  room.messages.push(message);
  if (room.messages.length > MAX_CHAT_HISTORY) {
    const evicted = room.messages.shift();
    if (evicted) room.messageIds.delete(evicted.id);
  }

  broadcastToRoom(room, {
    type: 'chat:message',
    message,
  });
}

function handleReactionSend(session: ClientSession, data: Record<string, unknown>): void {
  if (!session.roomCode || !session.participantId) return;
  if (!allowRateLimitedAction(session, 12, 3000)) return;

  const room = rooms.get(session.roomCode);
  if (!room) return;
  const sender = room.participants.get(session.participantId);
  if (!sender) return;

  const emoji = typeof data.emoji === 'string' ? data.emoji : '';
  if (!ALLOWED_REACTION_EMOJIS.includes(emoji as (typeof ALLOWED_REACTION_EMOJIS)[number])) {
    return;
  }

  const id =
    typeof data.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(data.id)
      ? data.id
      : `rx-${crypto.randomUUID()}`;

  if (room.reactionIds.has(id)) return;
  room.reactionIds.add(id);
  if (room.reactionIds.size > 200) {
    const oldest = room.reactionIds.values().next().value;
    if (typeof oldest === 'string') room.reactionIds.delete(oldest);
  }

  const reaction: ReactionBroadcastPayload = {
    id,
    senderId: sender.id,
    senderName: sender.name,
    emoji,
    timestamp: Date.now(),
  };

  broadcastToRoom(room, {
    type: 'reaction:broadcast',
    ...reaction,
  });
}

function handleWebRTCSignal(
  session: ClientSession,
  type: 'webrtc:offer' | 'webrtc:answer' | 'webrtc:ice-candidate',
  data: Record<string, unknown>,
): void {
  if (!session.roomCode || !session.participantId) return;
  const room = rooms.get(session.roomCode);
  if (!room) return;

  const targetId = typeof data.targetId === 'string' ? data.targetId : '';
  if (!targetId || targetId === session.participantId) return;

  const targetSocket = room.sockets.get(targetId);
  if (!targetSocket || targetSocket.readyState !== WebSocket.OPEN) return;

  if (type === 'webrtc:ice-candidate') {
    if (data.candidate === undefined || data.candidate === null) return;
    sendJson(targetSocket, {
      type,
      fromId: session.participantId,
      candidate: data.candidate,
    });
    return;
  }

  if (typeof data.sdp !== 'object' || data.sdp === null) return;
  sendJson(targetSocket, {
    type,
    fromId: session.participantId,
    sdp: data.sdp,
  });
}

async function handleSessionBind(session: ClientSession, data: Record<string, unknown>): Promise<void> {
  if (!allowRateLimitedAction(session, 10, 4000)) return;
  const rawSessionId = data.sessionId;
  const sessionId =
    typeof rawSessionId === 'number' && Number.isSafeInteger(rawSessionId) && rawSessionId > 0
      ? rawSessionId
      : null;
  const idToken = typeof data.idToken === 'string' ? data.idToken.trim() : '';
  if (!sessionId || !idToken) return;

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const owned = await isSessionOwnedByUser(decoded.uid, sessionId);
    if (!owned) return;
    if (session.socket.readyState !== WebSocket.OPEN) return;
    cancelPendingSessionClose(sessionId);
    session.dbSessionId = sessionId;
    session.dbUid = decoded.uid;
  } catch (error) {
    console.error('Failed to bind session to socket:', error instanceof Error ? error.message : 'unknown');
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // REST API endpoints
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      activeRooms: rooms.size,
      timestamp: Date.now(),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .map(toRoomSummary)
      .sort((a, b) => b.participantCount - a.participantCount || b.createdAt - a.createdAt);
    res.json({ rooms: list });
  });

  app.post('/api/rooms', (req, res) => {
    const rawTitle = req.body && typeof req.body === 'object' ? req.body.title : undefined;
    const rawCode = req.body && typeof req.body === 'object' ? req.body.roomCode : undefined;

    let roomCode = '';
    if (typeof rawCode === 'string' && rawCode.trim()) {
      const normalized = rawCode.trim().toLowerCase();
      if (!isValidRoomCode(normalized)) {
        res.status(400).json({ error: 'Room code must be 3-32 letters, numbers, or hyphens.' });
        return;
      }
      roomCode = normalized;
    } else {
      do {
        roomCode = generateRoomCode();
      } while (rooms.has(roomCode));
    }

    const existed = rooms.has(roomCode);
    const room = getOrCreateRoom(roomCode, typeof rawTitle === 'string' ? rawTitle : undefined);
    res.status(existed ? 200 : 201).json(toRoomSummary(room));
  });

  app.get('/api/rooms/:roomCode', (req, res) => {
    const roomCode = req.params.roomCode.trim().toLowerCase();
    if (!isValidRoomCode(roomCode)) {
      res.status(400).json({ error: 'Invalid room code format.' });
      return;
    }
    const existing = rooms.get(roomCode);
    if (!existing) {
      res.json({
        roomCode,
        title: roomCode === DEFAULT_ROOM_CODE ? DEFAULT_ROOM_TITLE : 'Team Meeting',
        participantCount: 0,
        messageCount: 0,
        startedAt: Date.now(),
        createdAt: Date.now(),
      } satisfies RoomSummary);
      return;
    }
    res.json(toRoomSummary(existing));
  });

  // Protected PostgreSQL meeting session history routes (start/end timestamps only)
  app.get('/api/sessions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
      await getOrCreateUser(uid, email, displayName);
      const sessions = await listSessionsForUser(uid);
      res.json({ sessions });
    } catch (error: unknown) {
      console.error('Failed to list meeting sessions:', error);
      res.status(500).json({ error: 'Unable to load meeting history right now.' });
    }
  });

  app.post('/api/sessions/start', requireAuth, async (req: AuthRequest, res) => {
    const rawCode =
      req.body && typeof req.body === 'object' ? req.body.roomCode : undefined;
    const rawTitle =
      req.body && typeof req.body === 'object' ? req.body.title : undefined;

    const roomCode = typeof rawCode === 'string' ? rawCode.trim().toLowerCase() : '';
    if (!isValidRoomCode(roomCode)) {
      res.status(400).json({ error: 'Invalid room code format.' });
      return;
    }

    const title = sanitizeText(rawTitle, MAX_TITLE_LENGTH) || 'Team Meeting';
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
      const created = await startMeetingSession(uid, email, displayName, roomCode, title);
      res.status(201).json({ session: created });
    } catch (error: unknown) {
      console.error('Failed to start meeting session:', error);
      res.status(500).json({ error: 'Unable to start meeting session record.' });
    }
  });

  app.post('/api/sessions/:id/end', requireAuth, async (req: AuthRequest, res) => {
    const sessionId = parsePositiveInt(req.params.id);
    if (!sessionId) {
      res.status(400).json({ error: 'Invalid session identifier.' });
      return;
    }
    try {
      cancelPendingSessionClose(sessionId);
      const updated = await endMeetingSession(req.user!.uid, sessionId);
      if (!updated) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      res.json({ session: updated });
    } catch (error: unknown) {
      console.error('Failed to end meeting session:', error);
      res.status(500).json({ error: 'Unable to update meeting session record.' });
    }
  });

  app.delete('/api/sessions/:id', requireAuth, async (req: AuthRequest, res) => {
    const sessionId = parsePositiveInt(req.params.id);
    if (!sessionId) {
      res.status(400).json({ error: 'Invalid session identifier.' });
      return;
    }
    try {
      cancelPendingSessionClose(sessionId);
      const deleted = await deleteMeetingSession(req.user!.uid, sessionId);
      if (!deleted) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error: unknown) {
      console.error('Failed to delete meeting session:', error);
      res.status(500).json({ error: 'Unable to delete meeting session record.' });
    }
  });

  const server = http.createServer(app);

  // WebSocket signaling & real-time state server on /ws
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_MESSAGE_BYTES,
  });

  const activeSessions = new Map<WebSocket, ClientSession>();

  wss.on('connection', (socket) => {
    const session: ClientSession = {
      socket,
      participantId: null,
      roomCode: null,
      isAlive: true,
      lastActionTimestamps: [],
      dbSessionId: null,
      dbUid: null,
    };
    activeSessions.set(socket, session);

    socket.on('pong', () => {
      session.isAlive = true;
    });

    socket.on('message', (raw) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString('utf8'));
      } catch {
        sendJson(socket, { type: 'room:error', message: 'Malformed JSON payload.' });
        return;
      }

      if (typeof parsed !== 'object' || parsed === null) return;
      const data = parsed as Record<string, unknown>;
      const type = data.type;

      switch (type) {
        case 'room:join':
          handleJoinRoom(session, data);
          break;
        case 'room:leave':
          leaveCurrentRoom(session, true);
          break;
        case 'session:bind':
          void handleSessionBind(session, data);
          break;
        case 'participant:update':
          handleParticipantUpdate(session, data);
          break;
        case 'chat:send':
          handleChatSend(session, data);
          break;
        case 'reaction:send':
          handleReactionSend(session, data);
          break;
        case 'webrtc:offer':
        case 'webrtc:answer':
        case 'webrtc:ice-candidate':
          handleWebRTCSignal(session, type, data);
          break;
        default:
          break;
      }
    });

    socket.on('close', () => {
      activeSessions.delete(socket);
      leaveCurrentRoom(session, false);
    });

    socket.on('error', () => {
      activeSessions.delete(socket);
      leaveCurrentRoom(session, false);
    });
  });

  // Clean up disconnected/stale sockets every 30s
  const heartbeatInterval = setInterval(() => {
    for (const [socket, session] of activeSessions.entries()) {
      if (!session.isAlive) {
        activeSessions.delete(socket);
        leaveCurrentRoom(session);
        socket.terminate();
        continue;
      }
      session.isAlive = false;
      if (socket.readyState === WebSocket.OPEN) {
        socket.ping();
      }
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
    for (const timer of pendingSessionCloseTimers.values()) {
      clearTimeout(timer);
    }
    pendingSessionCloseTimers.clear();
  });

  // Frontend mounting: Vite middleware in dev, static dist/ in production
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ConvoMax server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ConvoMax server:', err);
  process.exit(1);
});
