import { useId } from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  textClassName?: string;
  showWordmark?: boolean;
}

export function BrandMark({
  size = 'md',
  textClassName = 'text-title-lg',
  showWordmark = true,
}: BrandMarkProps) {
  const gradId = useId().replace(/:/g, '');
  const boxSize =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';

  return (
    <div className="group inline-flex items-center gap-gutter-sm whitespace-nowrap shrink-0 select-none">
      <span
        className={`relative ${boxSize} rounded-xl flex items-center justify-center shrink-0 logo-glow transition-transform duration-200 ease-out group-hover:scale-105 group-hover:-rotate-3`}
      >
        <svg
          className="w-full h-full overflow-visible"
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id={`cm-bg-${gradId}`}
              x1="6"
              y1="4"
              x2="58"
              y2="60"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#6D28D9" />
              <stop offset="50%" stopColor="#7C3AED" />
              <stop offset="100%" stopColor="#C084FC" />
            </linearGradient>
            <linearGradient
              id={`cm-hi-${gradId}`}
              x1="8"
              y1="6"
              x2="42"
              y2="38"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.04" />
            </linearGradient>
          </defs>

          {/* Rounded squircle emblem */}
          <rect
            x="2"
            y="2"
            width="60"
            height="60"
            rx="16"
            fill={`url(#cm-bg-${gradId})`}
          />
          <rect
            x="3"
            y="3"
            width="58"
            height="58"
            rx="15"
            stroke={`url(#cm-hi-${gradId})`}
            strokeWidth="1.5"
          />

          {/* Speech bubble body */}
          <path
            d="M15 22.5C15 18.3579 18.3579 15 22.5 15H34.5C38.6421 15 42 18.3579 42 22.5V33.5C42 37.6421 38.6421 41 34.5 41H25.2L17.6 47.4C16.58 48.26 15 47.53 15 46.2V22.5Z"
            fill="#FFFFFF"
            fillOpacity="0.96"
          />

          {/* Camera aperture lens inside speech bubble */}
          <circle cx="28.5" cy="28" r="6.2" fill="#7C3AED" />
          <circle
            cx="28.5"
            cy="28"
            r="2.5"
            fill="#E9D5FF"
            className="logo-lens-pulse"
          />

          {/* Video lens wedge */}
          <path
            d="M44.5 24.4L51.3 20.1C52.63 19.26 54.4 20.22 54.4 21.79V34.21C54.4 35.78 52.63 36.74 51.3 35.9L44.5 31.6V24.4Z"
            fill="#F8F7FC"
            fillOpacity="0.94"
            className="transition-transform duration-200 ease-out origin-[44px_28px] group-hover:translate-x-0.5"
          />
        </svg>
      </span>

      {showWordmark && (
        <span
          className={`font-headline font-semibold ${textClassName} tracking-tight text-milk-white`}
        >
          Convo
          <span className="bg-gradient-to-r from-lavender-glow to-soft-lilac bg-clip-text text-transparent">
            Max
          </span>
        </span>
      )}
    </div>
  );
}
