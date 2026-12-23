import { DeviceOption } from '../types/meeting';

export const DEFAULT_ROOM_CODE = 'cmax-849-k2m';
export const DEFAULT_ROOM_TITLE = 'Design System Critique';

export const FALLBACK_MICS: DeviceOption[] = [
  { deviceId: 'default-mic-1', label: 'MacBook Pro Microphone (Built-in)' },
  { deviceId: 'default-mic-2', label: 'AirPods Pro — Hands-Free' },
  { deviceId: 'default-mic-3', label: 'Shure MV7 USB Podcast Mic' },
];

export const FALLBACK_SPEAKERS: DeviceOption[] = [
  { deviceId: 'default-spk-1', label: 'MacBook Pro Speakers' },
  { deviceId: 'default-spk-2', label: 'AirPods Pro' },
  { deviceId: 'default-spk-3', label: 'Studio Display Audio' },
];

export const FALLBACK_CAMERAS: DeviceOption[] = [
  { deviceId: 'default-cam-1', label: 'FaceTime HD Camera (1080p)' },
  { deviceId: 'default-cam-2', label: 'Studio Display Camera (Center Stage)' },
];
