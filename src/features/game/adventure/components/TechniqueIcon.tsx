import type { EnhancementId, TechniqueId } from '../contracts/adventure.types';

export interface TechniqueIconProps {
  id: TechniqueId | EnhancementId | string;
  size?: number;
  color?: string;
  className?: string;
}

export function TechniqueIcon({
  id,
  size = 24,
  color = 'currentColor',
  className = '',
}: TechniqueIconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true as const,
  };

  switch (id) {
    case 'tolo':
      return (
        <svg {...common}>
          <path d="M5 17c3-7 9-10 14-10" />
          <path d="M15 4l4 3-3 4" />
          <path d="M6 19l4-3" opacity="0.65" />
        </svg>
      );

    case 'combo':
      return (
        <svg {...common}>
          <path d="M4 15c2.5-4 6-6 10-6" />
          <path d="M7 19c2.5-4 6-6 11-6" />
          <path d="M14 5l5 3-3 4" />
          <circle cx="18" cy="16" r="1.5" fill={color} stroke="none" />
        </svg>
      );

    case 'spin':
      return (
        <svg {...common}>
          <path d="M20 12a8 8 0 1 1-3.2-6.4" />
          <path d="M19 4v4h-4" />
          <path d="M9 12h6" />
          <circle cx="12" cy="12" r="2" fill={color} stroke="none" />
        </svg>
      );

    case 'side':
      return (
        <svg {...common}>
          <path d="M3 12h15" />
          <path d="M14 7l6 5-6 5" />
          <path d="M4 8v8" opacity="0.65" />
        </svg>
      );

    case 'slide':
      return (
        <svg {...common}>
          <path d="M3 17h13l4-5" />
          <path d="M16 10l4 2-1 4" />
          <path d="M4 11h6" opacity="0.7" />
          <path d="M3 7h4" opacity="0.45" />
        </svg>
      );

    case 'shot':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4.5" fill={color} fillOpacity="0.25" />
          <circle cx="12" cy="12" r="2" fill={color} stroke="none" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2" />
          <path d="M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" opacity="0.65" />
        </svg>
      );

    case 'power':
      return (
        <svg {...common}>
          <path d="M12 3l3 5 5 1-3.5 4.5.5 6.5-5-3-5 3 .5-6.5L4 9l5-1 3-5z" />
        </svg>
      );

    case 'speed':
      return (
        <svg {...common}>
          <path d="M13 3L5 14h6l-1 7 9-11h-6l0-7z" />
        </svg>
      );

    case 'move':
      return (
        <svg {...common}>
          <path d="M4 16c4 0 6-3 10-3 2 0 4 1 6 3" />
          <path d="M6 11h9" />
          <path d="M12 7l4 4-4 4" />
        </svg>
      );

    case 'ki':
      return (
        <svg {...common}>
          <path d="M12 3c2.5 3.5 5 6 5 9a5 5 0 0 1-10 0c0-3 2.5-5.5 5-9z" />
          <circle cx="12" cy="13" r="1.8" fill={color} stroke="none" />
        </svg>
      );

    case 'pierce':
      return (
        <svg {...common}>
          <path d="M3 12h18" />
          <path d="M16 8l5 4-5 4" />
          <path d="M11 5v14" strokeDasharray="2 2" opacity="0.7" />
        </svg>
      );

    case 'range':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" opacity="0.65" />
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
      );

    case 'homing':
      return (
        <svg {...common}>
          <path d="M4 18C4 9 10 6 19 6" />
          <path d="M15 3l4 3-3 4" />
          <circle cx="11" cy="14" r="2" opacity="0.65" />
        </svg>
      );

    case 'heal':
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
          <circle cx="12" cy="12" r="9" opacity="0.5" />
        </svg>
      );

    default:
      return (
        <svg {...common}>
          <polygon points="12 3 15 9 21 12 15 15 12 21 9 15 3 12 9 9 12 3" />
        </svg>
      );
  }
}
