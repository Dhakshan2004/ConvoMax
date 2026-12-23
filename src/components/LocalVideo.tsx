import { useEffect, useRef } from 'react';

interface LocalVideoProps {
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  blur?: boolean;
  className?: string;
}

export function LocalVideo({
  stream,
  muted = true,
  mirrored = true,
  blur = false,
  className = '',
}: LocalVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    // Set properties imperatively for reliable autoplay across Chrome, Safari, and iframes
    el.muted = muted;
    el.playsInline = true;

    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }

    if (stream) {
      const attemptPlay = () => {
        el.play().catch(() => {
          // Will retry on loadedmetadata or user interaction
        });
      };
      attemptPlay();
      el.addEventListener('loadedmetadata', attemptPlay);
      return () => {
        el.removeEventListener('loadedmetadata', attemptPlay);
      };
    }
  }, [stream, muted]);

  return (
    <video
      ref={videoRef}
      autoPlay
      muted={muted}
      playsInline
      className={`w-full h-full object-cover transition-[filter] duration-200 ${
        mirrored ? 'scale-x-[-1]' : ''
      } ${blur ? 'blur-sm scale-[1.03]' : ''} ${className}`}
    />
  );
}
