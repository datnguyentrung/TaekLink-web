import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { measureAngle2D } from '../../core/analysis/measurement-engine';
import { usePhotoLabStore } from '../../store/usePhotoLabStore';
import styles from '../../styles/photoLab.module.scss';

export function MotionSequencePlayer() {
  const sequence = usePhotoLabStore((s) => s.latestSequence);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const urls = useMemo(
    () => (sequence ? sequence.frames.map((f) => URL.createObjectURL(f.blob)) : []),
    [sequence],
  );

  useEffect(() => {
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [urls]);

  useEffect(() => {
    if (!playing || !sequence || sequence.frames.length < 2) return;
    const intervalMs = Math.max(80, Math.round(140 / speed));
    const id = window.setInterval(() => {
      setFrameIdx((i) => (i + 1) % sequence.frames.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, sequence, speed]);

  const chartData = useMemo(() => {
    if (!sequence) return [];
    const t0 = sequence.frames[0]?.tMs ?? 0;
    return sequence.frames.map((f, idx) => {
      const kneeL = f.landmarks ? measureAngle2D(f.landmarks, 23, 25, 27)?.deg ?? null : null;
      const kneeR = f.landmarks ? measureAngle2D(f.landmarks, 24, 26, 28)?.deg ?? null : null;
      return {
        frame: idx + 1,
        t: Number(((f.tMs - t0) / 1000).toFixed(2)),
        kneeL: kneeL !== null ? Number(kneeL.toFixed(1)) : null,
        kneeR: kneeR !== null ? Number(kneeR.toFixed(1)) : null,
        score: Math.round(f.score * 100),
      };
    });
  }, [sequence]);

  if (!sequence || sequence.frames.length === 0) {
    return (
      <div className={styles.canvasCard}>
        <div className={styles.emptyCamera}>
          <h2>Chưa có chuỗi ảnh chuyển động</h2>
          <p>
            Khi kích hoạt chế độ Đòn chân (Kick Mode) hoặc Best Shot Capture, chuỗi frame trước/sau cú đánh sẽ hiển
            thị ở đây kèm timeline và biểu đồ góc khớp theo thời gian.
          </p>
        </div>
      </div>
    );
  }

  const currentFrame = sequence.frames[frameIdx];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div className={styles.splitGrid}>
        <div className={styles.canvasCard}>
          {urls[frameIdx] && (
            <img
              src={urls[frameIdx]}
              alt={`Frame ${frameIdx + 1}`}
              style={{ width: '100%', maxHeight: 420, objectFit: 'contain' }}
            />
          )}
        </div>
        <aside className={styles.inspectorCard}>
          <h3 className={styles.sectionHeading}>{sequence.label}</h3>
          <div style={{ fontSize: 12.5 }}>
            Frame {frameIdx + 1}/{sequence.frames.length}
            {frameIdx === sequence.bestFrameIndex && (
              <strong style={{ color: '#22c55e', marginLeft: 6 }}>★ Best Shot</strong>
            )}
          </div>
          <div className={styles.chipGroup}>
            <button type="button" className={styles.iconBtn} onClick={() => setFrameIdx((i) => Math.max(0, i - 1))}>
              <SkipBack size={14} />
            </button>
            <button type="button" className={styles.primaryBtn} onClick={() => setPlaying((p) => !p)}>
              {playing ? <Pause size={14} /> : <Play size={14} />}
              {playing ? 'Tạm dừng' : 'Phát'}
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => setFrameIdx((i) => Math.min(sequence.frames.length - 1, i + 1))}
            >
              <SkipForward size={14} />
            </button>
          </div>
          <div className={styles.chipGroup}>
            {[0.25, 0.5, 1].map((sp) => (
              <button
                key={sp}
                type="button"
                className={`${styles.chip} ${speed === sp ? styles.chipActive : ''}`}
                onClick={() => setSpeed(sp)}
              >
                {sp}×
              </button>
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, sequence.frames.length - 1)}
            value={frameIdx}
            onChange={(e) => setFrameIdx(Number(e.target.value))}
          />
          {currentFrame && (
            <table className={styles.metricTable}>
              <tbody>
                <tr><th>Điểm Best Shot</th><td>{Math.round(currentFrame.score * 100)}</td></tr>
                <tr><th>Độ nét (Sharpness)</th><td>{Math.round(currentFrame.sharpnessScore * 100)}%</td></tr>
                <tr><th>Độ duỗi khớp</th><td>{Math.round(currentFrame.extensionScore * 100)}%</td></tr>
                <tr><th>Độ tin cậy pose</th><td>{Math.round(currentFrame.confidenceScore * 100)}%</td></tr>
              </tbody>
            </table>
          )}
        </aside>
      </div>

      <div className={styles.controlDock} style={{ height: 220 }}>
        <h3 className={styles.sectionHeading}>Biểu đồ góc gối trái / phải theo thời gian</h3>
        <ResponsiveContainer width="100%" height={160}>
          <LineChart data={chartData}>
            <XAxis dataKey="t" stroke="#9aa4b2" fontSize={11} unit="s" />
            <YAxis stroke="#9aa4b2" fontSize={11} domain={[0, 180]} unit="°" />
            <Tooltip />
            <Line type="monotone" dataKey="kneeL" name="Gối trái" stroke="#38BDF8" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="kneeR" name="Gối phải" stroke="#F59E0B" dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
