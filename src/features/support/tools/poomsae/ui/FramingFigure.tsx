import styles from './styles/prompt.module.scss';

const BLUE = '#4cc3ff';
const ORANGE = '#ff7a45';
const BONE = '#f4f6fa';

/** A front stance with a middle punch, inside the framing corners. Colours match the overlay: blue = athlete's left. */
const BONES: [number, number, number, number, string][] = [
  [70, 62, 110, 62, BONE],
  [70, 62, 80, 122, BONE],
  [110, 62, 100, 122, BONE],
  [80, 122, 100, 122, BONE],
  [110, 62, 128, 92, BLUE],
  [128, 92, 108, 108, BLUE],
  [70, 62, 46, 72, ORANGE],
  [46, 72, 18, 70, ORANGE],
  [100, 122, 128, 162, BLUE],
  [128, 162, 150, 208, BLUE],
  [80, 122, 46, 156, ORANGE],
  [46, 156, 44, 208, ORANGE],
];

export function FramingFigure() {
  return (
    <svg className={styles.figure} viewBox="0 0 180 230" aria-hidden="true">
      <path d="M2 24V2h22M156 2h22v22M178 206v22h-22M24 228H2v-22" />
      {BONES.map(([x1, y1, x2, y2, color]) => (
        <line key={`${x1}-${y1}-${x2}-${y2}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} pathLength={1} />
      ))}
      <circle cx="90" cy="34" r="14" />
    </svg>
  );
}
