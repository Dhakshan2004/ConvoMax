import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type ReactionBroadcastPayload,
  type RoomChatMessage,
  type RoomParticipant,
  type RoomStatePayload,
} from '../../shared/protocol';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface UseRoomConnectionOptions {
  active: boolean;
  roomCode: string;
  roomTitle: string;
  participantId: string;
  displayName: string;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
  isSharing: boolean;
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  onReaction: (reaction: ReactionBroadcastPayload) => void;
  onError?: (message: string) => void;
}

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export function useRoomConnection({
  active,
  roomCode,
  roomTitle,
  participantId,
  displayName,
  micOn,
  camOn,
  handRaised,
  isSharing,
  localStream,
  screenStream,
  onReaction,
  onError,
}: UseRoomConnectionOptions) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [hostId, setHostId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number>(Date.now());
  const [remoteStreams, setRemoteStreams] = useState<Map<string, MediaStream>>(() => new Map());

  const wsRef = useRef<WebSocket | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const isUnmountedRef = useRef(false);

  const localStreamRef = useRef<MediaStream | null>(localStream);
  const screenStreamRef = useRef<MediaStream | null>(screenStream);
  const onReactionRef = useRef(onReaction);
  const onErrorRef = useRef(onError);
  const stateRef = useRef({ displayName, micOn, camOn, handRaised, isSharing, roomTitle });

  localStreamRef.current = localStream;
  screenStreamRef.current = screenStream;
  onReactionRef.current = onReaction;
  onErrorRef.current = onError;
  stateRef.current = { displayName, micOn, camOn, handRaised, isSharing, roomTitle };

  const sendSignal = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const closePeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.close();
      peersRef.current.delete(peerId);
    }
    pendingCandidatesRef.current.delete(peerId);
    setRemoteStreams((prev) => {
      if (!prev.has(peerId)) return prev;
      const next = new Map(prev);
      next.delete(peerId);
      return next;
    });
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const pc of peersRef.current.values()) {
      pc.close();
    }
    peersRef.current.clear();
    pendingCandidatesRef.current.clear();
    setRemoteStreams(new Map());
  }, []);

  const attachLocalTracks = useCallback((pc: RTCPeerConnection) => {
    const activeVideoTrack =
      screenStreamRef.current?.getVideoTracks()[0] ??
      localStreamRef.current?.getVideoTracks()[0] ??
      null;
    const activeAudioTrack = localStreamRef.current?.getAudioTracks()[0] ?? null;

    if (activeAudioTrack) {
      pc.addTrack(activeAudioTrack, localStreamRef.current!);
    }
    if (activeVideoTrack) {
      const parentStream = screenStreamRef.current?.getVideoTracks()[0]
        ? screenStreamRef.current
        : localStreamRef.current;
      pc.addTrack(activeVideoTrack, parentStream!);
    }
  }, []);

  const getOrCreatePeer = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      attachLocalTracks(pc);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: 'webrtc:ice-candidate',
            targetId: peerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setRemoteStreams((prev) => {
            const next = new Map(prev);
            next.set(peerId, stream);
            return next;
          });
        } else if (event.track) {
          setRemoteStreams((prev) => {
            const next = new Map(prev);
            const current = next.get(peerId) ?? new MediaStream();
            if (!current.getTracks().some((t) => t.id === event.track.id)) {
              current.addTrack(event.track);
            }
            next.set(peerId, current);
            return next;
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerId);
        }
      };

      peersRef.current.set(peerId, pc);
      return pc;
    },
    [attachLocalTracks, closePeer, sendSignal],
  );

  const flushPendingCandidates = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingCandidatesRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingCandidatesRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const initiateOffer = useCallback(
    async (peerId: string) => {
      try {
        const pc = getOrCreatePeer(peerId);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        sendSignal({
          type: 'webrtc:offer',
          targetId: peerId,
          sdp: pc.localDescription,
        });
      } catch {
        // Ignore failed negotiation attempt
      }
    },
    [getOrCreatePeer, sendSignal],
  );

  // Main WebSocket connection & auto-reconnect loop
  useEffect(() => {
    if (!active) {
      setConnectionState('idle');
      return;
    }

    isUnmountedRef.current = false;

    const connect = () => {
      if (isUnmountedRef.current) return;
      setConnectionState(reconnectAttemptRef.current === 0 ? 'connecting' : 'reconnecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttemptRef.current = 0;
        setConnectionState('connected');
        const current = stateRef.current;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomCode,
            roomTitle: current.roomTitle,
            participantId,
            displayName: current.displayName,
            micOn: current.micOn,
            camOn: current.camOn,
            handRaised: current.handRaised,
            isSharing: current.isSharing,
          }),
        );
      };

      ws.onmessage = async (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }

        const type = data.type;

        if (type === 'room:state') {
          const payload = data as unknown as RoomStatePayload;
          setParticipants(payload.participants);
          setMessages(payload.messages);
          setHostId(payload.hostId);
          setStartedAt(payload.startedAt);

          // Initiate WebRTC offers to existing peers with lower IDs (prevents offer glare)
          for (const p of payload.participants) {
            if (p.id !== participantId && participantId > p.id) {
              void initiateOffer(p.id);
            }
          }
          return;
        }

        if (type === 'participant:joined') {
          const incoming = data.participant as RoomParticipant;
          if (!incoming) return;
          setParticipants((prev) => {
            if (prev.some((p) => p.id === incoming.id)) {
              return prev.map((p) => (p.id === incoming.id ? incoming : p));
            }
            return [...prev, incoming];
          });
          if (incoming.id !== participantId && participantId > incoming.id) {
            void initiateOffer(incoming.id);
          }
          return;
        }

        if (type === 'participant:updated') {
          const incoming = data.participant as RoomParticipant;
          if (!incoming) return;
          setParticipants((prev) => {
            if (!prev.some((p) => p.id === incoming.id)) return [...prev, incoming];
            return prev.map((p) => (p.id === incoming.id ? incoming : p));
          });
          if (incoming.isHost) {
            setHostId(incoming.id);
          }
          return;
        }

        if (type === 'participant:left') {
          const leftId = String(data.participantId ?? '');
          const nextHostId = (data.hostId as string | null) ?? null;
          setHostId(nextHostId);
          setParticipants((prev) =>
            prev
              .filter((p) => p.id !== leftId)
              .map((p) => ({ ...p, isHost: p.id === nextHostId })),
          );
          if (leftId) closePeer(leftId);
          return;
        }

        if (type === 'chat:message') {
          const message = data.message as RoomChatMessage;
          if (!message) return;
          // Idempotent guard against duplicate delivery
          setMessages((prev) => {
            if (prev.some((m) => m.id === message.id)) return prev;
            return [...prev, message];
          });
          return;
        }

        if (type === 'reaction:broadcast') {
          const reaction = data as unknown as ReactionBroadcastPayload;
          if (reaction.emoji) {
            onReactionRef.current(reaction);
          }
          return;
        }

        if (type === 'webrtc:offer') {
          const fromId = String(data.fromId ?? '');
          const sdp = data.sdp as RTCSessionDescriptionInit;
          if (!fromId || !sdp) return;
          try {
            const pc = getOrCreatePeer(fromId);
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingCandidates(fromId, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal({
              type: 'webrtc:answer',
              targetId: fromId,
              sdp: pc.localDescription,
            });
          } catch {
            // Ignore negotiation race errors
          }
          return;
        }

        if (type === 'webrtc:answer') {
          const fromId = String(data.fromId ?? '');
          const sdp = data.sdp as RTCSessionDescriptionInit;
          if (!fromId || !sdp) return;
          const pc = peersRef.current.get(fromId);
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingCandidates(fromId, pc);
          } catch {
            // Ignore negotiation race errors
          }
          return;
        }

        if (type === 'webrtc:ice-candidate') {
          const fromId = String(data.fromId ?? '');
          const candidate = data.candidate as RTCIceCandidateInit;
          if (!fromId || !candidate) return;
          const pc = peersRef.current.get(fromId);
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {
              // Ignore invalid candidate
            }
          } else {
            const existingQueue = pendingCandidatesRef.current.get(fromId) ?? [];
            existingQueue.push(candidate);
            pendingCandidatesRef.current.set(fromId, existingQueue);
          }
          return;
        }

        if (type === 'room:error' && typeof data.message === 'string') {
          onErrorRef.current?.(data.message);
        }
      };

      ws.onclose = () => {
        wsRef.current = null;
        if (isUnmountedRef.current) return;
        setConnectionState('reconnecting');
        const delay = Math.min(8000, 1000 * 2 ** reconnectAttemptRef.current);
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      isUnmountedRef.current = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'room:leave', roomCode }));
        }
        wsRef.current.close();
        wsRef.current = null;
      }
      closeAllPeers();
    };
  }, [
    active,
    roomCode,
    participantId,
    closeAllPeers,
    closePeer,
    flushPendingCandidates,
    getOrCreatePeer,
    initiateOffer,
    sendSignal,
  ]);

  // Sync participant status changes to the server
  useEffect(() => {
    if (!active || connectionState !== 'connected') return;
    sendSignal({
      type: 'participant:update',
      displayName,
      micOn,
      camOn,
      handRaised,
      isSharing,
    });
  }, [active, connectionState, displayName, micOn, camOn, handRaised, isSharing, sendSignal]);

  // Replace video track when screen share toggles on/off
  useEffect(() => {
    if (!active) return;
    const videoTrack =
      screenStream?.getVideoTracks()[0] ?? localStream?.getVideoTracks()[0] ?? null;
    if (!videoTrack) return;

    for (const [peerId, pc] of peersRef.current.entries()) {
      const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (videoSender) {
        videoSender.replaceTrack(videoTrack).catch(() => {});
      } else {
        try {
          const parentStream = screenStream?.getVideoTracks()[0] ? screenStream : localStream;
          if (parentStream) {
            pc.addTrack(videoTrack, parentStream);
            if (pc.signalingState === 'stable') {
              void initiateOffer(peerId);
            }
          }
        } catch {
          // Ignore track add failure
        }
      }
    }
  }, [active, screenStream, localStream, initiateOffer]);

  const sendChatMessage = useCallback(
    (text: string) => {
      const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      sendSignal({
        type: 'chat:send',
        id,
        text,
      });
    },
    [sendSignal],
  );

  const sendReaction = useCallback(
    (emoji: string) => {
      const id = `rx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      sendSignal({
        type: 'reaction:send',
        id,
        emoji,
      });
    },
    [sendSignal],
  );

  const sendSpeakingStatus = useCallback(
    (isSpeaking: boolean) => {
      if (!active || connectionState !== 'connected') return;
      sendSignal({
        type: 'participant:update',
        isSpeaking,
      });
    },
    [active, connectionState, sendSignal],
  );

  const sendSessionBind = useCallback(
    (sessionId: number, idToken: string) => {
      if (!active || connectionState !== 'connected') return;
      sendSignal({
        type: 'session:bind',
        sessionId,
        idToken,
      });
    },
    [active, connectionState, sendSignal],
  );

  return {
    connectionState,
    participants,
    messages,
    hostId,
    startedAt,
    remoteStreams,
    sendChatMessage,
    sendReaction,
    sendSpeakingStatus,
    sendSessionBind,
  };
}
