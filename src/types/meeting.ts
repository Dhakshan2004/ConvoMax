export type AppView = 'lobby' | 'room';

export type LayoutMode = 'grid' | 'spotlight';

export type DrawerTab = 'chat' | 'participants';

export interface Participant {
  id: string;
  name: string;
  avatarUrl: string;
  initials: string;
  fallbackGradient: string;
  isSelf?: boolean;
  isHost?: boolean;
  isSpeaking?: boolean;
  isMuted: boolean;
  isCameraOn: boolean;
  isHandRaised?: boolean;
}

export interface ChatMessage {
  id: string;
  senderName: string;
  isSelf: boolean;
  text: string;
  timestamp: string;
}

export interface DeviceOption {
  deviceId: string;
  label: string;
}

export interface MeetingSessionConfig {
  roomCode: string;
  roomTitle: string;
  displayName: string;
  micOn: boolean;
  camOn: boolean;
  blurOn: boolean;
  selectedMic: string;
  selectedSpeaker: string;
  selectedCamera: string;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  leftPx: number;
}
