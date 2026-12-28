import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Download,
  Eye,
  EyeOff,
  Filter,
  Merge,
  Pause,
  Play,
  Plus,
  Scissors,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ARM_LABELS, KICK_LABELS, SIDES, STANCE_LABELS, type Side } from '../../poomsae-templates/types';
import {
  generateTechniqueEventId,
  getSameAgentBounds,
  resolveSameAgentOverlaps,
} from '../auto/alignment-labeler';
import { computeAdaptiveSegments } from '../auto/adaptive-cutter';
import { buildAutoDatasetZip } from '../auto/auto-export';
import type {
  AgentType,
  AutoVideoSession,
  DatasetExportMode,
  ReviewStatus,
  TechniqueEvent,
} from '../auto/types';
import { formatTimecode } from '../core/segments';
import styles from '../styles/photoLab.module.scss';

// Standard MediaPipe Pose skeleton connections (33 pose landmarks only, no hand landmarks)
const POSE_CONNECTIONS: readonly [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [28, 30], [30, 32],
];

interface AnnotationReviewViewProps {
  session: AutoVideoSession;
  onUpdateSession: (next: AutoVideoSession) => void;
  exportMode: DatasetExportMode;
  reverseMode?: boolean;
}

function getLabelOptions(agentType: AgentType): readonly string[] {
  if (agentType === 'STANCE') return STANCE_LABELS;
  if (agentType === 'ARM') return ARM_LABELS;
  return KICK_LABELS;
}

function statusLabel(status: ReviewStatus): string {
  switch (status) {
    case 'VERIFIED':
      return 'Đã xác nhận';
    case 'NEEDS_REVIEW':
      return 'Cần duyệt';
    case 'UNSUPPORTED_LABEL':
      return 'Chưa hỗ trợ';
    case 'REJECTED':
      return 'Đã loại';
    default:
      return 'Đề xuất';
  }
}

function resolveEventPhaseAtFrame(ev: TechniqueEvent, frameIndex: number): string {
  if (frameIndex === ev.startFrame) return 'START';
  if (frameIndex === ev.completionFrame) return 'END';
  if (frameIndex > ev.startFrame && frameIndex < ev.completionFrame) return 'EXECUTING';
  if (
    ev.agentType === 'KICK' &&
    ev.retractionEndFrame !== undefined &&
    frameIndex > ev.completionFrame &&
    frameIndex <= ev.retractionEndFrame
  ) {
    return 'EXECUTING';
  }
  return 'HOLD';
}

function getAgentDisplayName(agent: AgentType): string {
  if (agent === 'STANCE') return 'Tấn';
  if (agent === 'ARM') return 'Tay';
  return 'Chân';
}

function getPhaseBadgeClass(phase: string): string {
  switch (phase.toUpperCase()) {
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
      return styles.pillInfo;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AnnotationReviewView({
  session,
  onUpdateSession,
  exportMode,
  reverseMode = false,
}: AnnotationReviewViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const reviewRootRef = useRef<HTMLDivElement>(null);

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    session.events[0]?.eventId ?? null,
  );
  const [onlyUncertain, setOnlyUncertain] = useState(false);
  const [agentFilter, setAgentFilter] = useState<'ALL' | AgentType>('ALL');
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [videoReadyTick, setVideoReadyTick] = useState(0);
  const [splitPercent, setSplitPercent] = useState(50);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const [energyVisible, setEnergyVisible] = useState<Record<AgentType, boolean>>({
    STANCE: true,
    ARM: true,
    KICK: true,
  });

  const toggleEnergyLine = (agent: AgentType) => {
    setEnergyVisible((prev) => ({ ...prev, [agent]: !prev[agent] }));
  };

  type DragState =
    | { kind: 'scrub' }
    | {
        kind: 'move' | 'resize-start' | 'resize-end';
        eventId: string;
        originClientX: number;
        laneWidth: number;
        origStart: number;
        origCompletion: number;
        origEnd: number;
        origRetraction?: number;
      };
  const dragRef = useRef<DragState | null>(null);
  const latestEventsRef = useRef<TechniqueEvent[]>(session.events);
  useEffect(() => {
    latestEventsRef.current = session.events;
  }, [session.events]);

  const totalFrames = Math.max(1, session.frames.length);
  const maxFrameIndex = totalFrames - 1;
  const durationMs = Math.max(1, session.segmentation.durationMs || session.durationSec * 1000);

  const centerPlayheadInTimeline = useCallback(
    (frameIdx: number) => {
      const container = timelineScrollRef.current;
      if (!container) return;
      const ratio = frameIdx / Math.max(1, maxFrameIndex);
      const targetX = ratio * container.scrollWidth;
      container.scrollLeft = Math.max(0, targetX - container.clientWidth * 0.5);
    },
    [maxFrameIndex],
  );

  const currentFrameIndex = useMemo(() => {
    const targetMs = currentTimeSec * 1000;
    let best = 0;
    let minDiff = Infinity;
    for (let i = 0; i < session.frames.length; i++) {
      const diff = Math.abs(session.frames[i].timestampMs - targetMs);
      if (diff < minDiff) {
        minDiff = diff;
        best = i;
      }
    }
    return best;
  }, [currentTimeSec, session.frames]);

  const activeAtPlayhead = useMemo(() => {
    const currentFrame = session.frames[currentFrameIndex];
    const pick = (agent: AgentType) => {
      const exactCsvPhase = currentFrame?.framePhases?.[agent] ?? null;
      const matches = session.events.filter((ev) => {
        if (ev.agentType !== agent || ev.reviewStatus === 'REJECTED') return false;
        const maxEnd =
          ev.agentType === 'KICK'
            ? Math.max(ev.endFrame, ev.retractionEndFrame ?? ev.endFrame)
            : ev.endFrame;
        return currentFrameIndex >= ev.startFrame && currentFrameIndex <= maxEnd;
      });
      if (matches.length === 0) return null;
      const ev = matches.sort((a, b) => b.startFrame - a.startFrame || b.confidence - a.confidence)[0];
      return {
        event: ev,
        phase: exactCsvPhase ?? resolveEventPhaseAtFrame(ev, currentFrameIndex),
      };
    };

    return {
      STANCE: pick('STANCE'),
      ARM: pick('ARM'),
      KICK: pick('KICK'),
    };
  }, [currentFrameIndex, session.events, session.frames]);

  // Auto-scroll horizontal timeline to keep playhead visible when zoomed in
  useEffect(() => {
    if (!followPlayhead || timelineZoom <= 1) return;
    const container = timelineScrollRef.current;
    if (!container) return;
    const ratio = currentFrameIndex / Math.max(1, maxFrameIndex);
    const playheadX = ratio * container.scrollWidth;
    const leftEdge = container.scrollLeft;
    const rightEdge = leftEdge + container.clientWidth;
    const margin = Math.min(80, container.clientWidth * 0.15);
    if (playheadX < leftEdge + margin || playheadX > rightEdge - margin) {
      container.scrollLeft = Math.max(0, playheadX - container.clientWidth * 0.5);
    }
  }, [currentFrameIndex, followPlayhead, maxFrameIndex, timelineZoom]);

  // Draw pose skeleton overlay mapped strictly to the rendered `object-fit: contain` video rectangle
  useEffect(() => {
    const canvas = overlayRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = (canvas.width = video.clientWidth || 640);
    const h = (canvas.height = video.clientHeight || 360);
    ctx.clearRect(0, 0, w, h);

    const frame = session.frames[currentFrameIndex];
    if (!frame || !frame.poseDetected) return;

    let drawX = 0;
    let drawY = 0;
    let drawW = w;
    let drawH = h;
    if (video.videoWidth > 0 && video.videoHeight > 0 && w > 0 && h > 0) {
      const videoRatio = video.videoWidth / video.videoHeight;
      const boxRatio = w / h;
      if (videoRatio > boxRatio) {
        drawW = w;
        drawH = w / videoRatio;
        drawY = (h - drawH) * 0.5;
      } else {
        drawH = h;
        drawW = h * videoRatio;
        drawX = (w - drawW) * 0.5;
      }
    }

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    for (const [a, b] of POSE_CONNECTIONS) {
      const pa = frame.landmarks[a];
      const pb = frame.landmarks[b];
      if (!pa || !pb || pa.x === null || pa.y === null || pb.x === null || pb.y === null) continue;
      if ((pa.visibility ?? 1) < 0.35 || (pb.visibility ?? 1) < 0.35) continue;
      ctx.beginPath();
      ctx.moveTo(drawX + pa.x * drawW, drawY + pa.y * drawH);
      ctx.lineTo(drawX + pb.x * drawW, drawY + pb.y * drawH);
      ctx.stroke();
    }

    for (let i = 0; i < frame.landmarks.length; i++) {
      const pt = frame.landmarks[i];
      if (!pt || pt.x === null || pt.y === null || (pt.visibility ?? 1) < 0.35) continue;
      const isLeft = [11, 13, 15, 23, 25, 27, 29, 31].includes(i);
      ctx.fillStyle = isLeft ? '#34d399' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(drawX + pt.x * drawW, drawY + pt.y * drawH, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [currentFrameIndex, session.frames, videoReadyTick]);

  const seekToFrame = useCallback(
    (frameIdx: number) => {
      const clamped = Math.max(0, Math.min(maxFrameIndex, frameIdx));
      const ms = session.frames[clamped]?.timestampMs ?? 0;
      const sec = ms / 1000;
      if (videoRef.current) {
        videoRef.current.currentTime = sec;
      }
      setCurrentTimeSec(sec);
    },
    [maxFrameIndex, session.frames],
  );

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const applyEvents = useCallback(
    (nextEvents: TechniqueEvent[]) => {
      const sorted = resolveSameAgentOverlaps(nextEvents);
      if (reverseMode) {
        onUpdateSession({
          ...session,
          events: sorted,
        });
        return;
      }
      const { combinations, segments } = computeAdaptiveSegments({
        videoId: session.videoId,
        frames: session.frames,
        events: sorted,
        config: session.cutConfig,
      });
      onUpdateSession({
        ...session,
        events: sorted,
        combinations,
        segments,
      });
    },
    [onUpdateSession, reverseMode, session],
  );

  // Convert clientX over the timeline lane into clamped frame index
  const clientXToFrame = useCallback(
    (clientX: number): number => {
      const el = laneRef.current;
      if (!el) return currentFrameIndex;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.round(ratio * maxFrameIndex);
    },
    [currentFrameIndex, maxFrameIndex],
  );

  // Global pointer move / up handler for smooth 60fps scrubbing, moving, and resizing chips
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      if (drag.kind === 'scrub') {
        seekToFrame(clientXToFrame(e.clientX));
        return;
      }

      const deltaPx = e.clientX - drag.originClientX;
      const deltaFrames = Math.round((deltaPx / Math.max(1, drag.laneWidth)) * maxFrameIndex);
      if (deltaFrames === 0 && drag.origStart === latestEventsRef.current.find((ev) => ev.eventId === drag.eventId)?.startFrame) {
        return;
      }

      const nextEvents = latestEventsRef.current.map((ev) => {
        if (ev.eventId !== drag.eventId) return ev;

        // Enforce no-overlap rule within the same agent track (STANCE / ARM / KICK)
        const { minFrame, maxFrame } = getSameAgentBounds(latestEventsRef.current, ev, maxFrameIndex);

        if (drag.kind === 'move') {
          const spanLen = Math.max(1, Math.min(maxFrame - minFrame, drag.origEnd - drag.origStart));
          const compOffset = drag.origCompletion - drag.origStart;
          const nextStart = Math.max(minFrame, Math.min(maxFrame - spanLen, drag.origStart + deltaFrames));
          const nextEnd = nextStart + spanLen;
          const nextComp = Math.max(nextStart, Math.min(nextEnd, nextStart + compOffset));
          const nextRetract =
            drag.origRetraction !== undefined
              ? Math.max(nextEnd, Math.min(maxFrame, drag.origRetraction + (nextStart - drag.origStart)))
              : undefined;
          return {
            ...ev,
            startFrame: nextStart,
            completionFrame: nextComp,
            endFrame: nextEnd,
            ...(nextRetract !== undefined ? { retractionEndFrame: nextRetract } : {}),
            reviewStatus: 'VERIFIED' as const,
          };
        }

        if (drag.kind === 'resize-start') {
          const nextStart = Math.max(minFrame, Math.min(drag.origEnd - 1, drag.origStart + deltaFrames));
          const nextComp = Math.max(nextStart, ev.completionFrame);
          return {
            ...ev,
            startFrame: nextStart,
            completionFrame: nextComp,
            reviewStatus: 'VERIFIED' as const,
          };
        }

        // resize-end
        const nextEnd = Math.max(drag.origStart + 1, Math.min(maxFrame, drag.origEnd + deltaFrames));
        const nextComp = Math.min(nextEnd, ev.completionFrame);
        return {
          ...ev,
          endFrame: nextEnd,
          completionFrame: nextComp,
          ...(ev.agentType === 'KICK' ? { retractionEndFrame: nextEnd } : {}),
          reviewStatus: 'VERIFIED' as const,
        };
      });

      const updated = nextEvents.find((ev) => ev.eventId === drag.eventId);
      if (updated) {
        seekToFrame(drag.kind === 'resize-end' ? updated.endFrame : updated.startFrame);
      }
      latestEventsRef.current = nextEvents;
      onUpdateSession({ ...session, events: nextEvents });
    };

    const onPointerUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      if (drag.kind !== 'scrub') {
        applyEvents(latestEventsRef.current);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [applyEvents, clientXToFrame, maxFrameIndex, onUpdateSession, seekToFrame, session]);

  const startChipDrag = (
    e: React.PointerEvent,
    ev: TechniqueEvent,
    kind: 'move' | 'resize-start' | 'resize-end',
  ) => {
    e.stopPropagation();
    const laneWidth = laneRef.current?.getBoundingClientRect().width || 600;
    setSelectedEventId(ev.eventId);
    dragRef.current = {
      kind,
      eventId: ev.eventId,
      originClientX: e.clientX,
      laneWidth,
      origStart: ev.startFrame,
      origCompletion: ev.completionFrame,
      origEnd: ev.endFrame,
      origRetraction: ev.retractionEndFrame,
    };
  };

  // Keyboard navigation: ArrowLeft/Right scrubs playhead (Shift = ±10f), Alt+Arrow moves selected event, Space plays/pauses
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        const step = e.shiftKey ? (e.altKey ? 5 : 10) : 1;

        if (e.altKey && selectedEventId) {
          const nextEvents = latestEventsRef.current.map((ev) => {
            if (ev.eventId !== selectedEventId) return ev;
            const { minFrame, maxFrame } = getSameAgentBounds(latestEventsRef.current, ev, maxFrameIndex);
            const len = Math.max(1, Math.min(maxFrame - minFrame, ev.endFrame - ev.startFrame));
            const compOff = ev.completionFrame - ev.startFrame;
            const nextStart = Math.max(minFrame, Math.min(maxFrame - len, ev.startFrame + dir * step));
            const nextEnd = nextStart + len;
            return {
              ...ev,
              startFrame: nextStart,
              completionFrame: Math.max(nextStart, Math.min(nextEnd, nextStart + compOff)),
              endFrame: nextEnd,
              ...(ev.retractionEndFrame !== undefined
                ? { retractionEndFrame: Math.max(nextEnd, Math.min(maxFrame, ev.retractionEndFrame + dir * step)) }
                : {}),
              reviewStatus: 'VERIFIED' as const,
            };
          });
          const moved = nextEvents.find((ev) => ev.eventId === selectedEventId);
          if (moved) seekToFrame(moved.startFrame);
          applyEvents(nextEvents);
        } else {
          seekToFrame(currentFrameIndex + dir * step);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyEvents, currentFrameIndex, maxFrameIndex, seekToFrame, selectedEventId]);

  const selectedEvent = useMemo(
    () => session.events.find((e) => e.eventId === selectedEventId) ?? null,
    [selectedEventId, session.events],
  );

  const filteredEvents = useMemo(() => {
    return session.events.filter((ev) => {
      if (agentFilter !== 'ALL' && ev.agentType !== agentFilter) return false;
      if (onlyUncertain && ev.reviewStatus !== 'NEEDS_REVIEW' && ev.reviewStatus !== 'UNSUPPORTED_LABEL') {
        return false;
      }
      return true;
    });
  }, [agentFilter, onlyUncertain, session.events]);

  const updateSelectedEvent = (patch: Partial<TechniqueEvent>) => {
    if (!selectedEvent) return;
    const next = session.events.map((ev) =>
      ev.eventId === selectedEvent.eventId ? { ...ev, ...patch } : ev,
    );
    applyEvents(next);
  };

  const handleBulkVerify = () => {
    const next = session.events.map((ev) =>
      ev.reviewStatus === 'AUTO_PROPOSED' ? { ...ev, reviewStatus: 'VERIFIED' as const } : ev,
    );
    applyEvents(next);
  };

  const handleAddEvent = (agentType: AgentType) => {
    const start = currentFrameIndex;
    const end = Math.min(maxFrameIndex, start + Math.max(4, Math.round(session.fps * 0.4)));
    const completion = Math.min(end, Math.round((start + end) / 2));
    const ev: TechniqueEvent = {
      eventId: generateTechniqueEventId(agentType),
      agentType,
      label: agentType === 'STANCE' ? 'AP_SEOGI' : agentType === 'ARM' ? 'MOMTONG_JIREUGI' : 'AP_CHAGI',
      side: 'LEFT',
      startFrame: start,
      completionFrame: completion,
      endFrame: end,
      confidence: 1,
      matchedTemplateStep: null,
      reviewStatus: 'VERIFIED',
      mismatchType: 'NONE',
      note: 'Thêm thủ công',
    };
    setSelectedEventId(ev.eventId);
    applyEvents([...session.events, ev]);
  };

  const handleSplitSelected = () => {
    if (!selectedEvent) return;
    if (selectedEvent.endFrame - selectedEvent.startFrame < 4) return;
    const mid = Math.floor((selectedEvent.startFrame + selectedEvent.endFrame) / 2);
    const first: TechniqueEvent = {
      ...selectedEvent,
      endFrame: mid,
      completionFrame: Math.min(mid, selectedEvent.completionFrame),
      reviewStatus: 'NEEDS_REVIEW',
    };
    const second: TechniqueEvent = {
      ...selectedEvent,
      eventId: generateTechniqueEventId(selectedEvent.agentType),
      startFrame: mid + 1,
      completionFrame: Math.max(mid + 1, Math.min(selectedEvent.endFrame, mid + 2)),
      endFrame: selectedEvent.endFrame,
      reviewStatus: 'NEEDS_REVIEW',
    };
    const next = session.events.flatMap((ev) =>
      ev.eventId === selectedEvent.eventId ? [first, second] : [ev],
    );
    applyEvents(next);
  };

  const handleMergeWithNext = () => {
    if (!selectedEvent) return;
    const sameAgent = session.events
      .filter((e) => e.agentType === selectedEvent.agentType && e.reviewStatus !== 'REJECTED')
      .sort((a, b) => a.startFrame - b.startFrame);
    const idx = sameAgent.findIndex((e) => e.eventId === selectedEvent.eventId);
    if (idx < 0 || idx >= sameAgent.length - 1) return;
    const nextEv = sameAgent[idx + 1];
    const merged: TechniqueEvent = {
      ...selectedEvent,
      endFrame: Math.max(selectedEvent.endFrame, nextEv.endFrame),
      completionFrame: Math.max(selectedEvent.completionFrame, nextEv.completionFrame),
      reviewStatus: 'NEEDS_REVIEW',
      note: `Đã gộp với ${nextEv.eventId}`,
    };
    const next = session.events
      .filter((ev) => ev.eventId !== nextEv.eventId)
      .map((ev) => (ev.eventId === selectedEvent.eventId ? merged : ev));
    applyEvents(next);
  };

  const handleDeleteSelected = () => {
    if (!selectedEvent) return;
    const next = session.events.filter((ev) => ev.eventId !== selectedEvent.eventId);
    setSelectedEventId(next[0]?.eventId ?? null);
    applyEvents(next);
  };

  const handleExportSingleSegment = (segmentId: string) => {
    const bundle = buildAutoDatasetZip({
      sessions: [session],
      mode: exportMode,
      onlySegment: { sessionId: session.id, segmentId },
    });
    triggerDownload(bundle.blob, bundle.filename);
  };

  // Build SVG polylines for Motion Energy chart (Upper, Lower, Root)
  const energySvg = useMemo(() => {
    const ms = session.segmentation.metrics;
    if (ms.length < 2) return null;
    const W = 1000;
    const H = 110;
    let maxE = 1;
    for (const m of ms) {
      maxE = Math.max(maxE, m.upperEnergy, m.lowerEnergy, m.rootEnergy);
    }
    const pts = (pick: (m: (typeof ms)[number]) => number) =>
      ms
        .map((m, idx) => {
          const x = (idx / Math.max(1, ms.length - 1)) * W;
          const y = H - (pick(m) / maxE) * (H - 12) - 6;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return {
      W,
      H,
      upper: pts((m) => m.upperEnergy),
      lower: pts((m) => m.lowerEnergy),
      root: pts((m) => m.rootEnergy),
    };
  }, [session.segmentation.metrics]);

  const pct = (frameIdx: number) => `${(frameIdx / Math.max(1, maxFrameIndex)) * 100}%`;

  const uncertainCount = useMemo(
    () =>
      session.events.filter(
        (e) => e.reviewStatus === 'NEEDS_REVIEW' || e.reviewStatus === 'UNSUPPORTED_LABEL',
      ).length,
    [session.events],
  );

  const jumpToNextUncertain = () => {
    const list = session.events.filter(
      (e) => e.reviewStatus === 'NEEDS_REVIEW' || e.reviewStatus === 'UNSUPPORTED_LABEL',
    );
    if (list.length === 0) return;
    const curIdx = list.findIndex((e) => e.eventId === selectedEventId);
    const next = list[(curIdx + 1) % list.length];
    setSelectedEventId(next.eventId);
    seekToFrame(next.startFrame);
  };

  // Redraw pose skeleton overlay when video container resizes (e.g. splitter drag)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setVideoReadyTick((t) => t + 1);
    });
    ro.observe(video);
    return () => ro.disconnect();
  }, []);

  const startSplitResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsResizingSplit(true);
    const onMove = (ev: PointerEvent) => {
      const root = reviewRootRef.current;
      if (!root) return;
      const rect = root.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.max(22, Math.min(72, pct)));
    };
    const onUp = () => {
      setIsResizingSplit(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      ref={reviewRootRef}
      className={`${styles.reviewRoot} ${isResizingSplit ? styles.reviewRootResizing : ''}`}
      style={{ '--pl-split-left': `${splitPercent}%` } as React.CSSProperties}
      data-testid="annotation-review-view"
    >
      {/* Top video preview + pose skeleton overlay */}
      <div className={styles.reviewTopGrid}>
        <div className={styles.reviewVideoCard}>
          <div className={styles.videoOverlayStage}>
            <video
              ref={videoRef}
              src={session.videoUrl}
              className={styles.videoEl}
              muted
              playsInline
              onLoadedMetadata={() => setVideoReadyTick((t) => t + 1)}
              onTimeUpdate={() => {
                if (videoRef.current) setCurrentTimeSec(videoRef.current.currentTime);
              }}
              onEnded={() => setIsPlaying(false)}
            />
            <canvas ref={overlayRef} className={styles.poseOverlayCanvas} />
          </div>
          <div className={styles.transportRow}>
            <Button variant="secondary" size="sm" onClick={togglePlay}>
              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
              <span>{isPlaying ? 'Tạm dừng' : 'Phát'}</span>
            </Button>
            <span className={styles.timeReadout}>
              {formatTimecode(currentTimeSec)} · Frame {currentFrameIndex}/{maxFrameIndex}
            </span>
            <Button variant="ghost" size="sm" onClick={jumpToNextUncertain} disabled={uncertainCount === 0}>
              <Filter size={14} />
              <span>Cần duyệt ({uncertainCount})</span>
            </Button>
          </div>
        </div>

        {/* Selected event editor */}
        <div className={styles.eventEditorCard}>
          <div className={styles.editorHeader}>
            <h3 className={styles.sectionTitle}>Chỉnh sửa Technique Event</h3>
            <div className={styles.editorAddRow}>
              <Button variant="ghost" size="sm" onClick={() => handleAddEvent('STANCE')}>
                <Plus size={12} /> Tấn
              </Button>
              <Button variant="ghost" size="sm" onClick={() => handleAddEvent('ARM')}>
                <Plus size={12} /> Tay
              </Button>
              <Button variant="ghost" size="sm" onClick={() => handleAddEvent('KICK')}>
                <Plus size={12} /> Đá
              </Button>
            </div>
          </div>

          {selectedEvent ? (
            <div className={styles.editorBody}>
              <div className={styles.editorMetaLine}>
                <span className={styles.monoCell}>{selectedEvent.eventId}</span>
                <span className={styles.pillMuted}>{selectedEvent.agentType}</span>
                <span className={styles.pillInfo}>
                  Tin cậy (heuristic): {Math.round(selectedEvent.confidence * 100)}%
                </span>
                <span
                  className={
                    selectedEvent.reviewStatus === 'VERIFIED'
                      ? styles.badgeOk
                      : selectedEvent.reviewStatus === 'UNSUPPORTED_LABEL'
                        ? styles.badgeDanger
                        : styles.badgeWarn
                  }
                >
                  {statusLabel(selectedEvent.reviewStatus)}
                </span>
              </div>

              {selectedEvent.expectedLabel ? (
                <div className={styles.diffBox}>
                  <strong>Template bước {selectedEvent.matchedTemplateStep}:</strong>{' '}
                  {selectedEvent.expectedLabel} ({selectedEvent.expectedSide}) · Hướng:{' '}
                  {selectedEvent.expectedDirection ?? '—'}
                  {selectedEvent.mismatchType && selectedEvent.mismatchType !== 'NONE' ? (
                    <span className={styles.diffWarn}> · Sai lệch: {selectedEvent.mismatchType}</span>
                  ) : null}
                </div>
              ) : null}

              <div className={styles.editorFormGrid}>
                <label className={styles.fieldLabel}>
                  <span>Nhãn kỹ thuật</span>
                  <select
                    className={styles.selectInput}
                    value={selectedEvent.label ?? ''}
                    onChange={(e) =>
                      updateSelectedEvent({
                        label: e.target.value,
                        reviewStatus: 'VERIFIED',
                      })
                    }
                  >
                    {!getLabelOptions(selectedEvent.agentType).includes(selectedEvent.label ?? '') &&
                    selectedEvent.label ? (
                      <option value={selectedEvent.label}>{selectedEvent.label} (chưa hỗ trợ)</option>
                    ) : null}
                    {getLabelOptions(selectedEvent.agentType).map((lbl) => (
                      <option key={lbl} value={lbl}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.fieldLabel}>
                  <span>Bên (Side)</span>
                  <select
                    className={styles.selectInput}
                    value={selectedEvent.side ?? 'NONE'}
                    onChange={(e) =>
                      updateSelectedEvent({
                        side: e.target.value as Side,
                        reviewStatus: 'VERIFIED',
                      })
                    }
                  >
                    {SIDES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className={styles.boundarySliders}>
                {(() => {
                  const { minFrame, maxFrame } = getSameAgentBounds(session.events, selectedEvent, maxFrameIndex);
                  return (
                    <>
                      <label className={styles.sliderRow}>
                        <span>START: f{selectedEvent.startFrame}</span>
                        <input
                          type="range"
                          min={minFrame}
                          max={selectedEvent.completionFrame}
                          value={selectedEvent.startFrame}
                          onChange={(e) => {
                            const val = Math.max(minFrame, Number(e.target.value));
                            updateSelectedEvent({ startFrame: val });
                            seekToFrame(val);
                          }}
                        />
                      </label>
                      <label className={styles.sliderRow}>
                        <span>COMPLETION (END): f{selectedEvent.completionFrame}</span>
                        <input
                          type="range"
                          min={selectedEvent.startFrame}
                          max={selectedEvent.endFrame}
                          value={selectedEvent.completionFrame}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            updateSelectedEvent({ completionFrame: val });
                            seekToFrame(val);
                          }}
                        />
                      </label>
                      <label className={styles.sliderRow}>
                        <span>HOLD/END: f{selectedEvent.endFrame}</span>
                        <input
                          type="range"
                          min={selectedEvent.completionFrame}
                          max={maxFrame}
                          value={selectedEvent.endFrame}
                          onChange={(e) => {
                            const val = Math.min(maxFrame, Number(e.target.value));
                            updateSelectedEvent({ endFrame: val });
                            seekToFrame(val);
                          }}
                        />
                      </label>
                    </>
                  );
                })()}
              </div>

              <div className={styles.editorActions}>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => updateSelectedEvent({ reviewStatus: 'VERIFIED' })}
                >
                  <Check size={14} /> Xác nhận
                </Button>
                <Button variant="secondary" size="sm" onClick={handleSplitSelected}>
                  <Scissors size={14} /> Tách
                </Button>
                <Button variant="secondary" size="sm" onClick={handleMergeWithNext}>
                  <Merge size={14} /> Gộp
                </Button>
                <Button variant="ghost" size="sm" onClick={handleDeleteSelected}>
                  <Trash2 size={14} /> Xóa
                </Button>
              </div>
            </div>
          ) : (
            <p className={styles.emptyHint}>Chọn một event trên timeline hoặc danh sách để kiểm duyệt.</p>
          )}
        </div>
      </div>

      {/* Draggable vertical splitter between video and right sidebar */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Kéo trái phải để chỉnh độ rộng video và sidebar"
        tabIndex={0}
        className={`${styles.reviewSplitHandle} ${isResizingSplit ? styles.reviewSplitHandleActive : ''}`}
        onPointerDown={startSplitResize}
        onDoubleClick={() => setSplitPercent(50)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setSplitPercent((p) => Math.max(22, p - 2));
          if (e.key === 'ArrowRight') setSplitPercent((p) => Math.min(72, p + 2));
        }}
        title="Kéo trái/phải để thay đổi tỷ lệ video và sidebar (nhấp đúp để đặt lại)"
        data-testid="review-split-handle"
      >
        <span className={styles.reviewSplitGrip} aria-hidden="true" />
      </div>

      {/* Right sidebar: Large live state for Tấn / Tay / Chân at current playhead */}
      <aside
        className={styles.playheadSidebarCard}
        aria-label="Trạng thái tấn, tay, chân tại thời điểm thanh tiến độ"
      >
        <div className={styles.editorHeader}>
          <span className={styles.sectionTitle}>Trạng thái tại thanh tiến độ</span>
          <span className={styles.pillInfo}>
            Frame {currentFrameIndex}/{maxFrameIndex} · {formatTimecode(currentTimeSec)}
          </span>
        </div>

        <div
          className={styles.playheadStateBar}
          role="status"
          aria-live="polite"
          data-testid="playhead-state-bar"
        >
          {(['STANCE', 'ARM', 'KICK'] as const).map((agent) => {
            const item = activeAtPlayhead[agent];
            const accentClass =
              agent === 'STANCE'
                ? styles.playheadStateStance
                : agent === 'ARM'
                  ? styles.playheadStateArm
                  : styles.playheadStateKick;
            return (
              <button
                key={agent}
                type="button"
                className={`${styles.playheadStateCard} ${accentClass} ${item ? styles.playheadStateCardActive : ''}`}
                onClick={() => {
                  if (item) setSelectedEventId(item.event.eventId);
                }}
                disabled={!item}
              >
                <span className={styles.playheadStateLabel}>
                  {getAgentDisplayName(agent)} · {agent}
                </span>
                {item ? (
                  <span className={styles.playheadStateValue}>
                    <strong className={styles.playheadStateTech}>{item.event.label ?? 'null'}</strong>
                    <span className={styles.playheadStateBadges}>
                      <span className={styles.pillMuted}>{item.event.side ?? 'NONE'}</span>
                      <span className={`${styles.phaseBadge} ${getPhaseBadgeClass(item.phase)}`}>
                        {item.phase}
                      </span>
                    </span>
                  </span>
                ) : (
                  <span className={styles.playheadStateEmpty}>NONE</span>
                )}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Separate full-width panel: Motion Energy & 3 independent timelines (zoom + horizontal scroll) */}
      <div className={styles.timelineCard}>
        <div className={styles.timelineHeader}>
          <span className={styles.sectionTitle}>Biểu đồ Motion Energy &amp; 3 Timeline độc lập</span>
          <div className={styles.zoomControls}>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTimelineZoom((z) => Math.max(1, z - 0.5))}
              disabled={timelineZoom <= 1}
              aria-label="Thu nhỏ timeline"
            >
              <ZoomOut size={14} />
            </Button>
            <button
              type="button"
              className={styles.zoomLabel}
              onClick={() => setTimelineZoom(1)}
              title="Bấm để đặt lại 1.0x"
              style={{ background: 'none', border: 'none', cursor: 'pointer' }}
            >
              {timelineZoom.toFixed(1)}x
            </button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTimelineZoom((z) => Math.min(8, z + 0.5))}
              disabled={timelineZoom >= 8}
              aria-label="Phóng to timeline"
            >
              <ZoomIn size={14} />
            </Button>
            {[1, 2, 4].map((preset) => (
              <Button
                key={preset}
                variant={timelineZoom === preset ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => setTimelineZoom(preset)}
              >
                {preset}x
              </Button>
            ))}
            <label className={styles.checkboxRow} title="Tự cuộn ngang theo thanh tiến độ khi phóng to">
              <input
                type="checkbox"
                checked={followPlayhead}
                onChange={(e) => setFollowPlayhead(e.target.checked)}
              />
              <span>Bám playhead</span>
            </label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => centerPlayheadInTimeline(currentFrameIndex)}
              disabled={timelineZoom <= 1}
            >
              Về giữa
            </Button>
            {!reverseMode ? (
              <Button variant="secondary" size="sm" onClick={handleBulkVerify}>
                <CheckCheck size={14} /> Xác nhận hàng loạt đề xuất
              </Button>
            ) : null}
          </div>
        </div>

        <div className={styles.energyLegend}>
          <span className={`${styles.legendUpper} ${!energyVisible.ARM ? styles.legendHidden : ''}`}>
            ● Upper body (ARM)
          </span>
          <span className={`${styles.legendLower} ${!energyVisible.STANCE ? styles.legendHidden : ''}`}>
            ● Lower body (STANCE)
          </span>
          <span className={`${styles.legendRoot} ${!energyVisible.KICK ? styles.legendHidden : ''}`}>
            ● Body / Root (KICK)
          </span>
          {!reverseMode ? <span className={styles.legendCut}>│ Điểm cắt Adaptive</span> : null}
          <span className={styles.pillMuted}>Cuộn ngang vùng 4 thanh · Kéo biểu đồ để tua · Kéo chip để dời · ←/→ tua frame (Alt+←/→ dời event)</span>
        </div>

        <div
          ref={timelineScrollRef}
          className={styles.timelineScroll}
          data-testid="timeline-scroll-container"
        >
          <div className={styles.timelineScrollInner} style={{ width: `${timelineZoom * 100}%` }}>
            {energySvg ? (
              <div className={styles.trackRow}>
                <span className={styles.trackLabel}>ENERGY</span>
                <div
                  ref={laneRef}
                  style={{ width: '100%', cursor: 'ew-resize', touchAction: 'none' }}
                  onPointerDown={(e) => {
                    dragRef.current = { kind: 'scrub' };
                    seekToFrame(clientXToFrame(e.clientX));
                  }}
                >
                  <svg
                    viewBox={`0 0 ${energySvg.W} ${energySvg.H}`}
                    className={styles.energySvg}
                    preserveAspectRatio="none"
                  >
                    {energyVisible.ARM ? (
                      <polyline points={energySvg.upper} fill="none" stroke="#38bdf8" strokeWidth="2" />
                    ) : null}
                    {energyVisible.STANCE ? (
                      <polyline points={energySvg.lower} fill="none" stroke="#34d399" strokeWidth="2" />
                    ) : null}
                    {energyVisible.KICK ? (
                      <polyline
                        points={energySvg.root}
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth="1.5"
                        strokeDasharray="4 2"
                      />
                    ) : null}
                    {!reverseMode
                      ? session.segments.slice(1).map((seg) => {
                          const x = (seg.startFrame / Math.max(1, maxFrameIndex)) * energySvg.W;
                          return (
                            <line
                              key={seg.id}
                              x1={x}
                              y1={0}
                              x2={x}
                              y2={energySvg.H}
                              stroke="#f43f5e"
                              strokeWidth="2"
                              strokeDasharray="5 3"
                            />
                          );
                        })
                      : null}
                    <line
                      x1={(currentFrameIndex / Math.max(1, maxFrameIndex)) * energySvg.W}
                      y1={0}
                      x2={(currentFrameIndex / Math.max(1, maxFrameIndex)) * energySvg.W}
                      y2={energySvg.H}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  </svg>
                </div>
              </div>
            ) : null}

            {/* 3 Independent agent tracks — draggable & resizable */}
            {(['STANCE', 'ARM', 'KICK'] as const).map((agent) => {
              const items = session.events.filter((e) => e.agentType === agent);
              const isVisible = energyVisible[agent];
              const eyeColor =
                agent === 'ARM' ? '#38bdf8' : agent === 'STANCE' ? '#34d399' : '#fbbf24';
              const energyDesc =
                agent === 'ARM' ? 'Upper body' : agent === 'STANCE' ? 'Lower body' : 'Body / Root';
              return (
                <div key={agent} className={styles.trackRow}>
                  <span className={styles.trackLabel}>
                    <button
                      type="button"
                      className={styles.trackEyeBtn}
                      onClick={() => toggleEnergyLine(agent)}
                      aria-pressed={isVisible}
                      aria-label={`${isVisible ? 'Ẩn' : 'Hiện'} đường ${energyDesc} (${agent}) trên biểu đồ ENERGY`}
                      title={`${isVisible ? 'Ẩn' : 'Hiện'} đường ${energyDesc} trên ENERGY`}
                      data-testid={`toggle-energy-${agent.toLowerCase()}`}
                      style={{ color: isVisible ? eyeColor : undefined }}
                    >
                      {isVisible ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                    </button>
                    <span>{agent}</span>
                  </span>
                  <div className={styles.trackLane}>
                    {items.map((ev) => {
                      const left = (ev.startFrame / totalFrames) * 100;
                      const width = Math.max(1.8, ((ev.endFrame - ev.startFrame + 1) / totalFrames) * 100);
                      const isSel = ev.eventId === selectedEventId;
                      return (
                        <div
                          key={ev.eventId}
                          role="button"
                          tabIndex={0}
                          className={`${styles.trackChip} ${isSel ? styles.trackChipActive : ''} ${
                            ev.reviewStatus === 'VERIFIED'
                              ? styles.chipVerified
                              : ev.reviewStatus === 'UNSUPPORTED_LABEL'
                                ? styles.chipUnsupported
                                : ev.reviewStatus === 'NEEDS_REVIEW'
                                  ? styles.chipReview
                                  : styles.chipProposed
                          }`}
                          style={{ left: `${left}%`, width: `${width}%`, cursor: 'grab', touchAction: 'none' }}
                          title={`${ev.label ?? 'UNLABELED'} (${ev.side ?? 'NONE'}) · f${ev.startFrame}-${ev.endFrame} (kéo để dời, kéo 2 mép để dài/ngắn)`}
                          onPointerDown={(e) => startChipDrag(e, ev, 'move')}
                          onClick={() => {
                            setSelectedEventId(ev.eventId);
                            seekToFrame(ev.startFrame);
                          }}
                        >
                          <span
                            className={styles.resizeHandleLeft}
                            onPointerDown={(e) => startChipDrag(e, ev, 'resize-start')}
                            aria-hidden="true"
                          />
                          <span className={styles.trackChipText}>{ev.label ?? '?'}</span>
                          <span
                            className={styles.resizeHandleRight}
                            onPointerDown={(e) => startChipDrag(e, ev, 'resize-end')}
                            aria-hidden="true"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {!reverseMode ? (
              <>
                {/* Adaptive cut segments track */}
                <div className={styles.trackRow}>
                  <span className={styles.trackLabel}>SAMPLES</span>
                  <div className={styles.trackLane}>
                    {session.segments.map((seg) => {
                      const left = (seg.startFrame / totalFrames) * 100;
                      const width = Math.max(1.5, ((seg.endFrame - seg.startFrame + 1) / totalFrames) * 100);
                      return (
                        <div
                          key={seg.id}
                          className={styles.segmentBar}
                          style={{ left: `${left}%`, width: `${width}%` }}
                          title={`${seg.sequenceId} · ${(seg.durationMs / 1000).toFixed(1)}s · ${seg.combinationCount} tổ hợp · ${seg.cutReason}`}
                        >
                          <span>
                            S{seg.index + 1} ({(seg.durationMs / 1000).toFixed(1)}s · {seg.combinationCount}TH)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Template sequence strip */}
                <div className={styles.trackRow}>
                  <span className={styles.trackLabel}>TEMPLATE</span>
                  <div className={styles.templateStrip}>
                    {session.templateSteps.map((step) => (
                      <span key={step.stepIndex} className={styles.templateStepChip} title={step.direction}>
                        #{step.stepIndex} {step.armLabel !== 'NONE' ? step.armLabel : step.kickLabel !== 'NONE' ? step.kickLabel : step.stanceLabel}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
            <div className={styles.trackRow} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', marginBottom: 0 }}>
              <span />
              <div style={{ position: 'relative', height: '100%' }}>
                <div className={styles.playheadLine} style={{ left: pct(currentFrameIndex) }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Segments quick export list */}
      {!reverseMode ? (
        <div className={styles.segmentExportList}>
          <h3 className={styles.sectionTitle}>Các mẫu dataset adaptive ({session.segments.length})</h3>
          <div className={styles.segmentExportGrid}>
            {session.segments.map((seg) => (
              <div key={seg.id} className={styles.segmentExportCard}>
                <div>
                  <strong>Mẫu {seg.index + 1}</strong> · <span className={styles.monoCell}>{seg.sequenceId}</span>
                  <div className={styles.fileMeta}>
                    {(seg.durationMs / 1000).toFixed(2)}s · {seg.combinationCount} tổ hợp · f{seg.startFrame}–f{seg.endFrame}
                    {seg.exceedsPreferredMax ? ' · >15s (an toàn)' : ''}
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => handleExportSingleSegment(seg.id)}>
                  <Download size={12} /> ZIP
                </Button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Filterable event list */}
      <div className={styles.eventListCard}>
        <div className={styles.editorHeader}>
          <h3 className={styles.sectionTitle}>
            Danh sách Technique Event ({filteredEvents.length}/{session.events.length})
          </h3>
          <div className={styles.filterPills}>
            <select
              className={styles.selectInput}
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value as 'ALL' | AgentType)}
            >
              <option value="ALL">Tất cả nhóm</option>
              <option value="STANCE">STANCE</option>
              <option value="ARM">ARM</option>
              <option value="KICK">KICK</option>
            </select>
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={onlyUncertain}
                onChange={(e) => setOnlyUncertain(e.target.checked)}
              />
              <span>Chỉ event cần duyệt</span>
            </label>
          </div>
        </div>
        <div className={styles.eventTableWrap}>
          <table className={styles.coverageTable}>
            <thead>
              <tr>
                <th>Event ID</th>
                <th>Nhóm</th>
                <th>Nhãn</th>
                <th>Bên</th>
                <th>Frame (S/C/E)</th>
                <th>Template</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((ev) => (
                <tr
                  key={ev.eventId}
                  className={ev.eventId === selectedEventId ? styles.selectedRow : undefined}
                  onClick={() => {
                    setSelectedEventId(ev.eventId);
                    seekToFrame(ev.startFrame);
                  }}
                >
                  <td className={styles.monoCell}>{ev.eventId}</td>
                  <td>{ev.agentType}</td>
                  <td className={styles.monoCell}>{ev.label ?? 'null'}</td>
                  <td>{ev.side ?? 'null'}</td>
                  <td>
                    {ev.startFrame}/{ev.completionFrame}/{ev.endFrame}
                  </td>
                  <td>{ev.matchedTemplateStep ?? '—'}</td>
                  <td>{statusLabel(ev.reviewStatus)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reference duration for tooltip clarity */}
      <span className="sr-only">Tổng thời lượng: {Math.round(durationMs)}ms</span>
    </div>
  );
}
