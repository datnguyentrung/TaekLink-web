import { useEffect, useMemo, useState } from 'react';
import { comparePoses } from '../../core/analysis/pose-normalizer';
import { POSE_CONNECTIONS } from '../../core/analysis/landmark-catalog';
import { photoRepository } from '../../core/storage/photo-repository';
import { usePhotoLabStore } from '../../store/usePhotoLabStore';
import type { ComparisonMode, PhotoAnalysisRecord } from '../../types';
import styles from '../../styles/photoLab.module.scss';

const MODES: { id: ComparisonMode; label: string }[] = [
  { id: 'side-by-side', label: 'Cạnh nhau' },
  { id: 'overlay', label: 'Chồng ảnh' },
  { id: 'slider', label: 'Trước / Sau' },
  { id: 'skeleton-only', label: 'Chỉ khung xương' },
  { id: 'mirror', label: 'Phản chiếu L/R' },
];

export function ComparisonWorkspace() {
  const photos = usePhotoLabStore((s) => s.photos).filter((p) => !p.softDeletedAt);
  const compareAId = usePhotoLabStore((s) => s.comparePhotoAId);
  const compareBId = usePhotoLabStore((s) => s.comparePhotoBId);
  const setCompareAId = usePhotoLabStore((s) => s.setComparePhotoAId);
  const setCompareBId = usePhotoLabStore((s) => s.setComparePhotoBId);

  const [mode, setMode] = useState<ComparisonMode>('side-by-side');
  const [opacity, setOpacity] = useState(0.5);
  const [sliderPos, setSliderPos] = useState(50);
  const [alignRotation, setAlignRotation] = useState(false);
  const [urlA, setUrlA] = useState<string | null>(null);
  const [urlB, setUrlB] = useState<string | null>(null);
  const [recA, setRecA] = useState<PhotoAnalysisRecord | null>(null);
  const [recB, setRecB] = useState<PhotoAnalysisRecord | null>(null);

  useEffect(() => {
    let u: string | null = null;
    let cancelled = false;
    if (!compareAId) {
      Promise.resolve().then(() => {
        if (cancelled) return;
        setUrlA(null);
        setRecA(null);
      });
      return () => {
        cancelled = true;
      };
    }
    Promise.all([photoRepository.getOriginalBlob(compareAId), photoRepository.getAnalysis(compareAId)]).then(
      ([blob, rec]) => {
        if (cancelled) return;
        setRecA(rec);
        if (blob) {
          u = URL.createObjectURL(blob);
          setUrlA(u);
        }
      },
    );
    return () => {
      cancelled = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [compareAId]);

  useEffect(() => {
    let u: string | null = null;
    let cancelled = false;
    if (!compareBId) {
      Promise.resolve().then(() => {
        if (cancelled) return;
        setUrlB(null);
        setRecB(null);
      });
      return () => {
        cancelled = true;
      };
    }
    Promise.all([photoRepository.getOriginalBlob(compareBId), photoRepository.getAnalysis(compareBId)]).then(
      ([blob, rec]) => {
        if (cancelled) return;
        setRecB(rec);
        if (blob) {
          u = URL.createObjectURL(blob);
          setUrlB(u);
        }
      },
    );
    return () => {
      cancelled = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [compareBId]);

  const comparison = useMemo(() => {
    if (!recA?.landmarks || !recB?.landmarks) return null;
    return comparePoses(recA.landmarks, recA.aspect, recB.landmarks, recB.aspect, {
      mirrorB: mode === 'mirror',
      alignRotation,
    });
  }, [recA, recB, mode, alignRotation]);

  if (photos.length < 2) {
    return (
      <div className={styles.canvasCard}>
        <div className={styles.emptyCamera}>
          <h2>Cần ít nhất 2 ảnh để so sánh</h2>
          <p>Hãy chụp thêm ảnh trong phiên để sử dụng các chế độ Side-by-side, Overlay, Slider và Mirror.</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div className={styles.controlDock}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
          <label className={styles.fieldRow}>
            Ảnh A (Xanh dương)
            <select className={styles.select} value={compareAId ?? ''} onChange={(e) => setCompareAId(e.target.value || null)}>
              <option value="">Chọn ảnh A</option>
              {photos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.fieldRow}>
            Ảnh B (Cam)
            <select className={styles.select} value={compareBId ?? ''} onChange={(e) => setCompareBId(e.target.value || null)}>
              <option value="">Chọn ảnh B</option>
              {photos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className={styles.modeRow}>
          <div className={styles.chipGroup}>
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`${styles.chip} ${mode === m.id ? styles.chipActive : ''}`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`${styles.chip} ${alignRotation ? styles.chipActive : ''}`}
            onClick={() => setAlignRotation((v) => !v)}
          >
            Căn chỉnh xoay (Procrustes)
          </button>
        </div>

        {mode === 'overlay' && (
          <label className={styles.fieldRow}>
            Độ trong suốt ảnh B ({Math.round(opacity * 100)}%)
            <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
          </label>
        )}

        {mode === 'slider' && (
          <label className={styles.fieldRow}>
            Vị trí thanh trượt ({sliderPos}%)
            <input type="range" min={0} max={100} value={sliderPos} onChange={(e) => setSliderPos(Number(e.target.value))} />
          </label>
        )}
      </div>

      <div className={styles.splitGrid}>
        <div className={styles.canvasCard} style={{ padding: 10 }}>
          {(mode === 'side-by-side' || mode === 'mirror') && (
            <div className={styles.comparePair}>
              <div className={styles.compareBox}>{urlA && <img src={urlA} alt="Ảnh A" />}</div>
              <div className={styles.compareBox}>
                {urlB && (
                  <img
                    src={urlB}
                    alt="Ảnh B"
                    style={mode === 'mirror' ? { transform: 'scaleX(-1)' } : undefined}
                  />
                )}
              </div>
            </div>
          )}

          {mode === 'overlay' && (
            <div className={styles.compareBox} style={{ width: '100%', maxHeight: 440 }}>
              {urlA && <img src={urlA} alt="Ảnh A" />}
              {urlB && (
                <img
                  src={urlB}
                  alt="Ảnh B"
                  style={{ position: 'absolute', inset: 0, opacity }}
                />
              )}
            </div>
          )}

          {mode === 'slider' && (
            <div className={styles.compareBox} style={{ width: '100%', maxHeight: 440 }}>
              {urlA && <img src={urlA} alt="Ảnh A" />}
              {urlB && (
                <img
                  src={urlB}
                  alt="Ảnh B"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    clipPath: `inset(0 ${100 - sliderPos}% 0 0)`,
                  }}
                />
              )}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: `${sliderPos}%`,
                  width: 2,
                  background: '#facc15',
                }}
              />
            </div>
          )}

          {mode === 'skeleton-only' && (
            <svg viewBox="0 0 1 1" style={{ width: '100%', maxWidth: 420, aspectRatio: '1 / 1', background: '#0e1116' }}>
              {recA?.landmarks &&
                POSE_CONNECTIONS.map(([a, b]) => {
                  const pa = recA.landmarks![a];
                  const pb = recA.landmarks![b];
                  if (!pa || !pb) return null;
                  return <line key={`a-${a}-${b}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="#38BDF8" strokeWidth="0.008" />;
                })}
              {recB?.landmarks &&
                POSE_CONNECTIONS.map(([a, b]) => {
                  const pa = recB.landmarks![a];
                  const pb = recB.landmarks![b];
                  if (!pa || !pb) return null;
                  return <line key={`b-${a}-${b}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="#F59E0B" strokeWidth="0.008" strokeDasharray="0.016 0.01" />;
                })}
            </svg>
          )}
        </div>

        <aside className={styles.inspectorCard}>
          <h3 className={styles.sectionHeading}>So sánh góc khớp chuẩn hóa</h3>
          {comparison ? (
            <>
              <div style={{ fontSize: 13 }}>
                Độ tương đồng hình học:{' '}
                <strong>{comparison.geometricSimilarity !== null ? `${comparison.geometricSimilarity}%` : '—'}</strong>
              </div>
              <table className={styles.metricTable}>
                <thead>
                  <tr>
                    <th>Khớp</th>
                    <th>A</th>
                    <th>B</th>
                    <th>Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.jointRows.map((row) => (
                    <tr key={row.id}>
                      <th>{row.label}</th>
                      <td>{row.angleA !== null ? `${row.angleA.toFixed(0)}°` : '—'}</td>
                      <td>{row.angleB !== null ? `${row.angleB.toFixed(0)}°` : '—'}</td>
                      <td>{row.deltaDeg !== null ? `${row.deltaDeg > 0 ? '+' : ''}${row.deltaDeg.toFixed(0)}°` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--pl-ink-muted)' }}>
              Cả hai ảnh cần có dữ liệu pose 33 điểm mốc để tính bảng so sánh góc khớp.
            </p>
          )}
          <p className={styles.disclaimer}>
            Điểm tương đồng hình học dùng sau chuẩn hóa hông–thân người, không phải điểm chất lượng kỹ thuật thi đấu chính thức.
          </p>
        </aside>
      </div>
    </div>
  );
}
