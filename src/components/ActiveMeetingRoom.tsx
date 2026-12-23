import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  MoreVertical,
  PhoneOff,
  Pin,
  Presentation,
  Search,
  Send,
  Smile,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  ALLOWED_REACTION_EMOJIS,
  type RoomChatMessage,
  type RoomParticipant,
} from '../../shared/protocol';
import { type DeviceOption, type DrawerTab, type FloatingReaction, type LayoutMode } from '../types/meeting';
import { type ConnectionState } from '../hooks/useRoomConnection';
import { BrandMark } from './BrandMark';
import { LocalVideo } from './LocalVideo';
import { ParticipantImage } from './ParticipantImage';

interface RemoteVideoProps {
  stream: MediaStream;
  isCameraOn: boolean;
}

function RemoteVideo({ stream, isCameraOn }: RemoteVideoProps) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.playsInline = true;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    const attemptPlay = () => {
      el.play().catch(() => {});
    };
    attemptPlay();
    el.addEventListener('loadedmetadata', attemptPlay);
    return () => {
      el.removeEventListener('loadedmetadata', attemptPlay);
    };
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      className={`w-full h-full object-cover ${isCameraOn ? '' : 'opacity-0 pointer-events-none'}`}
    />
  );
}

interface ActiveMeetingRoomProps {
  roomCode: string;
  selfId: string;
  connectionState: ConnectionState;
  startedAt: number;
  participants: RoomParticipant[];
  remoteStreams: Map<string, MediaStream>;
  messages: RoomChatMessage[];
  onSendMessage: (text: string) => void;
  onSendReaction: (emoji: string) => void;
  incomingReactions: FloatingReaction[];
  micOn: boolean;
  onToggleMic: () => void;
  camOn: boolean;
  onToggleCam: () => void;
  blurOn: boolean;
  onToggleBlur: () => void;
  handRaised: boolean;
  onToggleHand: () => void;
  isSharing: boolean;
  onToggleScreenShare: () => void;
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  hasLiveVideo: boolean;
  cameraError?: string | null;
  onRetryCamera?: () => Promise<void>;
  microphones: DeviceOption[];
  selectedMic: string;
  onSelectMic: (id: string) => void;
  cameras: DeviceOption[];
  selectedCamera: string;
  onSelectCamera: (id: string) => void;
  onLeave: () => void;
}

function formatTimer(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const m = String(Math.floor(clamped / 60)).padStart(2, '0');
  const s = String(clamped % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function formatMessageTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function ActiveMeetingRoom({
  roomCode,
  selfId,
  connectionState,
  startedAt,
  participants,
  remoteStreams,
  messages,
  onSendMessage,
  onSendReaction,
  incomingReactions,
  micOn,
  onToggleMic,
  camOn,
  onToggleCam,
  blurOn,
  onToggleBlur,
  handRaised,
  onToggleHand,
  isSharing,
  onToggleScreenShare,
  localStream,
  screenStream,
  hasLiveVideo,
  cameraError,
  onRetryCamera,
  microphones,
  selectedMic,
  onSelectMic,
  cameras,
  selectedCamera,
  onSelectCamera,
  onLeave,
}: ActiveMeetingRoomProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('grid');
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('chat');
  const [seenMessageCount, setSeenMessageCount] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const popoversRef = useRef<HTMLDivElement | null>(null);

  const inviteUrl = useMemo(
    () => `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`,
    [roomCode],
  );

  // Sync timer to server's startedAt timestamp
  useEffect(() => {
    const update = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [startedAt]);

  // Attach screen share stream
  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
      screenVideoRef.current.srcObject = screenStream;
      screenVideoRef.current.play().catch(() => {});
    }
  }, [screenStream]);

  // Track read messages when chat panel is open
  useEffect(() => {
    if (drawerOpen && drawerTab === 'chat') {
      setSeenMessageCount(messages.length);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, drawerOpen, drawerTab]);

  // Close popovers on Escape / outside click
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setReactionsOpen(false);
        setSettingsOpen(false);
      }
    }
    function handlePointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (popoversRef.current && !popoversRef.current.contains(target)) {
        setReactionsOpen(false);
        setSettingsOpen(false);
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, []);

  const unreadCount = Math.max(0, messages.length - seenMessageCount);

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter((p) => p.name.toLowerCase().includes(q));
  }, [participants, searchQuery]);

  const spotlightParticipant = useMemo(() => {
    if (pinnedId) {
      const found = participants.find((p) => p.id === pinnedId);
      if (found) return found;
    }
    return participants.find((p) => p.isSpeaking) ?? participants[0] ?? null;
  }, [participants, pinnedId]);

  const selfParticipant = useMemo(
    () => participants.find((p) => p.id === selfId) ?? null,
    [participants, selfId],
  );

  const gridColumnClass = useMemo(() => {
    if (participants.length <= 1) return 'grid-cols-1 md:grid-cols-2';
    if (participants.length === 2) return 'grid-cols-1 md:grid-cols-2';
    if (participants.length <= 4) return 'grid-cols-1 sm:grid-cols-2';
    return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
  }, [participants.length]);

  const handleCopyRoomCode = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1500);
  };

  const handleCopyInviteLink = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleOpenDrawerTab = (tab: DrawerTab) => {
    setDrawerOpen(true);
    setDrawerTab(tab);
    if (tab === 'chat') {
      setSeenMessageCount(messages.length);
    }
  };

  const handleToggleChatDock = () => {
    if (drawerOpen && drawerTab === 'chat') {
      setDrawerOpen(false);
    } else {
      handleOpenDrawerTab('chat');
    }
  };

  const handleTogglePeopleDock = () => {
    if (drawerOpen && drawerTab === 'participants') {
      setDrawerOpen(false);
    } else {
      handleOpenDrawerTab('participants');
    }
  };

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setChatInput('');
  };

  const handleTogglePin = (id: string) => {
    setPinnedId((prev) => (prev === id ? null : id));
  };

  const handleReactionClick = (emoji: string) => {
    setReactionsOpen(false);
    onSendReaction(emoji);
  };

  const renderTile = (participant: RoomParticipant, isLarge = false) => {
    const isSelf = participant.id === selfId;
    const isPinned = pinnedId === participant.id;
    const isActiveRing = isPinned || participant.isSpeaking;
    const colSpanClass =
      layoutMode === 'grid' && isPinned && !isLarge && participants.length >= 3
        ? 'lg:col-span-2'
        : '';

    const remoteStream = !isSelf ? remoteStreams.get(participant.id) : undefined;
    const hasRemoteVideoTrack = Boolean(
      remoteStream && remoteStream.getVideoTracks().length > 0 && participant.isCameraOn,
    );

    return (
      <article
        key={participant.id}
        onDoubleClick={() => handleTogglePin(participant.id)}
        className={`anim-tile-enter relative aspect-video rounded-xl overflow-hidden bg-violet-surface flex items-center justify-center group transition-shadow duration-150 ${
          isActiveRing ? 'active-speaker-ring' : 'border border-royal-purple/25'
        } ${colSpanClass} ${isLarge ? 'w-full max-h-[54vh]' : ''}`}
      >
        {isSelf && hasLiveVideo ? (
          <LocalVideo stream={localStream} muted mirrored blur={blurOn} />
        ) : !isSelf && remoteStream ? (
          <>
            <RemoteVideo stream={remoteStream} isCameraOn={hasRemoteVideoTrack} />
            {!hasRemoteVideoTrack && (
              <div className="absolute inset-0 bg-midnight-elevated flex flex-col items-center justify-center gap-3">
                <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-royal-purple/50 shadow-lg">
                  <ParticipantImage
                    src=""
                    alt={participant.name}
                    initials={participant.initials}
                    fallbackGradient={participant.gradientClass}
                    fallbackTextClassName="text-headline-md"
                  />
                </div>
                {!participant.isCameraOn && (
                  <span className="font-label text-label-sm text-lavender-gray flex items-center gap-1.5">
                    <VideoOff className="w-3.5 h-3.5" aria-hidden="true" />
                    Camera Off
                  </span>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="w-full h-full bg-midnight-elevated flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-royal-purple/50 shadow-lg">
              <ParticipantImage
                src=""
                alt={participant.name}
                initials={participant.initials}
                fallbackGradient={participant.gradientClass}
                fallbackTextClassName="text-headline-md"
              />
            </div>
            {isSelf && cameraError ? (
              <div className="flex flex-col items-center gap-2 max-w-xs">
                <span className="font-label text-label-sm text-lavender-gray">{cameraError}</span>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {onRetryCamera && (
                    <button
                      type="button"
                      onClick={() => void onRetryCamera()}
                      className="px-3.5 py-1 rounded-full bg-electric-violet text-on-primary font-label text-label-sm hover:opacity-90 transition-opacity"
                    >
                      Enable Camera
                    </button>
                  )}
                  <a
                    href={inviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-violet-surface-high text-soft-lilac font-label text-label-sm hover:text-milk-white transition-colors"
                  >
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    <span>Open Tab</span>
                  </a>
                </div>
              </div>
            ) : !participant.isCameraOn ? (
              <span className="font-label text-label-sm text-lavender-gray flex items-center gap-1.5">
                <VideoOff className="w-3.5 h-3.5" aria-hidden="true" />
                Camera Off
              </span>
            ) : null}
          </div>
        )}

        {/* Scrim for contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-midnight-base/80 via-transparent to-transparent pointer-events-none" />

        {/* Raised Hand Badge */}
        {participant.isHandRaised && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-warning text-on-warning font-label font-medium text-label-sm flex items-center gap-1 shadow-md anim-toast-enter">
            <Hand className="w-3.5 h-3.5 anim-hand-wave" aria-hidden="true" />
            <span>Hand Raised</span>
          </div>
        )}

        {/* Sharing screen pill */}
        {participant.isSharing && !participant.isHandRaised && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-electric-violet/90 text-on-primary font-label font-medium text-label-sm flex items-center gap-1 shadow-md">
            <Presentation className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sharing</span>
          </div>
        )}

        {/* Pin Button */}
        <button
          type="button"
          onClick={() => handleTogglePin(participant.id)}
          aria-label={isPinned ? `Unpin ${participant.name}` : `Pin ${participant.name}`}
          aria-pressed={isPinned}
          className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
            isPinned
              ? 'bg-electric-violet text-on-primary opacity-100'
              : 'bg-midnight-base/70 text-milk-white opacity-0 group-hover:opacity-100 hover:bg-electric-violet/80'
          }`}
        >
          <Pin className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {/* Bottom Metadata Row */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-midnight-base/80 backdrop-blur-sm max-w-[80%]">
            <span className="font-label text-label-sm text-milk-white truncate">
              {isSelf ? `${participant.name} (You)` : participant.name}
            </span>
            {participant.isHost && (
              <span className="px-1.5 py-0.5 rounded-full bg-electric-violet/40 text-soft-lilac font-label text-label-sm whitespace-nowrap shrink-0">
                Host
              </span>
            )}
          </div>

          {participant.isSpeaking && !participant.isMuted ? (
            <span
              className="px-2 py-1 rounded-full bg-electric-violet/85 flex items-end gap-0.5 h-6 shrink-0"
              aria-label="Speaking"
            >
              <span className="w-0.5 h-2.5 bg-milk-white rounded-full eq-bar-1" />
              <span className="w-0.5 h-3.5 bg-milk-white rounded-full eq-bar-2" />
              <span className="w-0.5 h-2.5 bg-milk-white rounded-full eq-bar-3" />
            </span>
          ) : participant.isMuted ? (
            <span
              className="w-7 h-7 rounded-full bg-crimson-end/90 flex items-center justify-center text-on-crimson shrink-0"
              aria-label="Muted"
            >
              <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          ) : (
            <span
              className="w-7 h-7 rounded-full bg-midnight-base/80 flex items-center justify-center text-milk-white shrink-0"
              aria-label="Microphone on"
            >
              <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-convomax-room flex flex-col relative overflow-x-hidden">
      {/* Subtle Ambient Aurora Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 left-1/4 w-[26rem] h-[26rem] rounded-full bg-electric-violet/18 blur-3xl aurora-orb-a"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-36 right-1/4 w-[24rem] h-[24rem] rounded-full bg-royal-purple/14 blur-3xl aurora-orb-b"
      />

      {/* Slim & Transparent Top Bar */}
      <header className="relative z-20 px-gutter-md sm:px-gutter-lg py-3 flex flex-wrap items-center justify-between gap-gutter-sm anim-fade-down">
        <div className="flex items-center gap-gutter-sm sm:gap-gutter-md">
          <BrandMark size="sm" textClassName="text-title-md" />

          <button
            type="button"
            onClick={handleCopyRoomCode}
            title="Copy invite link"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-panel text-soft-lilac font-label text-label-sm hover:border-lavender-glow transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow"
          >
            <span className="tabular-nums">{copiedCode ? 'Copied!' : roomCode}</span>
            {copiedCode ? (
              <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-surface/80 border border-royal-purple/20 shrink-0">
            <span
              className={`w-2 h-2 rounded-full ${
                connectionState === 'connected' ? 'bg-crimson-end' : 'bg-warning'
              }`}
              aria-hidden="true"
            />
            <span className="font-label text-label-sm text-milk-white tabular-nums">
              {connectionState === 'reconnecting'
                ? 'Reconnecting'
                : formatTimer(elapsedSeconds)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm">
          {/* Connection Quality */}
          <div
            className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-surface/70 border border-royal-purple/20 shrink-0"
            title={
              connectionState === 'connected'
                ? 'Connected to room'
                : 'Connecting to room...'
            }
          >
            <span className="flex items-end gap-0.5 h-3" aria-hidden="true">
              <span
                className={`w-1 h-1.5 rounded-full ${
                  connectionState === 'connected' ? 'bg-success' : 'bg-warning'
                }`}
              />
              <span
                className={`w-1 h-2 rounded-full ${
                  connectionState === 'connected' ? 'bg-success' : 'bg-lavender-gray/40'
                }`}
              />
              <span
                className={`w-1 h-3 rounded-full ${
                  connectionState === 'connected' ? 'bg-success' : 'bg-lavender-gray/40'
                }`}
              />
            </span>
            <span className="font-label text-label-sm text-lavender-gray">HD</span>
          </div>

          {/* Layout Switcher */}
          <div className="flex items-center p-1 rounded-full glass-panel shrink-0">
            <button
              type="button"
              onClick={() => setLayoutMode('grid')}
              aria-pressed={layoutMode === 'grid'}
              className={`px-3 py-1 rounded-full font-label text-label-sm transition-colors duration-150 whitespace-nowrap ${
                layoutMode === 'grid'
                  ? 'bg-electric-violet text-on-primary'
                  : 'text-lavender-gray hover:text-milk-white'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('spotlight')}
              aria-pressed={layoutMode === 'spotlight'}
              className={`px-3 py-1 rounded-full font-label text-label-sm transition-colors duration-150 whitespace-nowrap ${
                layoutMode === 'spotlight'
                  ? 'bg-electric-violet text-on-primary'
                  : 'text-lavender-gray hover:text-milk-white'
              }`}
            >
              Spotlight
            </button>
          </div>
        </div>
      </header>

      {/* Main Stage + Collapsible Right Drawer */}
      <div className="flex-1 flex gap-gutter-md px-gutter-md sm:px-gutter-lg pb-24 min-h-0">
        {/* Video Stage */}
        <main className="flex-1 flex flex-col gap-gutter-md justify-center min-w-0">
          {/* Screen Share Presentation Banner */}
          {isSharing && (
            <section className="rounded-xl glass-panel p-gutter-md flex flex-col gap-gutter-sm border border-lavender-glow/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Presentation className="w-4 h-4 text-lavender-glow shrink-0" aria-hidden="true" />
                  <span className="font-label text-label-md text-milk-white truncate">
                    {screenStream
                      ? 'You are sharing your screen'
                      : 'You are sharing your screen — Q1_Design_Tokens.fig'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onToggleScreenShare}
                  className="px-3 py-1 rounded-full bg-crimson-end text-on-crimson font-label text-label-sm hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                >
                  Stop Sharing
                </button>
              </div>

              {screenStream ? (
                <div className="aspect-video max-h-[380px] w-full rounded-lg bg-midnight-base border border-royal-purple/25 overflow-hidden">
                  <video
                    ref={screenVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="aspect-video max-h-[380px] w-full rounded-lg bg-midnight-base border border-royal-purple/25 p-gutter-md sm:p-gutter-lg flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-title font-semibold text-title-md sm:text-title-lg text-soft-lilac">
                      ConvoMax Design System v2.4
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-electric-violet/30 text-lavender-glow font-label text-label-sm whitespace-nowrap">
                      Live Canvas
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm sm:gap-gutter-md my-auto">
                    <div className="p-gutter-md rounded-lg bg-violet-surface border border-royal-purple/25">
                      <p className="font-label text-label-sm text-lavender-gray">Background</p>
                      <p className="font-title font-semibold text-title-md text-milk-white mt-0.5">
                        Midnight Violet
                      </p>
                    </div>
                    <div className="p-gutter-md rounded-lg bg-violet-surface border border-royal-purple/25">
                      <p className="font-label text-label-sm text-lavender-gray">Accent</p>
                      <p className="font-title font-semibold text-title-md text-lavender-glow mt-0.5">
                        Electric Purple
                      </p>
                    </div>
                    <div className="p-gutter-md rounded-lg bg-violet-surface border border-royal-purple/25">
                      <p className="font-label text-label-sm text-lavender-gray">Typography</p>
                      <p className="font-title font-semibold text-title-md text-milk-white mt-0.5">
                        Poppins
                      </p>
                    </div>
                  </div>
                  <p className="font-body text-body-md text-lavender-gray">
                    Shared by {selfParticipant?.name ?? 'You'} • 1080p 60fps
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Responsive Participant Grid / Spotlight */}
          {participants.length === 0 ? (
            <div className="rounded-xl glass-panel p-gutter-xl text-center flex flex-col items-center gap-3">
              <p className="font-title font-semibold text-title-lg text-milk-white">
                {connectionState === 'reconnecting'
                  ? 'Reconnecting to meeting room...'
                  : 'Joining meeting room...'}
              </p>
              <p className="font-body text-body-md text-lavender-gray">
                Establishing your live connection to {roomCode}
              </p>
            </div>
          ) : layoutMode === 'grid' || participants.length === 1 ? (
            <div className={`grid ${gridColumnClass} gap-gutter-md`}>
              {participants.map((participant) => renderTile(participant))}

              {/* Invite card when solo in the room */}
              {participants.length === 1 && (
                <article className="aspect-video rounded-xl glass-panel p-gutter-lg flex flex-col items-center justify-center text-center gap-gutter-md border border-royal-purple/30">
                  <div className="flex flex-col gap-1">
                    <h2 className="font-headline font-semibold text-title-lg text-milk-white">
                      You're the first one here
                    </h2>
                    <p className="font-body text-body-md text-lavender-gray max-w-xs">
                      Share room <span className="text-soft-lilac tabular-nums">{roomCode}</span> to
                      start a live video call.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-gutter-sm">
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-br from-electric-violet to-royal-purple text-on-primary font-label font-medium text-label-md hover:opacity-95 transition-opacity whitespace-nowrap"
                    >
                      {copiedInvite ? (
                        <>
                          <Check className="w-4 h-4" aria-hidden="true" />
                          <span>Link Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" aria-hidden="true" />
                          <span>Copy Invite Link</span>
                        </>
                      )}
                    </button>
                    <a
                      href={`/?room=${encodeURIComponent(roomCode)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-violet-surface-high text-soft-lilac font-label font-medium text-label-md hover:text-milk-white transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      <span>Open Second Tab</span>
                    </a>
                  </div>
                </article>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              {spotlightParticipant && renderTile(spotlightParticipant, true)}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-gutter-sm">
                {participants
                  .filter((p) => p.id !== spotlightParticipant?.id)
                  .map((participant) => renderTile(participant))}
              </div>
            </div>
          )}
        </main>

        {/* Mobile Drawer Backdrop */}
        {drawerOpen && (
          <div
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 bg-midnight-base/60 backdrop-blur-xs z-30 lg:hidden"
          />
        )}

        {/* Collapsible Side Drawer (Chat & Participants) */}
        {drawerOpen && (
          <aside className="anim-drawer-enter fixed right-3 top-16 bottom-24 z-40 w-[calc(100vw-24px)] max-w-sm lg:static lg:z-auto lg:w-80 xl:w-96 rounded-xl glass-panel flex flex-col overflow-hidden shrink-0 shadow-2xl">
            {/* Drawer Header & Tabs */}
            <div className="p-gutter-md border-b border-royal-purple/25 flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-1 p-1 rounded-full bg-violet-surface/90 flex-1">
                <button
                  type="button"
                  onClick={() => handleOpenDrawerTab('chat')}
                  className={`flex-1 py-1.5 rounded-full font-label font-medium text-label-md transition-colors duration-150 whitespace-nowrap ${
                    drawerTab === 'chat'
                      ? 'bg-electric-violet text-on-primary'
                      : 'text-lavender-gray hover:text-milk-white'
                  }`}
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenDrawerTab('participants')}
                  className={`flex-1 py-1.5 rounded-full font-label font-medium text-label-md transition-colors duration-150 whitespace-nowrap tabular-nums ${
                    drawerTab === 'participants'
                      ? 'bg-electric-violet text-on-primary'
                      : 'text-lavender-gray hover:text-milk-white'
                  }`}
                >
                  Participants ({participants.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close panel"
                className="w-8 h-8 rounded-full bg-violet-surface-high text-lavender-gray hover:text-milk-white flex items-center justify-center shrink-0 transition-colors duration-150"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Chat Tab Panel */}
            {drawerTab === 'chat' ? (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-gutter-md flex flex-col gap-gutter-md convomax-scroll">
                  {messages.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 py-8">
                      <p className="font-label text-label-md text-soft-lilac">No messages yet</p>
                      <p className="font-body text-label-sm text-lavender-gray">
                        Messages are synced live to everyone in the room.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isSelf = msg.senderId === selfId;
                      return (
                        <div
                          key={msg.id}
                          className={`anim-msg-enter flex flex-col gap-1 ${isSelf ? 'items-end' : 'items-start'}`}
                        >
                          <div className="flex items-center gap-2">
                            {isSelf ? (
                              <>
                                <span className="font-body text-label-sm text-lavender-gray tabular-nums">
                                  {formatMessageTime(msg.timestamp)}
                                </span>
                                <span className="font-label text-label-sm text-lavender-glow">
                                  You
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="font-label text-label-sm text-soft-lilac">
                                  {msg.senderName}
                                </span>
                                <span className="font-body text-label-sm text-lavender-gray tabular-nums">
                                  {formatMessageTime(msg.timestamp)}
                                </span>
                              </>
                            )}
                          </div>
                          <div
                            className={`px-3.5 py-2.5 rounded-lg font-body text-body-md max-w-[90%] break-words ${
                              isSelf
                                ? 'bg-electric-violet text-on-primary'
                                : 'bg-violet-surface/90 border border-royal-purple/20 text-milk-white'
                            }`}
                          >
                            {msg.text}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="p-gutter-md border-t border-royal-purple/25 flex items-center gap-gutter-sm"
                >
                  <input
                    type="text"
                    maxLength={1000}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send a message..."
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-full bg-violet-surface/90 border border-royal-purple/30 text-milk-white placeholder-lavender-gray font-body text-body-md focus:outline-none focus:border-lavender-glow focus-visible:ring-2 focus-visible:ring-lavender-glow"
                  />
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="w-10 h-10 rounded-full bg-gradient-to-br from-electric-violet via-electric-violet to-royal-purple text-on-primary flex items-center justify-center shrink-0 hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            ) : (
              /* Participants Tab Panel */
              <div className="flex-1 flex flex-col min-h-0 p-gutter-md gap-gutter-md">
                <div className="relative flex items-center">
                  <Search
                    className="w-4 h-4 absolute left-3 text-lavender-gray pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search attendees..."
                    className="w-full pl-9 pr-3 py-2 rounded-full bg-violet-surface/90 border border-royal-purple/30 text-milk-white placeholder-lavender-gray font-body text-body-md focus:outline-none focus:border-lavender-glow focus-visible:ring-2 focus-visible:ring-lavender-glow"
                  />
                </div>

                {filteredParticipants.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 py-8">
                    <p className="font-label text-label-md text-soft-lilac">No attendees found</p>
                    <p className="font-body text-label-sm text-lavender-gray">
                      No match for "{searchQuery}"
                    </p>
                  </div>
                ) : (
                  <ul className="flex-1 overflow-y-auto flex flex-col gap-gutter-sm convomax-scroll">
                    {filteredParticipants.map((p) => {
                      const isSelf = p.id === selfId;
                      const isPinned = pinnedId === p.id;
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            onClick={() => handleTogglePin(p.id)}
                            className={`w-full flex items-center justify-between p-2 rounded-lg transition-colors duration-150 text-left ${
                              isPinned
                                ? 'bg-electric-violet/30 border border-lavender-glow/40'
                                : 'bg-violet-surface/60 border border-transparent hover:bg-violet-surface-high/70'
                            }`}
                          >
                            <div className="flex items-center gap-gutter-sm min-w-0">
                              <div className="w-8 h-8 rounded-full overflow-hidden shrink-0">
                                <ParticipantImage
                                  src=""
                                  alt={p.name}
                                  initials={p.initials}
                                  fallbackGradient={p.gradientClass}
                                  fallbackTextClassName="text-label-sm"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-label text-label-md text-milk-white truncate">
                                  {isSelf ? `${p.name} (You)` : p.name}
                                </p>
                                {p.isHost ? (
                                  <span className="font-label text-label-sm text-lavender-glow">
                                    Host
                                  </span>
                                ) : p.isSpeaking ? (
                                  <span className="font-label text-label-sm text-success">
                                    Speaking
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 text-lavender-gray shrink-0">
                              {p.isHandRaised && (
                                <Hand className="w-3.5 h-3.5 text-warning" aria-label="Hand raised" />
                              )}
                              {p.isMuted ? (
                                <MicOff
                                  className="w-3.5 h-3.5 text-crimson-end"
                                  aria-label="Muted"
                                />
                              ) : (
                                <Mic
                                  className={`w-3.5 h-3.5 ${
                                    p.isSpeaking ? 'text-lavender-glow' : ''
                                  }`}
                                  aria-label="Microphone on"
                                />
                              )}
                              {p.isCameraOn ? (
                                <Video className="w-3.5 h-3.5" aria-label="Camera on" />
                              ) : (
                                <VideoOff
                                  className="w-3.5 h-3.5 text-crimson-end"
                                  aria-label="Camera off"
                                />
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Floating Reactions Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-24 left-1/2 -translate-x-1/2 z-40 w-48 h-64 overflow-visible"
      >
        {incomingReactions.map((r) => (
          <span
            key={r.id}
            style={{ left: `${r.leftPx}px` }}
            className="reaction-float absolute bottom-0 text-headline-lg select-none"
          >
            {r.emoji}
          </span>
        ))}
      </div>

      {/* Popovers + Floating Bottom Control Dock */}
      <div ref={popoversRef}>
        {/* Reactions Popup */}
        {reactionsOpen && (
          <div className="anim-popover-enter fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-3 py-2 rounded-full glass-panel shadow-2xl flex items-center gap-2">
            {ALLOWED_REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleReactionClick(emoji)}
                aria-label={`Send reaction ${emoji}`}
                className="w-9 h-9 rounded-full hover:bg-violet-surface-high text-title-lg transition-transform hover:scale-125 active:scale-95 flex items-center justify-center"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* More Settings Popover */}
        {settingsOpen && (
          <div className="anim-popover-enter fixed bottom-24 left-1/2 -translate-x-1/2 z-50 w-72 p-gutter-md rounded-xl glass-panel shadow-2xl flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <p className="font-title font-semibold text-title-md text-milk-white">
                Meeting Settings
              </p>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="w-7 h-7 rounded-full hover:bg-violet-surface-high flex items-center justify-center text-lavender-gray hover:text-milk-white"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-soft-lilac">Audio Input</span>
              <select
                value={selectedMic}
                onChange={(e) => onSelectMic(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-violet-surface border border-royal-purple/30 text-milk-white font-body text-label-md focus:outline-none focus:border-lavender-glow"
              >
                {microphones.map((m) => (
                  <option key={m.deviceId} value={m.deviceId} className="bg-midnight-elevated">
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-soft-lilac">Camera</span>
              <select
                value={selectedCamera}
                onChange={(e) => onSelectCamera(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-violet-surface border border-royal-purple/30 text-milk-white font-body text-label-md focus:outline-none focus:border-lavender-glow"
              >
                {cameras.map((c) => (
                  <option key={c.deviceId} value={c.deviceId} className="bg-midnight-elevated">
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={onToggleBlur}
              className={`mt-1 px-3 py-2 rounded-lg font-label text-label-md transition-colors duration-150 ${
                blurOn
                  ? 'bg-electric-violet text-on-primary'
                  : 'bg-violet-surface-high text-soft-lilac hover:bg-electric-violet hover:text-on-primary'
              }`}
            >
              {blurOn ? 'Virtual Background: On' : 'Toggle Virtual Background'}
            </button>
          </div>
        )}

        {/* Floating Bottom Control Dock (Centered Pill) */}
        <footer className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-[95vw]">
          <nav
            aria-label="Meeting controls"
            className="px-3 sm:px-4 py-2.5 rounded-full glass-panel shadow-2xl flex items-center gap-1.5 sm:gap-2.5"
          >
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
              aria-pressed={!micOn}
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                micOn
                  ? 'bg-violet-surface-high/90 border-royal-purple/25 text-milk-white hover:bg-electric-violet/40'
                  : 'bg-crimson-end border-crimson-end text-on-crimson hover:opacity-90'
              }`}
            >
              {micOn ? (
                <Mic className="w-4 h-4" aria-hidden="true" />
              ) : (
                <MicOff className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleCam}
              aria-label={camOn ? 'Turn off camera' : 'Turn on camera'}
              aria-pressed={!camOn}
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                camOn
                  ? 'bg-violet-surface-high/90 border-royal-purple/25 text-milk-white hover:bg-electric-violet/40'
                  : 'bg-crimson-end border-crimson-end text-on-crimson hover:opacity-90'
              }`}
            >
              {camOn ? (
                <Video className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VideoOff className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleScreenShare}
              aria-label={isSharing ? 'Stop sharing screen' : 'Share screen'}
              aria-pressed={isSharing}
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                isSharing
                  ? 'bg-electric-violet border-lavender-glow/50 text-on-primary'
                  : 'bg-violet-surface-high/90 border-royal-purple/25 text-milk-white hover:bg-electric-violet/40'
              }`}
            >
              <Presentation className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onToggleHand}
              aria-label={handRaised ? 'Lower hand' : 'Raise hand'}
              aria-pressed={handRaised}
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                handRaised
                  ? 'bg-warning border-warning text-on-warning'
                  : 'bg-violet-surface-high/90 border-royal-purple/25 text-milk-white hover:bg-electric-violet/40'
              }`}
            >
              <Hand className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setReactionsOpen((prev) => !prev);
              }}
              aria-label="Send reaction"
              aria-expanded={reactionsOpen}
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                reactionsOpen
                  ? 'bg-electric-violet border-lavender-glow/50 text-on-primary'
                  : 'bg-violet-surface-high/90 border-royal-purple/25 text-milk-white hover:bg-electric-violet/40'
              }`}
            >
              <Smile className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleToggleChatDock}
              aria-label="Toggle chat"
              aria-pressed={drawerOpen && drawerTab === 'chat'}
              className={`relative w-11 h-11 rounded-full border flex items-center justify-center transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                drawerOpen && drawerTab === 'chat'
                  ? 'bg-electric-violet border-lavender-glow/40 text-on-primary'
                  : 'bg-violet-surface-high/90 border-royal-purple/25 text-milk-white hover:bg-electric-violet/40'
              }`}
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-lavender-glow text-midnight-base font-label font-semibold text-label-sm flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleTogglePeopleDock}
              aria-label="Toggle participants"
              aria-pressed={drawerOpen && drawerTab === 'participants'}
              className={`hidden sm:flex w-11 h-11 rounded-full border items-center justify-center transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                drawerOpen && drawerTab === 'participants'
                  ? 'bg-electric-violet border-lavender-glow/40 text-on-primary'
                  : 'bg-violet-surface-high/90 border-royal-purple/25 text-milk-white hover:bg-electric-violet/40'
              }`}
            >
              <Users className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setReactionsOpen(false);
                setSettingsOpen((prev) => !prev);
              }}
              aria-label="More settings"
              aria-expanded={settingsOpen}
              className={`hidden sm:flex w-11 h-11 rounded-full border items-center justify-center transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                settingsOpen
                  ? 'bg-electric-violet border-lavender-glow/40 text-on-primary'
                  : 'bg-violet-surface-high/90 border-royal-purple/25 text-milk-white hover:bg-electric-violet/40'
              }`}
            >
              <MoreVertical className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onLeave}
              className="ml-1 px-4 h-11 rounded-full bg-crimson-end text-on-crimson font-label font-semibold text-label-lg flex items-center gap-1.5 hover:opacity-90 transition-opacity shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-crimson-end"
            >
              <PhoneOff className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Leave</span>
            </button>
          </nav>
        </footer>
      </div>
    </div>
  );
}
