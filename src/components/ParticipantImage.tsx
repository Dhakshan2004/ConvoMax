import { useState } from 'react';

interface ParticipantImageProps {
  src: string;
  alt: string;
  initials: string;
  fallbackGradient?: string;
  className?: string;
  fallbackTextClassName?: string;
}

export function ParticipantImage({
  src,
  alt,
  initials,
  fallbackGradient = 'from-electric-violet via-royal-purple to-violet-glass',
  className = 'w-full h-full object-cover',
  fallbackTextClassName = 'text-headline-md',
}: ParticipantImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-gradient-to-br ${fallbackGradient} text-milk-white font-headline font-semibold select-none ${className}`}
      >
        <span className={fallbackTextClassName}>{initials}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
