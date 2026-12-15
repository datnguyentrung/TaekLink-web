import { useState } from 'react';
import type { SkillHudEntry } from '../boss/BossSimulation';
import { TECHNIQUE_CATALOG } from '../catalog/skills';
import { TECHNIQUE_VISUALS } from '../catalog/technique-visuals';
import type { TechniqueId } from '../contracts/v7.types';
import { V7TechniqueIcon } from './V7TechniqueIcon';

export interface V7CombatSkillHudProps {
  skillStates: SkillHudEntry[];
  nextSkillId?: TechniqueId | null;
  className?: string;
}

const RADIUS = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function formatCooldown(seconds: number): string {
  if (seconds >= 1) return String(Math.ceil(seconds));
  return seconds.toFixed(1);
}

function getStatusBadge(status: SkillHudEntry['status']): string | null {
  switch (status) {
    case 'TOO_CLOSE':
      return '↙';
    case 'TOO_FAR':
      return '↗';
    case 'BLOCKED':
      return '🪨';
    default:
      return null;
  }
}

export function V7CombatSkillHud({
  skillStates,
  nextSkillId,
  className = '',
}: V7CombatSkillHudProps) {
  const [failedImgs, setFailedImgs] = useState<Record<string, boolean>>({});

  if (skillStates.length === 0) return null;

  return (
    <div
      className={`pointer-events-none flex flex-wrap items-center gap-1.5 select-none ${className}`}
      data-testid="v7-combat-skill-hud"
      aria-label="Trạng thái kỹ thuật"
    >
      {skillStates.map((entry) => {
        const spec = TECHNIQUE_CATALOG[entry.id];
        const visual = TECHNIQUE_VISUALS[entry.id];
        const color = visual?.themeColor ?? spec?.color ?? '#a9e3c0';
        const isReady = entry.status === 'READY';
        const isCooldown = entry.status === 'COOLDOWN';
        const isDimmed =
          entry.status === 'TOO_CLOSE' ||
          entry.status === 'TOO_FAR' ||
          entry.status === 'BLOCKED';
        const isNext = nextSkillId === entry.id && isReady;
        const badge = getStatusBadge(entry.status);
        const showFallbackIcon = !visual?.thumbnailPath || failedImgs[entry.id];

        const cdRatio =
          isCooldown && entry.cooldownTotal > 0
            ? Math.max(0, Math.min(1, entry.cooldownRemaining / entry.cooldownTotal))
            : 0;
        const dashOffset = CIRCUMFERENCE * (1 - cdRatio);

        return (
          <div
            key={entry.id}
            data-testid={`v7-skill-hud-${entry.id}`}
            data-status={entry.status}
            title={visual?.displayName ?? spec?.name ?? entry.id}
            className={[
              'relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border-2 bg-slate-950/90 transition-transform duration-150',
              entry.active ? 'scale-110 border-white ring-2 ring-white/80' : '',
              isNext && !entry.active ? 'ring-2 ring-amber-300/80' : '',
              isReady && !entry.active ? 'border-emerald-300/65' : '',
              isCooldown ? 'border-slate-600/80' : '',
              isDimmed ? 'border-slate-700/70' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={{
              width: 44,
              height: 44,
              minWidth: 44,
              maxWidth: 44,
              overflow: 'hidden',
              flexShrink: 0,
              ...(isReady || entry.active
                ? {
                    borderColor: entry.active ? '#ffffff' : color,
                    boxShadow: entry.active
                      ? `0 0 14px ${color}cc`
                      : `0 0 10px ${color}55`,
                  }
                : {}),
            }}
          >
            {showFallbackIcon ? (
              <div className={isCooldown || isDimmed ? 'opacity-40' : 'opacity-100'}>
                <V7TechniqueIcon id={entry.id} size={22} color={color} />
              </div>
            ) : (
              <img
                src={visual.thumbnailPath}
                alt={visual.displayName}
                onError={() =>
                  setFailedImgs((prev) => ({ ...prev, [entry.id]: true }))
                }
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: 'center 20%',
                  display: 'block',
                }}
                className={isCooldown || isDimmed ? 'opacity-35 grayscale' : 'opacity-100'}
              />
            )}

            {isCooldown && (
              <>
                <svg
                  className="absolute inset-0 h-full w-full -rotate-90"
                  viewBox="0 0 44 44"
                  aria-hidden="true"
                >
                  <circle
                    cx="22"
                    cy="22"
                    r={RADIUS}
                    fill="rgba(2, 6, 23, 0.55)"
                    stroke="rgba(15, 23, 42, 0.85)"
                    strokeWidth="3"
                  />
                  <circle
                    cx="22"
                    cy="22"
                    r={RADIUS}
                    fill="none"
                    stroke={color}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={CIRCUMFERENCE}
                    strokeDashoffset={dashOffset}
                  />
                </svg>
                <span className="relative z-10 text-xs font-black text-white drop-shadow">
                  {formatCooldown(entry.cooldownRemaining)}
                </span>
              </>
            )}

            {badge && (
              <span className="absolute bottom-0.5 right-0.5 rounded bg-slate-950/90 px-1 text-[9px] font-black leading-tight text-amber-300">
                {badge}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
