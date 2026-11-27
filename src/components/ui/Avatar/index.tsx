import clsx from 'clsx';
import { getInitials } from '@/utils/string.utils';
import styles from '../ui.module.scss';

export type AvatarProps = {
  name?: string | null;
  src?: string | null;
  size?: number;
  tone?: 'teal' | 'brand';
  className?: string;
};

export function Avatar({ name, src, size = 34, tone = 'teal', className }: AvatarProps) {
  const fontSize = Math.max(11, Math.round(size * 0.38));

  return (
    <span
      className={clsx(styles.avatar, tone === 'brand' && styles.avatarBrand, className)}
      style={{ width: size, height: size, fontSize }}
      aria-hidden="true"
    >
      {src ? (
        <img
          src={src}
          alt={name ?? 'Avatar'}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        getInitials(name)
      )}
    </span>
  );
}
