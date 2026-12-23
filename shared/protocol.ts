export interface RoomParticipant {
  id: string;
  name: string;
  initials: string;
  gradientClass: string;
  isHost: boolean;
  isMuted: boolean;
  isCameraOn: boolean;
  isHandRaised: boolean;
  isSpeaking: boolean;
  isSharing: boolean;
  joinedAt: number;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface RoomSummary {
  roomCode: string;
  title: string;
  participantCount: number;
  messageCount: number;
  startedAt: number;
  createdAt: number;
}

export interface RoomStatePayload {
  roomCode: string;
  title: string;
  startedAt: number;
  hostId: string | null;
  participants: RoomParticipant[];
  messages: RoomChatMessage[];
}

export interface ReactionBroadcastPayload {
  id: string;
  senderId: string;
  senderName: string;
  emoji: string;
  timestamp: number;
}

export const ALLOWED_REACTION_EMOJIS = ['👏', '🔥', '❤️', '👍', '😂'] as const;

export const ROOM_CODE_PATTERN = /^[a-zA-Z0-9-]{3,32}$/;

export function isValidRoomCode(value: string): boolean {
  return ROOM_CODE_PATTERN.test(value);
}

export interface MeetingSessionRecord {
  id: number;
  roomCode: string;
  title: string;
  startedAt: string;
  endedAt: string | null;
}

export function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
