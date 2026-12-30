import { useMemo, useState } from 'react';
import { AlertTriangle, Crosshair } from 'lucide-react';
import {
  HAND_IMAGE_STRIDE,
  HAND_LANDMARK_COUNT,
  HAND_WORLD_STRIDE,
  POSE_IMAGE_STRIDE,
  POSE_LANDMARK_COUNT,
  POSE_WORLD_STRIDE,
  type LandmarkGroup,
  type MotionSequence,
  type SelectedLandmark,
  type TechniqueAgent,
} from '../types';
import { getLandmarkName } from '../core/landmark-names';
import styles from '../styles/motionReplay.module.scss';

interface LandmarkInspectorPanelProps {
  sequence: MotionSequence;
  frameIdx: number;
  selectedLandmark: SelectedLandmark | null;
  hoveredLandmark: SelectedLandmark | null;
  onSelectLandmark: (lm: SelectedLandmark | null) => void;
  warnings: readonly string[];
}

interface LandmarkReadout {
  index: number;
  name: string;
  x: number;
  y: number;
  z: number;
  wx: number;
  wy: number;
  wz: number;
  visibility: number;
}

const TECH_META: Record<TechniqueAgent, { short: string; cardClass: string }> = {
  STANCE: { short: 'Tấn', cardClass: styles.techCardStance },
  ARM: { short: 'Tay', cardClass: styles.techCardArm },
  KICK: { short: 'Chân', cardClass: styles.techCardKick },
};

function getPhaseBadgeClass(phase: string | null): string {
  switch ((phase ?? '').toUpperCase()) {
    case 'START':
      return styles.phaseStart;
    case 'PREPARING':
      return styles.phasePreparing;
    case 'CHAMBER':
      return styles.phaseChamber;
    case 'EXECUTING':
      return styles.phaseExecuting;
    case 'END':
      return styles.phaseEnd;
    case 'HOLD':
      return styles.phaseHold;
    case 'IDK':
      return styles.phaseIdk;
    default:
      return styles.phaseDefault;
  }
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(4) : '—';
}

function readLandmark(
  sequence: MotionSequence,
  frameIdx: number,
  group: LandmarkGroup,
  index: number,
): LandmarkReadout {
  if (group === 'pose') {
    const ib = (frameIdx * POSE_LANDMARK_COUNT + index) * POSE_IMAGE_STRIDE;
    const wb = (frameIdx * POSE_LANDMARK_COUNT + index) * POSE_WORLD_STRIDE;
    return {
      index,
      name: getLandmarkName(group, index),
      x: sequence.poseImage[ib],
      y: sequence.poseImage[ib + 1],
      z: sequence.poseImage[ib + 2],
      visibility: sequence.poseImage[ib + 3],
      wx: sequence.poseWorld[wb],
      wy: sequence.poseWorld[wb + 1],
      wz: sequence.poseWorld[wb + 2],
    };
  }
  const isLeft = group === 'leftHand';
  const imgBuf = isLeft ? sequence.leftHandImage : sequence.rightHandImage;
  const wrlBuf = isLeft ? sequence.leftHandWorld : sequence.rightHandWorld;
  const ib = (frameIdx * HAND_LANDMARK_COUNT + index) * HAND_IMAGE_STRIDE;
  const wb = (frameIdx * HAND_LANDMARK_COUNT + index) * HAND_WORLD_STRIDE;
  return {
    index,
    name: getLandmarkName(group, index),
    x: imgBuf[ib],
    y: imgBuf[ib + 1],
    z: imgBuf[ib + 2],
    visibility: imgBuf[ib + 3],
    wx: wrlBuf[wb],
    wy: wrlBuf[wb + 1],
    wz: wrlBuf[wb + 2],
  };
}

export function LandmarkInspectorPanel({
  sequence,
  frameIdx,
  selectedLandmark,
  hoveredLandmark,
  onSelectLandmark,
  warnings,
}: LandmarkInspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<LandmarkGroup>('pose');
  const [filterText, setFilterText] = useState('');

  const activeTarget = hoveredLandmark ?? selectedLandmark;
  const activeReadout = activeTarget
    ? readLandmark(sequence, frameIdx, activeTarget.group, activeTarget.index)
    : null;

  const frameMeta = sequence.frames[frameIdx];

  const listItems = useMemo(() => {
    const count = activeTab === 'pose' ? POSE_LANDMARK_COUNT : HAND_LANDMARK_COUNT;
    const q = filterText.trim().toLowerCase();
    const out: LandmarkReadout[] = [];
    for (let i = 0; i < count; i++) {
      const item = readLandmark(sequence, frameIdx, activeTab, i);
      if (q && !item.name.toLowerCase().includes(q) && !String(i).includes(q)) continue;
      out.push(item);
    }
    return out;
  }, [activeTab, filterText, frameIdx, sequence]);

  const activeByAgent: Record<TechniqueAgent, { label: string | null; side: string | null; phase: string | null }> = {
    STANCE: {
      label: frameMeta?.stanceLabel ?? null,
      side: frameMeta?.stanceSide ?? null,
      phase: frameMeta?.stancePhase ?? null,
    },
    ARM: {
      label: frameMeta?.armLabel ?? null,
      side: frameMeta?.armSide ?? null,
      phase: frameMeta?.armPhase ?? null,
    },
    KICK: {
      label: frameMeta?.kickLabel ?? null,
      side: frameMeta?.kickSide ?? null,
      phase: frameMeta?.kickPhase ?? null,
    },
  };

  return (
    <aside className={styles.inspectorCard} aria-label="Nhãn kỹ thuật và tọa độ landmark">
      {/* Live Technique State Cards (Tấn / Tay / Chân) */}
      <div className={styles.inspectorSection}>
        <div className={styles.inspectorHeaderRow}>
          <h3 className={styles.inspectorTitle}>Trạng thái kỹ thuật</h3>
          {frameMeta ? (
            <span className={styles.inspectorMetaPill} title={frameMeta.frameId}>
              {frameMeta.timestampMs.toFixed(0)} ms
            </span>
          ) : null}
        </div>
        <div className={styles.liveTechStack} role="status" aria-live="polite" data-testid="playhead-technique-bar">
          {(['STANCE', 'ARM', 'KICK'] as const).map((agent) => {
            const meta = TECH_META[agent];
            const item = activeByAgent[agent];
            const active = Boolean(item.label && item.label.toUpperCase() !== 'NONE');
            return (
              <div
                key={agent}
                className={`${styles.techCard} ${meta.cardClass} ${active ? styles.techCardActive : ''}`}
                data-testid={`live-state-${agent.toLowerCase()}`}
              >
                <div className={styles.techCardTopRow}>
                  <span className={styles.techCardAgent}>
                    {meta.short} · {agent}
                  </span>
                  {active ? (
                    <div className={styles.techCardBadges}>
                      {item.side ? <span className={styles.sidePill}>{item.side}</span> : null}
                      {item.phase ? (
                        <span className={`${styles.phasePill} ${getPhaseBadgeClass(item.phase)}`}>
                          {item.phase}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {active ? (
                  <strong className={styles.techCardName}>{item.label}</strong>
                ) : (
                  <span className={styles.techCardNone}>NONE</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Focused landmark detail */}
      <div className={styles.inspectorSection}>
        <h3 className={styles.inspectorTitle}>
          <Crosshair size={13} aria-hidden="true" />
          <span>Điểm mốc đang chọn</span>
        </h3>
        {activeReadout && activeTarget ? (
          <div className={styles.selectedBox} data-testid="selected-landmark-info">
            <div className={styles.selectedHeader}>
              <span className={styles.selectedName}>
                #{activeReadout.index} · {activeReadout.name}
              </span>
              <span className={styles.selectedGroup}>
                {activeTarget.group === 'pose'
                  ? 'Cơ thể'
                  : activeTarget.group === 'leftHand'
                    ? 'Tay trái'
                    : 'Tay phải'}
              </span>
            </div>
            <div className={styles.coordColumns}>
              <div>
                <span className={styles.coordLabel}>Ảnh 2D</span>
                <span className={styles.coordVal}>x:{fmt(activeReadout.x)}</span>
                <span className={styles.coordVal}>y:{fmt(activeReadout.y)}</span>
                <span className={styles.coordVal}>z:{fmt(activeReadout.z)}</span>
              </div>
              <div>
                <span className={styles.coordLabel}>Không gian 3D (m)</span>
                <span className={styles.coordVal}>x:{fmt(activeReadout.wx)}</span>
                <span className={styles.coordVal}>y:{fmt(activeReadout.wy)}</span>
                <span className={styles.coordVal}>z:{fmt(activeReadout.wz)}</span>
              </div>
            </div>
            {Number.isFinite(activeReadout.visibility) ? (
              <div className={styles.visRow}>
                <span className={styles.coordLabel}>Độ tin cậy</span>
                <div className={styles.visTrack}>
                  <div
                    className={styles.visFill}
                    style={{ width: `${Math.max(0, Math.min(100, activeReadout.visibility * 100))}%` }}
                  />
                </div>
                <span className={styles.visText}>{Math.round(activeReadout.visibility * 100)}%</span>
              </div>
            ) : null}
          </div>
        ) : (
          <p className={styles.emptyInspectorHint}>
            Rê chuột hoặc nhấn vào khớp trên khung xương để xem tọa độ.
          </p>
        )}
      </div>

      {/* Landmark browser (scrolls internally so the page stays 1-screen) */}
      <div className={styles.inspectorListSection}>
        <div className={styles.tabRow} role="tablist" aria-label="Nhóm điểm mốc">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pose'}
            className={`${styles.tabBtn} ${activeTab === 'pose' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('pose')}
          >
            Cơ thể (33)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'leftHand'}
            className={`${styles.tabBtn} ${activeTab === 'leftHand' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('leftHand')}
          >
            Trái (21)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'rightHand'}
            className={`${styles.tabBtn} ${activeTab === 'rightHand' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('rightHand')}
          >
            Phải (21)
          </button>
        </div>

        <input
          type="search"
          className={styles.searchInput}
          placeholder="Lọc tên hoặc chỉ số..."
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          aria-label="Lọc danh sách điểm mốc"
        />

        <div className={styles.landmarkList}>
          {listItems.map((item) => {
            const isSelected =
              selectedLandmark?.group === activeTab && selectedLandmark.index === item.index;
            const hasVis = Number.isFinite(item.visibility);
            return (
              <button
                key={`${activeTab}-${item.index}`}
                type="button"
                className={`${styles.landmarkRow} ${isSelected ? styles.landmarkRowActive : ''}`}
                onClick={() => onSelectLandmark({ group: activeTab, index: item.index })}
                data-testid={`landmark-row-${activeTab}-${item.index}`}
              >
                <span className={styles.lmIdx}>{item.index}</span>
                <span className={styles.lmName}>{item.name}</span>
                <span className={styles.lmVis}>
                  {hasVis ? `${Math.round(item.visibility * 100)}%` : fmt(item.wx)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dataset warnings */}
      {warnings.length > 0 ? (
        <details className={styles.warningsBox}>
          <summary className={styles.warningsSummary}>
            <AlertTriangle size={13} aria-hidden="true" />
            <span>{warnings.length} cảnh báo dữ liệu</span>
          </summary>
          <ul className={styles.warningsList}>
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </aside>
  );
}
