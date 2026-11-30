import { useId } from 'react';

interface TenplayLogoProps {
  className?: string;
}

export function TenplayLogo({ className = 'h-10 w-10' }: TenplayLogoProps) {
  const uid = useId();
  const clipId = `tenplay-ball-${uid}`;
  const arrowId = `tenplay-arrow-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      role="img"
      aria-label="Tenplay logo"
      className={className}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="50" cy="50" r="22.5" />
        </clipPath>
        <path
          id={arrowId}
          d="M 35.4 82.8 A 36.2 36.2 0 0 1 48.2 13.8 L 48.2 7.8 L 62.2 18.8 L 48.2 29.8 L 48.2 23.8 A 26.2 26.2 0 0 0 39.4 73.9 Z"
        />
      </defs>

      <rect width="100" height="100" rx="23" fill="#052e16" />

      <g clipPath={`url(#${clipId})`}>
        <circle cx="50" cy="50" r="22.5" fill="#bef264" />
        <circle
          cx="19"
          cy="50"
          r="19.5"
          fill="none"
          stroke="#052e16"
          strokeWidth="4"
        />
        <circle
          cx="81"
          cy="50"
          r="19.5"
          fill="none"
          stroke="#052e16"
          strokeWidth="4"
        />
      </g>

      <use
        href={`#${arrowId}`}
        fill="#bef264"
        stroke="#052e16"
        strokeWidth="3.6"
        strokeLinejoin="round"
        paintOrder="stroke"
      />
      <use
        href={`#${arrowId}`}
        transform="rotate(180 50 50)"
        fill="#ffffff"
        stroke="#052e16"
        strokeWidth="3.6"
        strokeLinejoin="round"
        paintOrder="stroke"
      />
    </svg>
  );
}
