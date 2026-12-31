import { useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Play } from 'lucide-react';
import type { ScoreReport } from '../core/scoring';
import { KIND_LABEL, faultText, subjectLabel, visibleAt } from '../core/deductions';
import type { Deduction } from '../core/deductions';
import { FAULTS, FAULT_GROUPS, canonicalFaultId } from '../core/rules';
import type { FaultGroup } from '../core/rules';
import { stanceDesc, stanceName, techGloss, techName } from '../core/names';
import type { SessionSummary, SkeletonTrack } from '../pipeline/session';
import { FixList } from './FixList';
import { ReviewList } from './ReviewList';
import type { Review } from './ReviewList';
import { reviewable } from '../core/review';
import { MeasurementDiagnostics } from './SessionPanel';
import { mmss } from './format';
import { ScoreCautions, ScoreHeadline, ScoreParts } from './ScoreSummary';
import styles from './styles/inspector.module.scss';

export type InspectorTab = 'overview' | 'review' | 'deds' | 'stances' | 'techs';

interface Props {
  report: ScoreReport;
  summary?: SessionSummary | null;
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  /** Replay controls; absent when there is no video to jump into. */
  replay?: { track: SkeletonTrack; time: number; seek: (t: number) => void };
  /** Run remarks and diagnostics, at the end of the overview. */
  footer?: ReactNode;
  /** Decisions on the faults; absent when the report was not graded with the model. */
  review?: Review;
}

interface Row {
  key: string;
  t: number;
  active: boolean;
  title: ReactNode;
  lines: string[];
  points?: number;
}

/** A time-ordered list. With a replay, each row is a button that jumps the video there. */
function Rows({ rows, seek, empty }: { rows: Row[]; seek?: (t: number) => void; empty: string }) {
  if (!rows.length) return <p className={styles.note}>{empty}</p>;
  return (
    <ol className={styles.rows}>
      {rows.map((r) => {
        const body = (
          <>
            <span className={styles.time}>
              {seek && <Play size={10} aria-hidden="true" />}
              {mmss(r.t)}
            </span>
            <span className={styles.text}>
              <b>{r.title}</b>
              {r.lines.map((l) => (
                <span key={l}>{l}</span>
              ))}
            </span>
            {r.points !== undefined && <em data-major={r.points > 0.2 || undefined}>−{r.points.toFixed(1)}</em>}
          </>
        );
        return (
          <li key={r.key} data-active={r.active || undefined}>
            {seek ? (
              <button type="button" onClick={() => seek(r.t)}>
                {body}
              </button>
            ) : (
              <div>{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const FAULT_GROUP_BY_ID = new Map<string, FaultGroup>(FAULTS.map((f) => [f.id, f.group]));
const deductionGroup = (d: Deduction): FaultGroup | null => {
  const key = d.issues[0]?.key;
  if (!key) return null;
  return FAULT_GROUP_BY_ID.get(canonicalFaultId(key)) ?? null;
};

/** The one place results are read, beside the video: score on top, then tabs. Only the tab body scrolls. */
export function Inspector({ report, summary, tab, onTabChange, replay, footer, review }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [groupFilter, setGroupFilter] = useState<'all' | FaultGroup>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | 0.1 | 0.3>('all');
  const d = report.detail;
  const allDeds = d?.deductions ?? [];
  const filteredDeds = allDeds.filter((x) => {
    if (groupFilter !== 'all' && deductionGroup(x) !== groupFilter) return false;
    if (levelFilter === 0.1 && x.points > 0.2) return false;
    if (levelFilter === 0.3 && x.points <= 0.2) return false;
    return true;
  });
  const time = replay?.time ?? -10;
  const playing = d ? new Set(visibleAt(d.deductions, time)) : null;
  const tabs: [InspectorTab, string, number | null][] = [
    ['overview', 'Tổng quan', null],
    // only reports graded with the model have suggestions to rule on
    ...(review && review.base.detail?.pending ? [['review', 'Duyệt', reviewable(review.base).length] as [InspectorTab, string, number]] : []),
    ['deds', 'Lỗi', allDeds.length],
    ['stances', 'Thế tấn', d?.holds.length ?? 0],
    ['techs', 'Đòn', d?.techniques.length ?? 0],
  ];

  const select = (next: InspectorTab) => {
    onTabChange(next);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = tabs.findIndex(([k]) => k === tab);
    const next = (i + step + tabs.length) % tabs.length;
    select(tabs[next][0]);
    e.currentTarget.querySelectorAll('button')[next]?.focus();
  };

  return (
    <div className={styles.inspector}>
      <div className={styles.head}>
        <ScoreHeadline report={report} />
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Chi tiết kết quả" onKeyDown={onKeyDown}>
        {tabs.map(([k, name, n]) => (
          <button key={k} id={`pm-tab-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls="pm-tabpanel" tabIndex={tab === k ? 0 : -1} onClick={() => select(k)}>
            {name}
            {n !== null && <small>{n}</small>}
          </button>
        ))}
      </div>

      <div ref={bodyRef} className={styles.body} id="pm-tabpanel" role="tabpanel" aria-labelledby={`pm-tab-${tab}`}>
        {tab === 'overview' && (
          <>
            <ScoreParts report={report} />
            <ScoreCautions report={report} summary={summary} />
            {replay && <FixList report={report} track={replay.track} onSeek={replay.seek} />}
            <MeasurementDiagnostics report={report} time={time} seek={replay?.seek} />
            {footer}
          </>
        )}
        {review && tab === 'review' && <ReviewList review={review} seek={replay?.seek} />}
        {d && tab === 'deds' && (
          <>
            {allDeds.length > 0 && (
              <div className={styles.filters} role="group" aria-label="Bộ lọc lỗi">
                <div className={styles.filterGroup}>
                  {(['all', ...FAULT_GROUPS] as const).map((g) => {
                    const count = g === 'all' ? allDeds.length : allDeds.filter((x) => deductionGroup(x) === g).length;
                    return (
                      <button
                        key={g}
                        type="button"
                        className={styles.chip}
                        aria-pressed={groupFilter === g}
                        onClick={() => setGroupFilter(g)}
                      >
                        {g === 'all' ? 'Tất cả' : g} <small>{count}</small>
                      </button>
                    );
                  })}
                </div>
                <div className={styles.filterGroup}>
                  {([
                    ['all', 'Mọi mức'],
                    [0.1, '0.1'],
                    [0.3, '0.3'],
                  ] as const).map(([lv, label]) => {
                    const count =
                      lv === 'all'
                        ? allDeds.length
                        : lv === 0.1
                          ? allDeds.filter((x) => x.points <= 0.2).length
                          : allDeds.filter((x) => x.points > 0.2).length;
                    return (
                      <button
                        key={String(lv)}
                        type="button"
                        className={styles.chip}
                        data-major={lv === 0.3 || undefined}
                        aria-pressed={levelFilter === lv}
                        onClick={() => setLevelFilter(lv)}
                      >
                        {label} <small>{count}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <Rows
              seek={replay?.seek}
              empty={
                allDeds.length === 0
                  ? 'Không có điểm trừ trong những gì camera nhìn thấy.'
                  : 'Không có lỗi khớp bộ lọc đang chọn.'
              }
              rows={filteredDeds.map((x, i) => ({
                key: `${x.t}-${i}`,
                t: x.t,
                active: playing?.has(x) ?? false,
                title: `${KIND_LABEL[x.kind]}${subjectLabel(x) ? `: ${subjectLabel(x)}` : ''}`,
                lines: x.issues.map(faultText),
                points: x.points,
              }))}
            />
          </>
        )}
        {d && tab === 'stances' && (
          <Rows
            seek={replay?.seek}
            empty="Không nhận diện được thế tấn nào."
            rows={d.holds.map((h, i) => ({
              key: `${h.t0}-${i}`,
              t: h.tJudge ?? h.t0,
              active: time >= h.t0 && time <= h.t1,
              title: `${stanceName(h.stance)}${h.stance.sure ? '' : ' (ước lượng)'}`,
              lines: [
                `Gối ${Math.round(h.stance.frontKnee)}°/${Math.round(h.stance.backKnee)}°, trọng lượng ${Math.round(h.stance.weight * 100)}%, hạ ${Math.round(h.stance.drop)} cm, lắc ${h.sway === null ? '–' : h.sway.toFixed(1)} cm`,
                stanceDesc[h.stance.name] ?? '',
              ].filter(Boolean),
            }))}
          />
        )}
        {d && tab === 'techs' && (
          <Rows
            seek={replay?.seek}
            empty="Không nhận diện được đòn nào."
            rows={d.techniques.map((x, i) => ({
              key: `${x.t}-${i}`,
              t: x.t,
              active: time >= x.t - 0.2 && time <= x.t + 0.6,
              title: `${techName(x)} (${techGloss[x.name] ?? 'đòn'}, ${x.tip.endsWith('L') ? 'trái' : 'phải'})`,
              lines: [`Tốc độ ${x.speed.toFixed(1)} m/s, sức mạnh ${x.power}`, ...x.issues.map((y) => faultText(y))],
            }))}
          />
        )}
        <p className={styles.disclaimer}>Ước tính từ video, không phải điểm của giám khảo.{d?.form ? '' : ' Chưa gồm điểm trừ theo biên đạo bài quyền.'}</p>
      </div>
    </div>
  );
}
