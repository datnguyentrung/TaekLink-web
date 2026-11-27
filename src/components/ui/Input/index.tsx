import type { InputHTMLAttributes } from 'react';
import styles from '../ui.module.scss';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...props }: InputProps) {
  const classes = [styles.input, className].filter(Boolean).join(' ');
  return <input className={classes} {...props} />;
}
