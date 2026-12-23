import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Video,
  VideoOff,
} from 'lucide-react';
import { DeviceOption } from '../types/meeting';
import { computeInitials } from '../../shared/protocol';
import { BrandMark } from './BrandMark';
import { LocalVideo } from './LocalVideo';
import { ParticipantImage } from './ParticipantImage';

interface PreJoinLobbyProps {
  roomCode: string;
  roomTitle: string;
  participantCount: number;
  displayName: string;
  onDisplayNameChange: (name: string) => void;
  onCreateRoom: (title?: string) => Promise<void>;
  onSwitchRoomCode: (code: string) => void;
  micOn: boolean;
  onToggleMic: () => void;
  camOn: boolean;
  onToggleCam: () => void;
  blurOn: boolean;
  onToggleBlur: () => void;
  stream: MediaStream | null;
  hasLiveVideo: boolean;
  permissionStatus: 'idle' | 'granted' | 'denied' | 'unavailable';
  cameraError?: string | null;
  onRetryCamera: () => Promise<void>;
  audioLevels: [number, number, number];
  microphones: DeviceOption[];
  speakers: DeviceOption[];
  cameras: DeviceOption[];
  selectedMic: string;
  selectedSpeaker: string;
  selectedCamera: string;
  onSelectMic: (id: string) => void;
  onSelectSpeaker: (id: string) => void;
  onSelectCamera: (id: string) => void;
  onJoin: () => void;
  externalToast?: string | null;
  onClearExternalToast?: () => void;
  userEmail?: string | null;
  userDisplayName?: string | null;
  authLoading?: boolean;
  onSignIn?: () => Promise<void>;
  onSignOut?: () => Promise<void>;
  onOpenHistory?: () => void;
}

export function PreJoinLobby({
  roomCode,
  roomTitle,
  participantCount,
  displayName,
  onDisplayNameChange,
  onCreateRoom,
  onSwitchRoomCode,
  micOn,
  onToggleMic,
  camOn,
  onToggleCam,
  blurOn,
  onToggleBlur,
  stream,
  hasLiveVideo,
  permissionStatus,
  cameraError,
  onRetryCamera,
  audioLevels,
  microphones,
  speakers,
  cameras,
  selectedMic,
  selectedSpeaker,
  selectedCamera,
  onSelectMic,
  onSelectSpeaker,
  onSelectCamera,
  onJoin,
  externalToast,
  onClearExternalToast,
  userEmail,
  userDisplayName,
  authLoading,
  onSignIn,
  onSignOut,
  onOpenHistory,
}: PreJoinLobbyProps) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [retryingCamera, setRetryingCamera] = useState(false);
  const [roomInputOpen, setRoomInputOpen] = useState(false);
  const [customRoomCode, setCustomRoomCode] = useState(roomCode);
  const [creatingRoom, setCreatingRoom] = useState(false);

  useEffect(() => {
    setCustomRoomCode(roomCode);
  }, [roomCode]);

  useEffect(() => {
    if (externalToast) {
      setToastMessage(externalToast);
      const timer = setTimeout(() => {
        setToastMessage(null);
        onClearExternalToast?.();
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [externalToast, onClearExternalToast]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const handleCopyInviteLink = () => {
    const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
    }
    showToast(`Copied invite link for ${roomCode}`);
  };

  const handleCreateNewRoom = async () => {
    if (creatingRoom) return;
    setCreatingRoom(true);
    try {
      await onCreateRoom();
      setRoomInputOpen(false);
      showToast('Created a new meeting room');
    } catch {
      showToast('Could not create room. Try again.');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleApplyRoomCode = (e: FormEvent) => {
    e.preventDefault();
    const normalized = customRoomCode.trim().toLowerCase();
    if (!/^[a-z0-9-]{3,32}$/.test(normalized)) {
      showToast('Room code: 3-32 letters, numbers, or hyphens');
      return;
    }
    onSwitchRoomCode(normalized);
    setRoomInputOpen(false);
    showToast(`Switched to room ${normalized}`);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isJoining) return;
    const trimmed = displayName.trim() || 'Guest';
    if (!displayName.trim()) {
      onDisplayNameChange(trimmed);
    }
    setIsJoining(true);
    showToast(`Joining room as ${trimmed}...`);
    setTimeout(() => {
      onJoin();
    }, 200);
  };

  const previewStatusText = (() => {
    if (!camOn) return 'Camera is turned off';
    if (cameraError) return cameraError;
    if (permissionStatus === 'denied') return 'Camera permission denied — avatar active';
    return 'Camera preview ready';
  })();

  const handleRetryCameraClick = async () => {
    setRetryingCamera(true);
    try {
      await onRetryCamera();
    } finally {
      setRetryingCamera(false);
    }
  };

  const effectiveName = displayName.trim() || 'Guest';

  return (
    <div className="min-h-screen bg-convomax-canvas flex flex-col relative overflow-hidden">
      {/* Subtle Ambient Aurora Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full bg-electric-violet/25 blur-3xl aurora-orb-a"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -right-24 w-[28rem] h-[28rem] rounded-full bg-royal-purple/20 blur-3xl aurora-orb-b"
      />

      {/* Minimal Header */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-gutter-md sm:px-gutter-lg lg:px-gutter-xl h-16 flex items-center justify-between gap-gutter-md anim-fade-down">
        <a
          href="#lobby"
          onClick={(e) => e.preventDefault()}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow rounded-lg"
        >
          <BrandMark size="md" textClassName="text-title-lg" />
        </a>

        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={handleCreateNewRoom}
            disabled={creatingRoom}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-surface/80 border border-royal-purple/25 text-soft-lilac font-label text-label-md hover:border-lavender-glow/60 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{creatingRoom ? 'Creating...' : 'New Room'}</span>
          </button>

          <button
            type="button"
            onClick={() => setRoomInputOpen((prev) => !prev)}
            onDoubleClick={handleCopyInviteLink}
            title="Click to switch room, double-click to copy invite link"
            className="px-3.5 py-1.5 rounded-full glass-panel font-label text-label-md text-soft-lilac tabular-nums hover:border-lavender-glow/60 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow"
          >
            Room: {roomCode}
          </button>

          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              aria-label="Session history"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-surface/80 border border-royal-purple/25 text-soft-lilac font-label text-label-md hover:border-lavender-glow/60 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow"
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">History</span>
            </button>
          )}

          {!authLoading &&
            (userEmail ? (
              <button
                type="button"
                onClick={() => void onSignOut?.()}
                title={`Signed in as ${userDisplayName || userEmail}. Click to sign out.`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-surface/80 border border-royal-purple/25 text-soft-lilac font-label text-label-md hover:border-lavender-glow/60 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow"
              >
                <span className="hidden lg:inline max-w-[120px] truncate">
                  {userDisplayName || userEmail}
                </span>
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : (
              onSignIn && (
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-electric-violet/90 text-on-primary font-label text-label-md hover:bg-electric-violet transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign In</span>
                </button>
              )
            ))}
        </div>
      </header>

      {/* Optional inline room switcher bar */}
      {roomInputOpen && (
        <div className="max-w-7xl w-full mx-auto px-gutter-md sm:px-gutter-lg lg:px-gutter-xl pb-2">
          <form
            onSubmit={handleApplyRoomCode}
            className="ml-auto max-w-md glass-panel rounded-xl p-3 flex items-center gap-2 shadow-xl"
          >
            <input
              type="text"
              value={customRoomCode}
              onChange={(e) => setCustomRoomCode(e.target.value)}
              placeholder="Enter room code..."
              aria-label="Room code"
              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-violet-surface/90 border border-royal-purple/30 text-milk-white font-body text-body-md focus:outline-none focus:border-lavender-glow"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-electric-violet text-on-primary font-label text-label-md hover:opacity-95 whitespace-nowrap shrink-0"
            >
              Switch
            </button>
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="px-3 py-2 rounded-lg bg-violet-surface-high text-soft-lilac font-label text-label-md hover:text-milk-white whitespace-nowrap shrink-0"
            >
              Copy Link
            </button>
          </form>
        </div>
      )}

      {/* Centered Lobby Content */}
      <main
        id="lobby"
        className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-gutter-md sm:px-gutter-lg lg:px-gutter-xl py-gutter-lg flex items-center"
      >
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          {/* Centered Large Rounded Video Preview */}
          <section className="lg:col-span-7 flex flex-col gap-gutter-md anim-fade-up">
            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-midnight-elevated border border-royal-purple/30 shadow-2xl flex items-center justify-center">
              {hasLiveVideo && (
                <LocalVideo stream={stream} muted mirrored blur={blurOn} />
              )}

              {/* Avatar Fallback */}
              {!hasLiveVideo && (
                <div className="flex flex-col items-center justify-center gap-gutter-md p-gutter-lg text-center max-w-md">
                  <div className="relative">
                    <div
                      className={`w-28 h-28 rounded-full overflow-hidden border-2 border-lavender-glow shadow-xl transition-[filter] duration-200 ${
                        blurOn ? 'ring-4 ring-electric-violet/30' : ''
                      }`}
                    >
                      <ParticipantImage
                        src=""
                        alt={effectiveName}
                        initials={computeInitials(effectiveName)}
                        fallbackGradient="from-electric-violet via-royal-purple to-violet-glass"
                        fallbackTextClassName="text-headline-lg"
                      />
                    </div>
                    <span
                      className={`absolute -bottom-1 -right-1 w-7 h-7 rounded-full border-2 border-midnight-elevated flex items-center justify-center transition-colors duration-150 ${
                        camOn && !cameraError ? 'bg-electric-violet' : 'bg-crimson-end'
                      }`}
                    >
                      {camOn && !cameraError ? (
                        <Video className="w-3.5 h-3.5 text-on-primary" aria-hidden="true" />
                      ) : (
                        <VideoOff className="w-3.5 h-3.5 text-on-crimson" aria-hidden="true" />
                      )}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-lavender-gray">{previewStatusText}</p>
                  {(!camOn || cameraError || permissionStatus === 'denied') && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={handleRetryCameraClick}
                        disabled={retryingCamera}
                        className="px-4 py-1.5 rounded-full bg-electric-violet text-on-primary font-label text-label-sm hover:opacity-90 transition-opacity disabled:opacity-60"
                      >
                        {retryingCamera ? 'Starting Camera...' : 'Enable Camera'}
                      </button>
                      {(cameraError || permissionStatus === 'denied') && (
                        <a
                          href={`/?room=${encodeURIComponent(roomCode)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-1.5 rounded-full bg-violet-surface-high text-soft-lilac font-label text-label-sm hover:text-milk-white transition-colors"
                        >
                          Open in New Tab
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Subtle background blur indicator when video is active */}
              {blurOn && hasLiveVideo && (
                <div className="absolute top-4 right-4 px-3 py-1.5 rounded-full bg-midnight-base/80 border border-lavender-glow/35 text-soft-lilac font-label text-label-sm">
                  Blur On
                </div>
              )}

              {/* Top-left Live Mic Meter */}
              <div className="absolute top-4 left-4 px-3 py-1.5 rounded-full bg-midnight-base/80 border border-royal-purple/25 flex items-center gap-2 backdrop-blur-md">
                <span
                  className={`w-2 h-2 rounded-full transition-colors duration-150 ${
                    micOn ? 'bg-success' : 'bg-crimson-end'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-label text-label-sm text-milk-white whitespace-nowrap">
                  {micOn ? 'Audio Active' : 'Mic Muted'}
                </span>
                <span className="flex items-end gap-0.5 h-3" aria-hidden="true">
                  <span
                    className={`w-0.5 rounded-full transition-all duration-100 ${
                      micOn ? 'bg-lavender-glow' : 'bg-lavender-gray/40'
                    }`}
                    style={{ height: `${Math.round(audioLevels[0] * 12)}px` }}
                  />
                  <span
                    className={`w-0.5 rounded-full transition-all duration-100 ${
                      micOn ? 'bg-lavender-glow' : 'bg-lavender-gray/40'
                    }`}
                    style={{ height: `${Math.round(audioLevels[1] * 12)}px` }}
                  />
                  <span
                    className={`w-0.5 rounded-full transition-all duration-100 ${
                      micOn ? 'bg-lavender-glow' : 'bg-lavender-gray/40'
                    }`}
                    style={{ height: `${Math.round(audioLevels[2] * 12)}px` }}
                  />
                </span>
              </div>

              {/* Overlaid Circular Mic, Camera & Blur Toggles */}
              <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-gutter-md px-4 py-2.5 rounded-full glass-panel shadow-xl">
                <button
                  type="button"
                  onClick={onToggleMic}
                  aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
                  aria-pressed={!micOn}
                  className={`inline-flex items-center justify-center w-12 h-12 rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                    micOn
                      ? 'bg-violet-surface-high/90 border-royal-purple/30 text-milk-white hover:bg-electric-violet'
                      : 'bg-crimson-end border-crimson-end text-on-crimson hover:bg-crimson-end/90'
                  }`}
                >
                  {micOn ? (
                    <Mic className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <MicOff className="w-5 h-5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onToggleCam}
                  aria-label={camOn ? 'Turn off camera' : 'Turn on camera'}
                  aria-pressed={!camOn}
                  className={`inline-flex items-center justify-center w-12 h-12 rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                    camOn
                      ? 'bg-violet-surface-high/90 border-royal-purple/30 text-milk-white hover:bg-electric-violet'
                      : 'bg-crimson-end border-crimson-end text-on-crimson hover:bg-crimson-end/90'
                  }`}
                >
                  {camOn ? (
                    <Video className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <VideoOff className="w-5 h-5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onToggleBlur}
                  aria-label={blurOn ? 'Disable background blur' : 'Enable background blur'}
                  aria-pressed={blurOn}
                  title="Background blur"
                  className={`inline-flex items-center justify-center w-12 h-12 rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow ${
                    blurOn
                      ? 'bg-electric-violet border-lavender-glow/50 text-on-primary'
                      : 'bg-violet-surface-high/90 border-royal-purple/30 text-soft-lilac hover:bg-electric-violet hover:text-on-primary'
                  }`}
                >
                  <Sparkles className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>

          {/* Right-side Glassmorphic Setup Panel */}
          <aside className="lg:col-span-5 anim-fade-up-delay">
            <form
              onSubmit={handleSubmit}
              className="glass-panel rounded-xl p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg shadow-2xl"
            >
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center gap-gutter-sm flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full bg-electric-violet/30 border border-lavender-glow/40 text-soft-lilac font-label text-label-sm whitespace-nowrap tabular-nums">
                    {participantCount} in room
                  </span>
                  <span className="font-label text-label-sm text-lavender-gray">{roomTitle}</span>
                </div>
                <h1 className="font-headline font-semibold text-headline-lg-mobile lg:text-headline-md text-milk-white mt-1">
                  Ready to join?
                </h1>
                <p className="font-body text-body-md text-lavender-gray">
                  Confirm your display name and audio/video devices before entering.
                </p>
              </div>

              {/* Display Name Input */}
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-soft-lilac">Display Name</span>
                <input
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => onDisplayNameChange(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full px-gutter-md py-3 rounded-lg bg-violet-surface/85 border border-royal-purple/30 text-milk-white placeholder-lavender-gray/70 font-body text-body-md focus:outline-none focus:border-lavender-glow focus:ring-1 focus:ring-lavender-glow transition-colors duration-150"
                />
              </label>

              {/* Device Selectors */}
              <div className="flex flex-col gap-gutter-md">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-soft-lilac">Microphone</span>
                  <div className="relative">
                    <select
                      value={selectedMic}
                      onChange={(e) => onSelectMic(e.target.value)}
                      className="w-full appearance-none pl-gutter-md pr-10 py-2.5 rounded-lg bg-violet-surface/85 border border-royal-purple/30 text-milk-white font-body text-body-md focus:outline-none focus:border-lavender-glow focus-visible:ring-2 focus-visible:ring-lavender-glow transition-colors duration-150"
                    >
                      {microphones.map((mic) => (
                        <option key={mic.deviceId} value={mic.deviceId} className="bg-midnight-elevated text-milk-white">
                          {mic.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="w-4 h-4 text-lavender-gray pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-soft-lilac">Speaker</span>
                  <div className="relative">
                    <select
                      value={selectedSpeaker}
                      onChange={(e) => onSelectSpeaker(e.target.value)}
                      className="w-full appearance-none pl-gutter-md pr-10 py-2.5 rounded-lg bg-violet-surface/85 border border-royal-purple/30 text-milk-white font-body text-body-md focus:outline-none focus:border-lavender-glow focus-visible:ring-2 focus-visible:ring-lavender-glow transition-colors duration-150"
                    >
                      {speakers.map((spk) => (
                        <option key={spk.deviceId} value={spk.deviceId} className="bg-midnight-elevated text-milk-white">
                          {spk.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="w-4 h-4 text-lavender-gray pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-soft-lilac">Camera</span>
                  <div className="relative">
                    <select
                      value={selectedCamera}
                      onChange={(e) => onSelectCamera(e.target.value)}
                      className="w-full appearance-none pl-gutter-md pr-10 py-2.5 rounded-lg bg-violet-surface/85 border border-royal-purple/30 text-milk-white font-body text-body-md focus:outline-none focus:border-lavender-glow focus-visible:ring-2 focus-visible:ring-lavender-glow transition-colors duration-150"
                    >
                      {cameras.map((cam) => (
                        <option key={cam.deviceId} value={cam.deviceId} className="bg-midnight-elevated text-milk-white">
                          {cam.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="w-4 h-4 text-lavender-gray pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                  </div>
                </label>
              </div>

              {/* Glowing Join Now CTA */}
              <button
                type="submit"
                disabled={isJoining}
                className="cta-sheen w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3.5 rounded-full bg-gradient-to-br from-electric-violet via-electric-violet to-royal-purple text-on-primary font-label font-semibold text-label-lg cta-glow transition-transform duration-150 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender-glow disabled:opacity-80"
              >
                <span>{isJoining ? 'Joining...' : 'Join Now'}</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
            </form>
          </aside>
        </div>
      </main>

      {/* Status Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-full glass-panel text-milk-white font-label text-label-md shadow-xl flex items-center gap-2 anim-toast-enter"
        >
          <CheckCircle2 className="w-4 h-4 text-lavender-glow shrink-0" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
