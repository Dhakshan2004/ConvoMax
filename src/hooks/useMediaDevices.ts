import { useCallback, useEffect, useRef, useState } from 'react';
import { DeviceOption } from '../types/meeting';
import { FALLBACK_CAMERAS, FALLBACK_MICS, FALLBACK_SPEAKERS } from '../data/mockMeeting';

interface UseMediaPreviewReturn {
  stream: MediaStream | null;
  hasLiveVideo: boolean;
  permissionStatus: 'idle' | 'granted' | 'denied' | 'unavailable';
  cameraError: string | null;
  audioLevels: [number, number, number];
  isSpeaking: boolean;
  microphones: DeviceOption[];
  speakers: DeviceOption[];
  cameras: DeviceOption[];
  selectedMic: string;
  selectedSpeaker: string;
  selectedCamera: string;
  setSelectedMic: (id: string) => void;
  setSelectedSpeaker: (id: string) => void;
  setSelectedCamera: (id: string) => void;
  setAudioEnabled: (enabled: boolean) => void;
  setVideoEnabled: (enabled: boolean) => void;
  retryCamera: () => Promise<boolean>;
  retryMedia: () => Promise<void>;
  stopStream: () => void;
}

function describeMediaError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : '';
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Camera requires HTTPS or localhost to turn on';
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    if (inIframe) {
      return 'Camera blocked in embedded preview — open in a new tab or allow camera access';
    }
    return 'Camera permission blocked — allow camera access in your browser address bar and click Enable Camera';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera detected on this device';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera is currently in use by another app or tab';
  }
  if (name === 'OverconstrainedError') {
    return 'Selected camera is unavailable — try another camera';
  }
  if (msg) {
    return `Could not start camera (${msg})`;
  }
  return 'Could not start camera — click Enable Camera to retry';
}

export function useMediaDevices(
  active: boolean,
  micOn: boolean,
  camOn: boolean,
): UseMediaPreviewReturn {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [streamVersion, setStreamVersion] = useState(0);
  const [permissionStatus, setPermissionStatus] = useState<
    'idle' | 'granted' | 'denied' | 'unavailable'
  >('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [audioLevels, setAudioLevels] = useState<[number, number, number]>([0.45, 0.9, 0.65]);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [microphones, setMicrophones] = useState<DeviceOption[]>(FALLBACK_MICS);
  const [speakers, setSpeakers] = useState<DeviceOption[]>(FALLBACK_SPEAKERS);
  const [cameras, setCameras] = useState<DeviceOption[]>(FALLBACK_CAMERAS);

  const [selectedMic, setSelectedMicState] = useState<string>(FALLBACK_MICS[0].deviceId);
  const [selectedSpeaker, setSelectedSpeaker] = useState<string>(FALLBACK_SPEAKERS[0].deviceId);
  const [selectedCamera, setSelectedCameraState] = useState<string>(FALLBACK_CAMERAS[0].deviceId);

  const streamRef = useRef<MediaStream | null>(null);
  const micOnRef = useRef(micOn);
  const camOnRef = useRef(camOn);
  micOnRef.current = micOn;
  camOnRef.current = camOn;

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setStream(null);
      setStreamVersion((v) => v + 1);
    }
  }, []);

  const refreshDeviceList = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices
        .filter((d) => d.kind === 'audioinput' && d.label)
        .map((d) => ({ deviceId: d.deviceId, label: d.label }));
      const spks = devices
        .filter((d) => d.kind === 'audiooutput' && d.label)
        .map((d) => ({ deviceId: d.deviceId, label: d.label }));
      const cams = devices
        .filter((d) => d.kind === 'videoinput' && d.label)
        .map((d) => ({ deviceId: d.deviceId, label: d.label }));

      if (mics.length > 0) {
        setMicrophones(mics);
        setSelectedMicState((prev) =>
          mics.some((m) => m.deviceId === prev) ? prev : mics[0].deviceId,
        );
      }
      if (spks.length > 0) {
        setSpeakers(spks);
        setSelectedSpeaker((prev) =>
          spks.some((s) => s.deviceId === prev) ? prev : spks[0].deviceId,
        );
      }
      if (cams.length > 0) {
        setCameras(cams);
        setSelectedCameraState((prev) =>
          cams.some((c) => c.deviceId === prev) ? prev : cams[0].deviceId,
        );
      }
    } catch {
      // Retain default options if device enumeration is restricted
    }
  }, []);

  const acquireInitialMedia = useCallback(async (): Promise<void> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionStatus('unavailable');
      setCameraError('Camera API is unavailable in this browser or context');
      return;
    }

    const combined = new MediaStream();
    let videoErr: unknown = null;

    // Try combined video+audio first; if that fails (e.g. no mic or busy cam), fall back individually
    try {
      const both = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      both.getTracks().forEach((t) => combined.addTrack(t));
    } catch {
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia({ video: true });
        videoOnly.getTracks().forEach((t) => combined.addTrack(t));
      } catch (err) {
        videoErr = err;
      }

      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioOnly.getTracks().forEach((t) => combined.addTrack(t));
      } catch {
        // Audio optional when unavailable
      }
    }

    if (combined.getTracks().length === 0) {
      setPermissionStatus('denied');
      setCameraError(describeMediaError(videoErr));
      return;
    }

    // Apply latest micOn / camOn refs (avoids stale closure while prompt was open)
    combined.getAudioTracks().forEach((t) => {
      t.enabled = micOnRef.current;
    });
    combined.getVideoTracks().forEach((t) => {
      t.enabled = camOnRef.current;
    });

    // Replace any old stream cleanly
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }

    streamRef.current = combined;
    setStream(combined);
    setStreamVersion((v) => v + 1);

    if (combined.getVideoTracks().length > 0) {
      setPermissionStatus('granted');
      setCameraError(null);
    } else {
      setPermissionStatus('denied');
      setCameraError(describeMediaError(videoErr));
    }

    await refreshDeviceList();
  }, [refreshDeviceList]);

  const retryCamera = useCallback(async (preferredDeviceId?: string): Promise<boolean> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionStatus('unavailable');
      setCameraError('Camera API is unavailable in this browser or context');
      return false;
    }

    try {
      const videoConstraint: MediaTrackConstraints | boolean =
        preferredDeviceId && !preferredDeviceId.startsWith('default-')
          ? { deviceId: { exact: preferredDeviceId } }
          : true;

      const videoStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint });
      const newTrack = videoStream.getVideoTracks()[0];
      if (!newTrack) return false;

      newTrack.enabled = true;

      const nextStream = new MediaStream();
      if (streamRef.current) {
        // Preserve existing live audio tracks
        streamRef.current.getAudioTracks().forEach((t) => nextStream.addTrack(t));
        // Stop old video tracks
        streamRef.current.getVideoTracks().forEach((t) => t.stop());
      }
      nextStream.addTrack(newTrack);

      streamRef.current = nextStream;
      setStream(nextStream);
      setStreamVersion((v) => v + 1);
      setPermissionStatus('granted');
      setCameraError(null);
      await refreshDeviceList();
      return true;
    } catch (err) {
      setPermissionStatus('denied');
      setCameraError(describeMediaError(err));
      return false;
    }
  }, [refreshDeviceList]);

  const setSelectedCamera = useCallback(
    (deviceId: string) => {
      setSelectedCameraState(deviceId);
      if (camOnRef.current && !deviceId.startsWith('default-')) {
        void retryCamera(deviceId);
      }
    },
    [retryCamera],
  );

  const setSelectedMic = useCallback(
    (deviceId: string) => {
      setSelectedMicState(deviceId);
      if (!navigator.mediaDevices?.getUserMedia || deviceId.startsWith('default-')) return;

      void (async () => {
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: { deviceId: { exact: deviceId } },
          });
          const newAudioTrack = audioStream.getAudioTracks()[0];
          if (!newAudioTrack) return;
          newAudioTrack.enabled = micOnRef.current;

          const nextStream = new MediaStream();
          if (streamRef.current) {
            streamRef.current.getVideoTracks().forEach((t) => nextStream.addTrack(t));
            streamRef.current.getAudioTracks().forEach((t) => t.stop());
          }
          nextStream.addTrack(newAudioTrack);
          streamRef.current = nextStream;
          setStream(nextStream);
          setStreamVersion((v) => v + 1);
        } catch {
          // Keep current microphone if switching fails
        }
      })();
    },
    [],
  );

  useEffect(() => {
    if (!active) return;
    if (!streamRef.current) {
      void acquireInitialMedia();
    }
  }, [active, acquireInitialMedia]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const setAudioEnabled = useCallback((enabled: boolean) => {
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = enabled;
      });
    }
  }, []);

  const setVideoEnabled = useCallback((enabled: boolean) => {
    if (streamRef.current) {
      streamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = enabled;
      });
    }
  }, []);

  useEffect(() => {
    setAudioEnabled(micOn);
  }, [micOn, setAudioEnabled]);

  useEffect(() => {
    setVideoEnabled(camOn);
  }, [camOn, setVideoEnabled]);

  // Real Web Audio API analyser for live mic bars and speaking detection
  useEffect(() => {
    if (!stream || !micOn || stream.getAudioTracks().length === 0) {
      setAudioLevels(micOn ? [0.45, 0.9, 0.65] : [0.15, 0.15, 0.15]);
      setIsSpeaking(false);
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let rafId = 0;
    let audioCtx: AudioContext | null = null;
    let lastLoudAt = 0;
    let currentSpeaking = false;

    try {
      audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const low = Math.max(0.2, Math.min(1, (dataArray[2] ?? 40) / 180));
        const mid = Math.max(0.25, Math.min(1, (dataArray[6] ?? 70) / 180));
        const high = Math.max(0.2, Math.min(1, (dataArray[12] ?? 50) / 180));
        setAudioLevels([low, mid, high]);

        const avg = ((dataArray[2] ?? 0) + (dataArray[6] ?? 0) + (dataArray[12] ?? 0)) / 3;
        const now = performance.now();
        if (avg > 28) {
          lastLoudAt = now;
        }
        const nextSpeaking = now - lastLoudAt < 500 && avg > 14;
        if (nextSpeaking !== currentSpeaking) {
          currentSpeaking = nextSpeaking;
          setIsSpeaking(nextSpeaking);
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      // AudioContext blocked or unsupported; keep static bars
    }

    return () => {
      cancelAnimationFrame(rafId);
      setIsSpeaking(false);
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
    };
  }, [stream, streamVersion, micOn]);

  const hasLiveVideo = Boolean(
    stream &&
      camOn &&
      stream.getVideoTracks().some((t) => t.readyState === 'live'),
  );

  return {
    stream,
    hasLiveVideo,
    permissionStatus,
    cameraError,
    audioLevels,
    isSpeaking,
    microphones,
    speakers,
    cameras,
    selectedMic,
    selectedSpeaker,
    selectedCamera,
    setSelectedMic,
    setSelectedSpeaker,
    setSelectedCamera,
    setAudioEnabled,
    setVideoEnabled,
    retryCamera,
    retryMedia: acquireInitialMedia,
    stopStream,
  };
}
