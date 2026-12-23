import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  isValidRoomCode,
  type MeetingSessionRecord,
  type ReactionBroadcastPayload,
  type RoomSummary,
} from '../shared/protocol';
import { type AppView, type FloatingReaction } from './types/meeting';
import { DEFAULT_ROOM_CODE, DEFAULT_ROOM_TITLE } from './data/mockMeeting';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import { useMediaDevices } from './hooks/useMediaDevices';
import { useRoomConnection } from './hooks/useRoomConnection';
import { PreJoinLobby } from './components/PreJoinLobby';
import { ActiveMeetingRoom } from './components/ActiveMeetingRoom';
import { SessionHistoryModal } from './components/SessionHistoryModal';

function getInitialRoomCode(): string {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room')?.trim().toLowerCase() ?? '';
  if (raw && isValidRoomCode(raw)) {
    return raw;
  }
  return DEFAULT_ROOM_CODE;
}

function createParticipantId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `u-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [view, setView] = useState<AppView>('lobby');
  const [roomCode, setRoomCode] = useState<string>(getInitialRoomCode);
  const [roomTitle, setRoomTitle] = useState<string>(DEFAULT_ROOM_TITLE);
  const [lobbyParticipantCount, setLobbyParticipantCount] = useState<number>(0);

  const participantIdRef = useRef<string>(createParticipantId());

  const [displayName, setDisplayName] = useState('Maya Chen');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [blurOn, setBlurOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [lobbyToast, setLobbyToast] = useState<string | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sessions, setSessions] = useState<MeetingSessionRecord[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [activeDbSessionId, setActiveDbSessionId] = useState<number | null>(null);
  const activeDbSessionIdRef = useRef<number | null>(null);
  activeDbSessionIdRef.current = activeDbSessionId;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthLoading(false);
      if (user?.displayName) {
        setDisplayName((prev) => (prev === 'Maya Chen' ? user.displayName! : prev));
      }
      if (!user) {
        setSessions([]);
        setSessionsError(null);
      }
    });
    return () => unsubscribe();
  }, []);

  const media = useMediaDevices(true, micOn, camOn);

  // Sync URL query param when roomCode changes
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomCode);
    window.history.replaceState({}, '', url.toString());
  }, [roomCode]);

  // Poll room metadata from backend while in Pre-Join Lobby
  useEffect(() => {
    if (view !== 'lobby') return;

    let cancelled = false;

    const fetchSummary = async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`);
        if (!res.ok) return;
        const data = (await res.json()) as RoomSummary;
        if (!cancelled) {
          setRoomTitle(data.title);
          setLobbyParticipantCount(data.participantCount);
        }
      } catch {
        // Keep current summary if network temporarily unavailable
      }
    };

    void fetchSummary();
    const timer = setInterval(fetchSummary, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [view, roomCode]);

  const handleIncomingReaction = useCallback((reaction: ReactionBroadcastPayload) => {
    const leftPx = 20 + Math.random() * 120;
    setFloatingReactions((prev) => [
      ...prev,
      { id: reaction.id, emoji: reaction.emoji, leftPx },
    ]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== reaction.id));
    }, 1850);
  }, []);

  const handleRoomError = useCallback((message: string) => {
    setLobbyToast(message);
  }, []);

  const room = useRoomConnection({
    active: view === 'room',
    roomCode,
    roomTitle,
    participantId: participantIdRef.current,
    displayName: displayName.trim() || 'Guest',
    micOn,
    camOn,
    handRaised,
    isSharing,
    localStream: media.stream,
    screenStream,
    onReaction: handleIncomingReaction,
    onError: handleRoomError,
  });

  // Broadcast live speaking detection to room peers
  useEffect(() => {
    if (view === 'room') {
      room.sendSpeakingStatus(media.isSpeaking);
    }
  }, [view, media.isSpeaking, room.sendSpeakingStatus]);

  // Bind active database session ID to WebSocket so abrupt tab close records endedAt
  useEffect(() => {
    if (view !== 'room' || room.connectionState !== 'connected') return;
    if (!authUser || activeDbSessionId === null) return;
    let cancelled = false;
    void authUser
      .getIdToken()
      .then((token) => {
        if (!cancelled) {
          room.sendSessionBind(activeDbSessionId, token);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [view, room.connectionState, authUser, activeDbSessionId, room.sendSessionBind]);

  const loadSessions = useCallback(async () => {
    if (!auth.currentUser) return;
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const res = await authFetch('/api/sessions');
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || 'Could not load session history.');
      }
      const data = (await res.json()) as { sessions?: MeetingSessionRecord[] };
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : 'Could not load session history.');
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  const handleOpenHistory = useCallback(() => {
    setHistoryOpen(true);
    if (auth.currentUser) {
      void loadSessions();
    }
  }, [loadSessions]);

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      setLobbyToast('Signed in successfully');
      if (historyOpen) {
        void loadSessions();
      }
    } catch {
      setLobbyToast('Sign-in was cancelled or failed.');
    }
  }, [historyOpen, loadSessions]);

  const handleSignOut = useCallback(async () => {
    try {
      await logOut();
      setActiveDbSessionId(null);
      setLobbyToast('Signed out');
    } catch {
      setLobbyToast('Could not sign out. Try again.');
    }
  }, []);

  const handleDeleteSession = useCallback(async (id: number) => {
    try {
      const res = await authFetch(`/api/sessions/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        throw new Error('Could not delete session record.');
      }
      setSessions((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setSessionsError('Could not remove that session record.');
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    setScreenStream((prev) => {
      if (prev) {
        prev.getTracks().forEach((t) => t.stop());
      }
      return null;
    });
    setIsSharing(false);
  }, []);

  const handleToggleScreenShare = useCallback(async () => {
    if (isSharing) {
      stopScreenShare();
      return;
    }

    if (navigator.mediaDevices?.getDisplayMedia) {
      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
        });
        const track = displayStream.getVideoTracks()[0];
        if (track) {
          track.addEventListener('ended', () => {
            setScreenStream(null);
            setIsSharing(false);
          });
        }
        setScreenStream(displayStream);
        setIsSharing(true);
        return;
      } catch {
        // Fallback to presentation preview canvas if display capture is unavailable or cancelled
      }
    }

    setScreenStream(null);
    setIsSharing(true);
  }, [isSharing, stopScreenShare]);

  const handleCreateRoom = useCallback(async (title?: string) => {
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: title ?? 'Team Meeting' }),
    });
    if (!res.ok) {
      throw new Error('Failed to create room');
    }
    const created = (await res.json()) as RoomSummary;
    setRoomCode(created.roomCode);
    setRoomTitle(created.title);
    setLobbyParticipantCount(created.participantCount);
  }, []);

  const handleSwitchRoomCode = useCallback((nextCode: string) => {
    setRoomCode(nextCode);
  }, []);

  const handleJoin = useCallback(() => {
    setView('room');
    if (auth.currentUser) {
      void authFetch('/api/sessions/start', {
        method: 'POST',
        body: JSON.stringify({ roomCode, title: roomTitle }),
      })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as { session?: MeetingSessionRecord };
          if (data.session?.id) {
            setActiveDbSessionId(data.session.id);
          }
        })
        .catch(() => {});
    }
  }, [roomCode, roomTitle]);

  const handleToggleCam = useCallback(() => {
    const hasTrack = Boolean(
      media.stream?.getVideoTracks().some((t) => t.readyState === 'live'),
    );
    if (!hasTrack) {
      setCamOn(true);
      void media.retryCamera();
      return;
    }
    setCamOn((prev) => !prev);
  }, [media]);

  const handleRetryCamera = useCallback(async () => {
    setCamOn(true);
    await media.retryCamera();
  }, [media]);

  const handleLeave = useCallback(() => {
    const endingSessionId = activeDbSessionIdRef.current;
    if (endingSessionId !== null && auth.currentUser) {
      setActiveDbSessionId(null);
      void authFetch(`/api/sessions/${endingSessionId}/end`, { method: 'POST' })
        .then(() => {
          if (historyOpen) void loadSessions();
        })
        .catch(() => {});
    }
    stopScreenShare();
    setHandRaised(false);
    setFloatingReactions([]);
    setView('lobby');
    setLobbyToast('You left the meeting');
  }, [historyOpen, loadSessions, stopScreenShare]);

  if (view === 'room') {
    return (
      <ActiveMeetingRoom
        roomCode={roomCode}
        selfId={participantIdRef.current}
        connectionState={room.connectionState}
        startedAt={room.startedAt}
        participants={room.participants}
        remoteStreams={room.remoteStreams}
        messages={room.messages}
        onSendMessage={room.sendChatMessage}
        onSendReaction={room.sendReaction}
        incomingReactions={floatingReactions}
        micOn={micOn}
        onToggleMic={() => setMicOn((prev) => !prev)}
        camOn={camOn}
        onToggleCam={handleToggleCam}
        blurOn={blurOn}
        onToggleBlur={() => setBlurOn((prev) => !prev)}
        handRaised={handRaised}
        onToggleHand={() => setHandRaised((prev) => !prev)}
        isSharing={isSharing}
        onToggleScreenShare={handleToggleScreenShare}
        localStream={media.stream}
        screenStream={screenStream}
        hasLiveVideo={media.hasLiveVideo}
        cameraError={media.cameraError}
        onRetryCamera={handleRetryCamera}
        microphones={media.microphones}
        selectedMic={media.selectedMic}
        onSelectMic={media.setSelectedMic}
        cameras={media.cameras}
        selectedCamera={media.selectedCamera}
        onSelectCamera={media.setSelectedCamera}
        onLeave={handleLeave}
      />
    );
  }

  return (
    <>
      <PreJoinLobby
        roomCode={roomCode}
        roomTitle={roomTitle}
        participantCount={lobbyParticipantCount}
        displayName={displayName}
        onDisplayNameChange={setDisplayName}
        onCreateRoom={handleCreateRoom}
        onSwitchRoomCode={handleSwitchRoomCode}
        micOn={micOn}
        onToggleMic={() => setMicOn((prev) => !prev)}
        camOn={camOn}
        onToggleCam={handleToggleCam}
        blurOn={blurOn}
        onToggleBlur={() => setBlurOn((prev) => !prev)}
        stream={media.stream}
        hasLiveVideo={media.hasLiveVideo}
        permissionStatus={media.permissionStatus}
        cameraError={media.cameraError}
        onRetryCamera={handleRetryCamera}
        audioLevels={media.audioLevels}
        microphones={media.microphones}
        speakers={media.speakers}
        cameras={media.cameras}
        selectedMic={media.selectedMic}
        selectedSpeaker={media.selectedSpeaker}
        selectedCamera={media.selectedCamera}
        onSelectMic={media.setSelectedMic}
        onSelectSpeaker={media.setSelectedSpeaker}
        onSelectCamera={media.setSelectedCamera}
        onJoin={handleJoin}
        externalToast={lobbyToast}
        onClearExternalToast={() => setLobbyToast(null)}
        userEmail={authUser?.email ?? null}
        userDisplayName={authUser?.displayName ?? null}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onOpenHistory={handleOpenHistory}
      />

      <SessionHistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        isSignedIn={Boolean(authUser)}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        sessions={sessions}
        loading={sessionsLoading}
        error={sessionsError}
        onRefresh={() => void loadSessions()}
        onDelete={handleDeleteSession}
      />
    </>
  );
}
