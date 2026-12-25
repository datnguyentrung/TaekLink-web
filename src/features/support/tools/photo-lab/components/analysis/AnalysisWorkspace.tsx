import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, ChevronLeft, ChevronRight, Download, Hand, Images, Minus, Plus, Redo2, ScanLine, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  LANDMARK_CATALOG,
  LANDMARK_GROUP_IDS,
  POSE_CONNECTIONS,
} from '../../core/analysis/landmark-catalog';
import {
  measureAngle2D,
  measureAngle3D,
  measureDistance,
  pointConfidence,
} from '../../core/analysis/measurement-engine';
import { detectPhotoPose } from '../../core/analysis/detect-photo-pose';
import { analyzeTechnique } from '../../core/analysis/technique-analyzer';
import {
  buildAnalysisCsvBlob,
  buildAnalysisJsonBlob,
  renderAnnotatedPhotoBlob,
  triggerDownload,
} from '../../core/export/export-engine';
import { photoRepository } from '../../core/storage/photo-repository';
import { usePhotoLabStore } from '../../store/usePhotoLabStore';
import {
  TECHNIQUE_GROUP_LABELS,
  type AnnotationItem,
  type AnnotationTool,
  type LoadedPhotoSummary,
  type OverlayLayers,
  type PhotoAnalysisRecord,
  type TechniqueGroupId,
} from '../../types';
import styles from '../../styles/photoLab.module.scss';

const LAYER_LABELS: [keyof OverlayLayers, string][] = [
  ['originalImage', 'Ảnh gốc'],
  ['skeleton', 'Khung xương'],
  ['landmarkPoints', 'Điểm mốc'],
  ['landmarkIds', 'ID 0–32'],
  ['jointAngles', 'Góc đo'],
  ['bodyCenterline', 'Trục giữa'],
  ['shoulderLine', 'Đường vai'],
  ['hipLine', 'Đường hông'],
  ['balanceReference', 'Tham chiếu thăng bằng'],
  ['annotations', 'Chú thích'],
];

const ANNOTATION_TOOLS: { id: AnnotationTool; label: string }[] = [
  { id: 'select', label: 'Chọn điểm' },
  { id: 'line', label: 'Đoạn thẳng' },
  { id: 'hline', label: 'Đường ngang' },
  { id: 'vline', label: 'Đường dọc' },
  { id: 'arrow', label: 'Mũi tên' },
  { id: 'circle', label: 'Hình tròn' },
  { id: 'rect', label: 'Chữ nhật' },
  { id: 'target', label: 'Mục tiêu' },
  { id: 'text', label: 'Ghi chú' },
];

interface ImagePoint {
  x: number;
  y: number;
}

const FIT_VIEW = { zoom: 1, center: { x: 0.5, y: 0.5 } };
const MAX_ZOOM = 5;

function fittedImage(width: number, height: number, imageWidth: number, imageHeight: number, view: typeof FIT_VIEW) {
  const scale = Math.min(width / (imageWidth || width || 1), height / (imageHeight || height || 1)) * view.zoom;
  const drawW = (imageWidth || width) * scale;
  const drawH = (imageHeight || height) * scale;
  const origin = (viewport: number, image: number, center: number) => image <= viewport
    ? (viewport - image) / 2
    : Math.max(viewport - image, Math.min(0, viewport / 2 - image * center));
  const ox = origin(width, drawW, view.center.x);
  const oy = origin(height, drawH, view.center.y);
  return { drawW, drawH, ox, oy, center: {
    x: drawW > 0 ? (width / 2 - ox) / drawW : 0.5,
    y: drawH > 0 ? (height / 2 - oy) / drawH : 0.5,
  } };
}

function clampPoint(point: ImagePoint): ImagePoint {
  return { x: Math.max(0, Math.min(1, point.x)), y: Math.max(0, Math.min(1, point.y)) };
}

function positionLandmark(record: PhotoAnalysisRecord, index: number, point: ImagePoint): PhotoAnalysisRecord {
  if (!record.landmarks?.[index]) return record;
  return { ...record, landmarks: record.landmarks.map((landmark, i) => i === index ? { ...landmark, ...point } : landmark) };
}

interface AnalysisWorkspaceProps {
  onOpenLibrary: () => void;
  reanalysisRequest?: number;
  onReanalysisStarted?: () => void;
}

export function AnalysisWorkspace({ onOpenLibrary, reanalysisRequest, onReanalysisStarted }: AnalysisWorkspaceProps) {
  const activePhoto = usePhotoLabStore((state) =>
    state.photos.find(photo => photo.id === state.activePhotoId && !photo.softDeletedAt),
  );
  if (!activePhoto) return (
    <section className={styles.analysisEmpty}>
      <Images size={36} aria-hidden="true" />
      <h2>Chưa chọn ảnh để phân tích</h2>
      <p>Chọn một ảnh đã chụp trong thư viện để xem tư thế và các số đo.</p>
      <button type="button" className={styles.primaryBtn} onClick={onOpenLibrary}>Mở thư viện</button>
    </section>
  );

  return <PhotoReview key={activePhoto.id} activePhoto={activePhoto}
    onOpenLibrary={onOpenLibrary} reanalysisRequest={reanalysisRequest} onReanalysisStarted={onReanalysisStarted} />;
}

const INSPECTOR_TABS = [
  { id: 'results', label: 'Kết quả' },
  { id: 'layers', label: 'Hiển thị' },
  { id: 'tools', label: 'Đo & ghi chú' },
] as const;

function PhotoReview({ activePhoto, onOpenLibrary, reanalysisRequest, onReanalysisStarted }: AnalysisWorkspaceProps & { activePhoto: LoadedPhotoSummary }) {
  const photos = usePhotoLabStore((state) => state.photos);
  const setActivePhotoId = usePhotoLabStore((state) => state.setActivePhotoId);
  const overlayLayers = usePhotoLabStore((s) => s.overlayLayers);
  const updateOverlayLayers = usePhotoLabStore((s) => s.updateOverlayLayers);
  const updatePhotoSummary = usePhotoLabStore((s) => s.updatePhotoSummary);
  const setReferencePoses = usePhotoLabStore((s) => s.setReferencePoses);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [savedAnalysis, setAnalysis] = useState<PhotoAnalysisRecord | null>(null);
  const dragRef = useRef<{ pointerId: number; landmarkId: number; origin: ImagePoint; offset: ImagePoint } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ landmarkId: number; point: ImagePoint } | null>(null);
  const [view, setView] = useState(FIT_VIEW);
  const [panMode, setPanMode] = useState(false);
  const [panning, setPanning] = useState(false);
  const panRef = useRef<{ pointerId: number; client: ImagePoint; center: ImagePoint; drawW: number; drawH: number } | null>(null);
  const analysis = useMemo(() => savedAnalysis && dragPreview
    ? positionLandmark(savedAnalysis, dragPreview.landmarkId, dragPreview.point) : savedAnalysis, [savedAnalysis, dragPreview]);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<number | null>(null);
  const [groupHighlight, setGroupHighlight] = useState<keyof typeof LANDMARK_GROUP_IDS>('all');
  const [manualKickLeg, setManualKickLeg] = useState<'auto' | 'left' | 'right'>('auto');
  const [techGroup, setTechGroup] = useState<TechniqueGroupId>(activePhoto.techniqueGroup);
  const [angleTriple, setAngleTriple] = useState({ a: 23, b: 25, c: 27, label: 'Gối trái', use3D: false });
  const [distPair, setDistPair] = useState({ a: 27, b: 28, label: 'Độ rộng chân' });
  const [tool, setTool] = useState<AnnotationTool>('select');
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [undoStack, setUndoStack] = useState<PhotoAnalysisRecord[]>([]);
  const [redoStack, setRedoStack] = useState<PhotoAnalysisRecord[]>([]);
  const [noteDraft, setNoteDraft] = useState(activePhoto.note);
  const [inspector, setInspector] = useState<(typeof INSPECTOR_TABS)[number]['id']>('results');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisMessage, setAnalysisMessage] = useState('');
  const [imageError, setImageError] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const pendingRef = useRef(false);
  const requestRef = useRef(0);
  const { id, width, height } = activePhoto;

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    void Promise.all([photoRepository.getOriginalBlob(id), photoRepository.getAnalysis(id)])
      .then(([blob, rec]) => {
        if (cancelled) return;
        setAnalysis(rec ?? {
          photoId: id, landmarks: null, worldLandmarks: null, handLandmarks: null, targets: [],
          customAngles: [], customDistances: [], annotations: [], aspect: height > 0 ? width / height : 1,
        });
        if (!blob) {
          setImageError(true);
          return;
        }
        url = URL.createObjectURL(blob);
        setImageUrl(url);
        const img = new Image();
        img.onload = () => { if (!cancelled) setImageEl(img); };
        img.onerror = () => { if (!cancelled) setImageError(true); };
        img.src = url;
      }).catch(() => { if (!cancelled) setImageError(true); });

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, width, height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width: canvasWidth, height: canvasHeight } = entry.contentRect;
      setCanvasSize({ width: canvasWidth, height: canvasHeight });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [imageUrl]);

  const analyzeAgain = useCallback(async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setAnalyzing(true);
    setAnalysisMessage('');
    try {
      const blob = await photoRepository.getOriginalBlob(id);
      if (!blob) {
        setAnalysisMessage('Không tìm thấy ảnh gốc trong thư viện.');
        return;
      }
      const pose = await detectPhotoPose(blob);
      if (!pose) {
        setAnalysisMessage('Không tìm thấy tư thế rõ trong ảnh. Hãy thử ảnh thấy rõ người tập.');
        return;
      }
      const next = await photoRepository.saveDetectedPose(id, pose);
      if (!next) {
        setAnalysisMessage('Ảnh này không còn trong thư viện.');
        return;
      }
      setAnalysis(next);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedLandmarkId(null);
      setInspector('results');
      updatePhotoSummary(id, { analysisStatus: 'analyzed', hasWorldLandmarks: !!next.worldLandmarks?.length });
      setAnalysisMessage('Đã cập nhật điểm mốc từ ảnh gốc.');
    } catch {
      setAnalysisMessage('Không chạy được nhận diện trên ảnh này. Hãy thử lại.');
    } finally {
      pendingRef.current = false;
      setAnalyzing(false);
    }
  }, [id, updatePhotoSummary]);

  useEffect(() => {
    if (!imageEl || !reanalysisRequest || requestRef.current === reanalysisRequest) return;
    requestRef.current = reanalysisRequest;
    onReanalysisStarted?.();
    void analyzeAgain();
  }, [imageEl, reanalysisRequest, analyzeAgain, onReanalysisStarted]);

  const highlightSet = useMemo(() => new Set(LANDMARK_GROUP_IDS[groupHighlight]), [groupHighlight]);

  const report = useMemo(
    () =>
      analyzeTechnique(
        analysis?.landmarks ?? null,
        analysis?.aspect ?? 1,
        techGroup,
        manualKickLeg === 'auto' ? undefined : manualKickLeg,
      ),
    [analysis, techGroup, manualKickLeg],
  );

  // Render interactive analysis canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activePhoto) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vw = rect.width;
    const vh = rect.height;
    ctx.fillStyle = '#e6ecf1';
    ctx.fillRect(0, 0, vw, vh);

    const { drawW, drawH, ox, oy } = fittedImage(vw, vh,
      imageEl?.naturalWidth || activePhoto.width, imageEl?.naturalHeight || activePhoto.height, view);
    const mapX = (nx: number) => ox + nx * drawW;
    const mapY = (ny: number) => oy + ny * drawH;

    if (overlayLayers.originalImage && imageEl) {
      ctx.drawImage(imageEl, ox, oy, drawW, drawH);
    }

    const lms = analysis?.landmarks;
    if (lms && lms.length >= 33) {
      if (overlayLayers.shoulderLine && lms[11] && lms[12]) {
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mapX(lms[11].x) - 24, mapY(lms[11].y));
        ctx.lineTo(mapX(lms[12].x) + 24, mapY(lms[12].y));
        ctx.stroke();
      }
      if (overlayLayers.hipLine && lms[23] && lms[24]) {
        ctx.strokeStyle = '#22C55E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mapX(lms[23].x) - 24, mapY(lms[23].y));
        ctx.lineTo(mapX(lms[24].x) + 24, mapY(lms[24].y));
        ctx.stroke();
      }
      if (overlayLayers.bodyCenterline && lms[23] && lms[24]) {
        const cx = mapX((lms[23].x + lms[24].x) / 2);
        ctx.save();
        ctx.strokeStyle = 'rgba(56,189,248,0.65)';
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(cx, oy);
        ctx.lineTo(cx, oy + drawH);
        ctx.stroke();
        ctx.restore();
      }
      if (overlayLayers.balanceReference && lms[27] && lms[28] && lms[23] && lms[24]) {
        const minFx = Math.min(mapX(lms[27].x), mapX(lms[28].x));
        const maxFx = Math.max(mapX(lms[27].x), mapX(lms[28].x));
        const fy = Math.max(mapY(lms[27].y), mapY(lms[28].y));
        ctx.fillStyle = 'rgba(22,163,74,0.35)';
        ctx.fillRect(minFx, fy - 4, Math.max(12, maxFx - minFx), 8);
      }
      if (overlayLayers.skeleton) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.5;
        for (const [a, b] of POSE_CONNECTIONS) {
          if (!highlightSet.has(a) && !highlightSet.has(b)) continue;
          const pa = lms[a];
          const pb = lms[b];
          if (!pa || !pb || pointConfidence(pa) < 0.25 || pointConfidence(pb) < 0.25) continue;
          ctx.beginPath();
          ctx.moveTo(mapX(pa.x), mapY(pa.y));
          ctx.lineTo(mapX(pb.x), mapY(pb.y));
          ctx.stroke();
        }
      }
      if (overlayLayers.landmarkPoints || overlayLayers.landmarkIds) {
        ctx.font = '700 10px system-ui, sans-serif';
        lms.forEach((p, idx) => {
          if (!highlightSet.has(idx)) return;
          const x = mapX(p.x);
          const y = mapY(p.y);
          const conf = pointConfidence(p);
          const selected = selectedLandmarkId === idx;
          if (overlayLayers.landmarkPoints) {
            ctx.fillStyle = selected ? '#FACC15' : conf < 0.5 ? '#E11D48' : '#FFFFFF';
            ctx.beginPath();
            ctx.arc(x, y, selected ? 6 : 4, 0, Math.PI * 2);
            ctx.fill();
          }
          if (overlayLayers.landmarkIds) {
            ctx.fillStyle = 'rgba(14,17,22,0.82)';
            ctx.fillText(String(idx), x + 6, y + 3);
            ctx.fillStyle = '#F2F4F8';
            ctx.fillText(String(idx), x + 5, y + 2);
          }
        });
      }
      if (overlayLayers.jointAngles && analysis.customAngles.length > 0) {
        ctx.font = '700 12px system-ui, sans-serif';
        for (const ang of analysis.customAngles) {
          const res = ang.use3D
            ? measureAngle3D(analysis.worldLandmarks, ang.a, ang.b, ang.c)
            : measureAngle2D(lms, ang.a, ang.b, ang.c, analysis.aspect);
          if (!res) continue;
          const pa = lms[ang.a];
          const pb = lms[ang.b];
          const pc = lms[ang.c];
          ctx.strokeStyle = ang.color;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(mapX(pa.x), mapY(pa.y));
          ctx.lineTo(mapX(pb.x), mapY(pb.y));
          ctx.lineTo(mapX(pc.x), mapY(pc.y));
          ctx.stroke();
          const txt = `${ang.label}: ${res.deg.toFixed(1)}° (${res.mode.toUpperCase()})`;
          ctx.fillStyle = 'rgba(14,17,22,0.85)';
          const tw = ctx.measureText(txt).width;
          ctx.fillRect(mapX(pb.x) + 6, mapY(pb.y) - 16, tw + 8, 20);
          ctx.fillStyle = ang.color;
          ctx.fillText(txt, mapX(pb.x) + 10, mapY(pb.y) - 2);
        }
      }
    }

    if (overlayLayers.annotations && analysis?.annotations) {
      for (const item of analysis.annotations) {
        ctx.strokeStyle = item.color;
        ctx.fillStyle = item.color;
        ctx.lineWidth = 2;
        const x1 = mapX(item.p1.x);
        const y1 = mapY(item.p1.y);
        const x2 = mapX(item.p2?.x ?? item.p1.x);
        const y2 = mapY(item.p2?.y ?? item.p1.y);
        if (item.type === 'line' || item.type === 'arrow') {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        } else if (item.type === 'hline') {
          ctx.beginPath();
          ctx.moveTo(ox, y1);
          ctx.lineTo(ox + drawW, y1);
          ctx.stroke();
        } else if (item.type === 'vline') {
          ctx.beginPath();
          ctx.moveTo(x1, oy);
          ctx.lineTo(x1, oy + drawH);
          ctx.stroke();
        } else if (item.type === 'circle') {
          ctx.beginPath();
          ctx.arc(x1, y1, Math.hypot(x2 - x1, y2 - y1), 0, Math.PI * 2);
          ctx.stroke();
        } else if (item.type === 'rect') {
          ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
        } else if (item.type === 'target') {
          ctx.beginPath();
          ctx.arc(x1, y1, 14, 0, Math.PI * 2);
          ctx.stroke();
        } else if (item.type === 'text' && item.text) {
          ctx.font = '600 13px system-ui, sans-serif';
          ctx.fillText(item.text, x1, y1);
        }
      }
    }
  }, [activePhoto, analysis, canvasSize, highlightSet, imageEl, overlayLayers, selectedLandmarkId, view]);

  const getImageBounds = (rect: DOMRect, nextView = view) =>
    fittedImage(rect.width, rect.height, imageEl?.naturalWidth || width, imageEl?.naturalHeight || height, nextView);

  const pointerOnImage = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { drawW, drawH, ox, oy } = getImageBounds(rect);
    if (drawW <= 0 || drawH <= 0) return null;
    const point = { x: (e.clientX - rect.left - ox) / drawW, y: (e.clientY - rect.top - oy) / drawH };
    return { point, drawW, drawH };
  };

  const changeZoom = (delta: number) => {
    if (panRef.current || dragRef.current || drawStart) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const zoom = Math.max(1, Math.min(MAX_ZOOM, view.zoom + delta));
    if (zoom === 1) {
      setView(FIT_VIEW);
      setPanMode(false);
      return;
    }
    const next = { zoom, center: getImageBounds(rect).center };
    setView({ zoom, center: getImageBounds(rect, next).center });
  };

  const persistAnalysis = async (next: PhotoAnalysisRecord) => {
    setAnalysis(next);
    try {
      await photoRepository.updateAnalysis(next);
    } catch {
      toast.error('Không lưu được thay đổi vào thư viện.');
    }
  };

  const commitEdit = (next: PhotoAnalysisRecord) => {
    if (!savedAnalysis || next === savedAnalysis) return;
    setUndoStack(stack => [...stack.slice(-39), savedAnalysis]);
    setRedoStack([]);
    void persistAnalysis(next);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panRef.current || dragRef.current || e.button !== 0) return;
    if (panMode && view.zoom > 1) {
      const { center, drawW, drawH } = getImageBounds(e.currentTarget.getBoundingClientRect());
      if (!drawW || !drawH) return;
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      panRef.current = { pointerId: e.pointerId, client: { x: e.clientX, y: e.clientY }, center, drawW, drawH };
      setPanning(true);
      return;
    }
    if (!savedAnalysis || analyzing) return;
    const image = pointerOnImage(e);
    if (!image) return;
    const { point: pt, drawW, drawH } = image;
    if (pt.x < 0 || pt.x > 1 || pt.y < 0 || pt.y > 1) return;

    if (tool === 'select') {
      let nearest: { id: number; point: ImagePoint } | null = null;
      let bestDist = e.pointerType === 'touch' ? 24 : 14;
      for (const [idx, point] of (savedAnalysis.landmarks ?? []).entries()) {
        if (!highlightSet.has(idx) || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) continue;
        const distance = Math.hypot((point.x - pt.x) * drawW, (point.y - pt.y) * drawH);
        if (distance < bestDist) {
          bestDist = distance;
          nearest = { id: idx, point };
        }
      }
      setSelectedLandmarkId(nearest?.id ?? null);
      if (!nearest) return;
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      setInspector('layers');
      dragRef.current = {
        pointerId: e.pointerId,
        landmarkId: nearest.id,
        origin: nearest.point,
        offset: { x: nearest.point.x - pt.x, y: nearest.point.y - pt.y },
      };
      return;
    }

    if (tool === 'text') {
      const text = window.prompt('Nhập ghi chú trên ảnh:');
      if (!text?.trim()) return;
      const item: AnnotationItem = {
        id: `ann-${Date.now()}`,
        type: 'text',
        color: '#FACC15',
        p1: pt,
        text: text.trim(),
      };
      commitEdit({ ...savedAnalysis, annotations: [...savedAnalysis.annotations, item] });
      return;
    }

    if (tool === 'hline' || tool === 'vline' || tool === 'target') {
      const item: AnnotationItem = { id: `ann-${Date.now()}`, type: tool, color: '#F59E0B', p1: pt };
      commitEdit({ ...savedAnalysis, annotations: [...savedAnalysis.annotations, item] });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setDrawStart(pt);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pan = panRef.current;
    if (pan?.pointerId === e.pointerId) {
      const center = {
        x: pan.center.x - (e.clientX - pan.client.x) / pan.drawW,
        y: pan.center.y - (e.clientY - pan.client.y) / pan.drawH,
      };
      const rect = e.currentTarget.getBoundingClientRect();
      setView(current => ({ ...current, center: getImageBounds(rect, { ...current, center }).center }));
      return;
    }
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const image = pointerOnImage(e);
    if (!image) return;
    setDragPreview({ landmarkId: drag.landmarkId, point: clampPoint({
      x: image.point.x + drag.offset.x,
      y: image.point.y + drag.offset.y,
    }) });
  };

  const cancelCanvasInteraction = (pointerId: number) => {
    if (panRef.current?.pointerId === pointerId) {
      panRef.current = null;
      setPanning(false);
      return;
    }
    if (dragRef.current && dragRef.current.pointerId !== pointerId) return;
    dragRef.current = null;
    setDragPreview(null);
    setDrawStart(null);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panRef.current?.pointerId === e.pointerId) {
      cancelCanvasInteraction(e.pointerId);
      return;
    }
    const drag = dragRef.current;
    if (drag) {
      if (drag.pointerId !== e.pointerId) return;
      const image = pointerOnImage(e);
      cancelCanvasInteraction(e.pointerId);
      if (!image || !savedAnalysis || analyzing) return;
      const point = clampPoint({ x: image.point.x + drag.offset.x, y: image.point.y + drag.offset.y });
      if (Math.hypot((point.x - drag.origin.x) * image.drawW, (point.y - drag.origin.y) * image.drawH) >= 1) {
        commitEdit(positionLandmark(savedAnalysis, drag.landmarkId, point));
      }
      return;
    }
    if (analyzing || !drawStart || !savedAnalysis || tool === 'select' || tool === 'text' || tool === 'hline' || tool === 'vline' || tool === 'target') return;
    const image = pointerOnImage(e);
    setDrawStart(null);
    if (!image) return;
    const item: AnnotationItem = {
      id: `ann-${Date.now()}`, type: tool, color: '#38BDF8', p1: drawStart, p2: clampPoint(image.point),
    };
    commitEdit({ ...savedAnalysis, annotations: [...savedAnalysis.annotations, item] });
  };

  const handleUndo = () => {
    if (!savedAnalysis || analyzing || dragRef.current || !undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack(stack => stack.slice(0, -1));
    setRedoStack(stack => [...stack, savedAnalysis]);
    void persistAnalysis(prev);
  };

  const handleRedo = () => {
    if (!savedAnalysis || analyzing || dragRef.current || !redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack(stack => stack.slice(0, -1));
    setUndoStack(stack => [...stack, savedAnalysis]);
    void persistAnalysis(next);
  };

  const handleCanvasKeyDown = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (panMode && view.zoom > 1) {
      const directions: Record<string, ImagePoint> = {
        ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
        ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
      };
      const direction = directions[event.key];
      if (!direction || panRef.current) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const { center, drawW, drawH } = getImageBounds(rect);
      if (!drawW || !drawH) return;
      const step = event.shiftKey ? 64 : 20;
      const next = { ...view, center: { x: center.x + direction.x * step / drawW, y: center.y + direction.y * step / drawH } };
      setView({ ...next, center: getImageBounds(rect, next).center });
      return;
    }
    if (analyzing || dragRef.current || !savedAnalysis || selectedLandmarkId === null || tool !== 'select') return;
    const point = savedAnalysis.landmarks?.[selectedLandmarkId];
    if (!point) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const pixels = event.shiftKey ? 8 : 1;
    const stepX = pixels / Math.max(1, imageEl?.naturalWidth || width);
    const stepY = pixels / Math.max(1, imageEl?.naturalHeight || height);
    const dx = event.key === 'ArrowLeft' ? -stepX : event.key === 'ArrowRight' ? stepX : 0;
    const dy = event.key === 'ArrowUp' ? -stepY : event.key === 'ArrowDown' ? stepY : 0;
    commitEdit(positionLandmark(savedAnalysis, selectedLandmarkId, clampPoint({ x: point.x + dx, y: point.y + dy })));
  };

  const handleAddAngle = () => {
    if (!analysis) return;
    const next = {
      ...analysis,
      customAngles: [
        ...analysis.customAngles,
        { id: `ang-${Date.now()}`, ...angleTriple, color: '#FACC15' },
      ],
    };
    commitEdit(next);
  };

  const handleAddDistance = () => {
    if (!analysis) return;
    const next = {
      ...analysis,
      customDistances: [
        ...analysis.customDistances,
        { id: `dist-${Date.now()}`, ...distPair, color: '#A78BFA' },
      ],
    };
    commitEdit(next);
  };

  const handleSaveReference = async () => {
    if (!activePhoto || !analysis?.landmarks) {
      toast.error('Ảnh này chưa có dữ liệu pose để lưu làm tư thế mẫu.');
      return;
    }
    const ref = {
      id: `ref-${Date.now()}`,
      name: `Mẫu: ${activePhoto.title}`,
      techniqueGroup: techGroup,
      createdAt: Date.now(),
      landmarks: analysis.landmarks,
      worldLandmarks: analysis.worldLandmarks ?? undefined,
      aspect: analysis.aspect,
      sourcePhotoId: activePhoto.id,
    };
    await photoRepository.saveReferencePose(ref);
    const all = await photoRepository.listReferencePoses();
    setReferencePoses(all);
    toast.success('Đã lưu làm tư thế tham chiếu (Reference Pose)');
  };

  const handleExport = async (kind: 'original' | 'annotated' | 'json' | 'csv') => {
    if (!activePhoto) return;
    const { thumbnailUrl: _u, ...meta } = activePhoto;
    void _u;
    if (kind === 'json') {
      triggerDownload(buildAnalysisJsonBlob(meta, analysis), `${activePhoto.id}.json`);
      return;
    }
    if (kind === 'csv') {
      triggerDownload(buildAnalysisCsvBlob(meta, analysis), `${activePhoto.id}.csv`);
      return;
    }
    const orig = await photoRepository.getOriginalBlob(activePhoto.id);
    if (!orig) return;
    if (kind === 'original') {
      triggerDownload(orig, `${activePhoto.id}-original.jpg`);
      return;
    }
    const rendered = await renderAnnotatedPhotoBlob(orig, analysis, overlayLayers);
    triggerDownload(rendered, `${activePhoto.id}-analysis.png`);
  };

  const availablePhotos = photos.filter(photo => !photo.softDeletedAt);
  const imageIndex = availablePhotos.findIndex(photo => photo.id === id);
  const changePhoto = (direction: number) => {
    const next = availablePhotos[imageIndex + direction];
    if (next) setActivePhotoId(next.id);
  };

  const selectedMeta = selectedLandmarkId !== null ? LANDMARK_CATALOG[selectedLandmarkId] : null;
  const selectedPt = selectedLandmarkId !== null ? analysis?.landmarks?.[selectedLandmarkId] : null;

  return (
    <div className={styles.analysisWorkspace}>
      <header className={styles.analysisHeader}>
        <div className={styles.analysisIdentity}>
          <h2>{activePhoto.title}</h2>
          <p>{activePhoto.width} × {activePhoto.height} px <span aria-hidden="true">·</span> {analysis?.landmarks?.length ? 'Có dữ liệu tư thế' : 'Chưa có dữ liệu tư thế'}</p>
        </div>
        <div className={styles.analysisActions}>
          <button type="button" className={styles.iconBtn} onClick={onOpenLibrary}>
            <Images size={17} aria-hidden="true" /> Thư viện
          </button>
          <button type="button" className={styles.primaryBtn} disabled={analyzing || !!dragPreview || !imageEl} onClick={() => void analyzeAgain()}>
            <ScanLine size={17} aria-hidden="true" /> {analyzing ? 'Đang phân tích…' : 'Phân tích lại'}
          </button>
        </div>
      </header>
      {analysisMessage && <p className={styles.analysisStatus} role="status">{analysisMessage}</p>}

      <div className={styles.analysisGrid}>
      <section className={styles.analysisImagePanel} aria-label="Ảnh đang phân tích">
        <div className={styles.analysisViewportTools} role="group" aria-label="Phóng to và di chuyển ảnh">
          <button type="button" className={styles.iconBtn} aria-label="Thu nhỏ ảnh" title="Thu nhỏ ảnh"
            disabled={!imageEl || view.zoom <= 1 || panning || !!dragPreview} onClick={() => changeZoom(-0.25)}>
            <Minus size={17} aria-hidden="true" />
          </button>
          <button type="button" className={styles.iconBtn} aria-label="Vừa khung" title="Vừa khung"
            disabled={!imageEl || view.zoom === 1 || panning || !!dragPreview}
            onClick={() => { setView(FIT_VIEW); setPanMode(false); }}>
            {Math.round(view.zoom * 100)}% · Vừa khung
          </button>
          <button type="button" className={styles.iconBtn} aria-label="Phóng to ảnh" title="Phóng to ảnh"
            disabled={!imageEl || view.zoom >= MAX_ZOOM || panning || !!dragPreview} onClick={() => changeZoom(0.25)}>
            <Plus size={17} aria-hidden="true" />
          </button>
          <button type="button" className={styles.iconBtn} aria-pressed={panMode} disabled={!imageEl || view.zoom <= 1 || !!dragPreview}
            onClick={() => { setPanMode(!panMode); setDrawStart(null); }}>
            <Hand size={16} aria-hidden="true" /> Kéo ảnh
          </button>
        </div>
        <div className={styles.analysisCanvasFrame} aria-busy={analyzing} style={{ aspectRatio: width > 0 && height > 0 ? width / height : 4 / 3 }}>
          {imageUrl && !imageError && (
            <canvas ref={canvasRef} className={styles.analysisCanvas} aria-label={activePhoto.title}
              tabIndex={panMode || analysis?.landmarks?.length ? 0 : undefined}
              onPointerDown={handleCanvasPointerDown} onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp} onKeyDown={handleCanvasKeyDown}
              onPointerCancel={(event) => cancelCanvasInteraction(event.pointerId)}
              onLostPointerCapture={(event) => cancelCanvasInteraction(event.pointerId)}
              style={{
                cursor: panning || dragPreview ? 'grabbing' : panMode ? 'grab' : 'crosshair',
                touchAction: !panMode && tool === 'select' && !analysis?.landmarks?.length ? 'pan-y' : 'none',
              }} />
          )}
          {(!imageEl || imageError) && <p role="status">{imageError ? 'Không mở được ảnh gốc.' : 'Đang mở ảnh…'}</p>}
        </div>
        <div className={styles.analysisImageToolbar}>
          <div className={styles.analysisActions}>
            <button type="button" className={styles.iconBtn} onClick={() => changePhoto(-1)} aria-label="Ảnh trước" disabled={imageIndex <= 0}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span>{imageIndex + 1} / {availablePhotos.length}</span>
            <button type="button" className={styles.iconBtn} onClick={() => changePhoto(1)} aria-label="Ảnh tiếp theo" disabled={imageIndex >= availablePhotos.length - 1}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
          <div className={styles.analysisActions}>
            <button type="button" className={styles.iconBtn} disabled={!analysis?.landmarks?.length || analyzing}
              aria-pressed={!panMode && tool === 'select' && overlayLayers.landmarkPoints} onClick={() => {
                setPanMode(false);
                setTool('select');
                setDrawStart(null);
                updateOverlayLayers({ landmarkPoints: true });
              }}>Kéo điểm</button>
            <button type="button" className={styles.iconBtn} disabled={!undoStack.length || analyzing || !!dragPreview} onClick={handleUndo}>
              <Undo2 size={16} aria-hidden="true" /> Hoàn tác
            </button>
            <button type="button" className={styles.iconBtn} disabled={!redoStack.length || analyzing || !!dragPreview} onClick={handleRedo}>
              <Redo2 size={16} aria-hidden="true" /> Làm lại
            </button>
            <button type="button" className={styles.iconBtn} aria-pressed={overlayLayers.skeleton}
              onClick={() => updateOverlayLayers({ skeleton: !overlayLayers.skeleton })}>Khung xương</button>
            <button type="button" className={styles.iconBtn} disabled={!analysis?.landmarks?.length}
              onClick={() => void handleSaveReference()}><BookmarkPlus size={16} aria-hidden="true" /> Lưu mẫu</button>
          </div>
        </div>
        {(panMode || analysis?.landmarks) && (
          <p className={styles.analysisCanvasHint}>{panMode
            ? 'Kéo ảnh hoặc dùng phím mũi tên để di chuyển vùng xem. Chọn Kéo điểm để chỉnh chấm.'
            : 'Kéo chấm ngay trên ảnh hoặc chọn chấm rồi dùng phím mũi tên. Chỉ số 2D cập nhật theo vị trí mới.'}</p>
        )}
        <details className={styles.analysisDisclosure}>
          <summary><Download size={16} aria-hidden="true" /> Xuất ảnh và dữ liệu</summary>
          <div className={styles.analysisActions}>
            <button type="button" className={styles.iconBtn} onClick={() => void handleExport('original')}>Ảnh gốc</button>
            <button type="button" className={styles.iconBtn} onClick={() => void handleExport('annotated')}>Ảnh kèm phân tích</button>
            <button type="button" className={styles.iconBtn} onClick={() => void handleExport('json')}>JSON</button>
            <button type="button" className={styles.iconBtn} onClick={() => void handleExport('csv')}>CSV</button>
          </div>
        </details>
      </section>

      <aside className={styles.analysisInspector} aria-label="Bảng phân tích">
        <div className={styles.analysisSections} role="group" aria-label="Nội dung phân tích">
          {INSPECTOR_TABS.map(({ id: tabId, label }) => (
            <button key={tabId} type="button" aria-pressed={inspector === tabId} onClick={() => setInspector(tabId)}>
              {label}
            </button>
          ))}
        </div>
        <div className={styles.analysisInspectorBody}>
        {inspector === 'layers' && <>
        <section>
          <h3 className={styles.sectionHeading}>Lớp hiển thị</h3>
          <div className={styles.filterWrap}>
            {LAYER_LABELS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`${styles.miniBtn} ${overlayLayers[key] ? styles.chipActive : ''}`}
                aria-pressed={overlayLayers[key]}
                onClick={() => updateOverlayLayers({ [key]: !overlayLayers[key] })}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className={styles.sectionHeading}>Nhóm điểm mốc</h3>
          <select
            className={styles.select}
            aria-label="Nhóm điểm mốc"
            value={groupHighlight}
            onChange={(e) => setGroupHighlight(e.target.value as typeof groupHighlight)}
          >
            <option value="all">Toàn bộ (0–32)</option>
            <option value="upper">Thân trên</option>
            <option value="lower">Thân dưới</option>
            <option value="leftArm">Tay trái</option>
            <option value="rightArm">Tay phải</option>
            <option value="leftLeg">Chân trái</option>
            <option value="rightLeg">Chân phải</option>
            <option value="headTorso">Đầu &amp; thân</option>
          </select>
          {analysis?.landmarks && (
            <select className={styles.select} aria-label="Điểm mốc đang xem"
              value={selectedLandmarkId ?? ''}
              onChange={event => setSelectedLandmarkId(event.target.value === '' ? null : Number(event.target.value))}>
              <option value="">Chọn một điểm mốc</option>
              {LANDMARK_CATALOG.filter(point => highlightSet.has(point.id)).map(point => (
                <option key={point.id} value={point.id}>#{point.id} · {point.vi}</option>
              ))}
            </select>
          )}
        </section>

        {selectedMeta && selectedPt && (
          <section style={{ padding: 8, borderRadius: 6, background: 'var(--pl-canvas)', border: '1px solid var(--pl-border)' }}>
            <h3 className={styles.sectionHeading}>
              #{selectedMeta.id} · {selectedMeta.vi}
            </h3>
            <p style={{ margin: '0 0 4px', fontSize: 11.5, color: 'var(--pl-ink-muted)' }}>
              {selectedMeta.en} · {selectedMeta.role}
            </p>
            <div style={{ fontSize: 12 }}>
              X: {selectedPt.x.toFixed(3)} · Y: {selectedPt.y.toFixed(3)} · Z: {(selectedPt.z ?? 0).toFixed(3)}
            </div>
            <div style={{ fontSize: 12 }}>
              Visibility: {((selectedPt.visibility ?? 1) * 100).toFixed(0)}%
              {pointConfidence(selectedPt) < 0.5 && (
                <span style={{ color: '#fb7185', marginLeft: 6 }}>Độ tin cậy thấp</span>
              )}
            </div>
          </section>
        )}

        </>}
        {inspector === 'results' && <section>
          <h3 className={styles.sectionHeading}>Phân tích kỹ thuật</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 6, marginBottom: 6 }}>
            <select
              className={styles.select}
              aria-label="Nhóm kỹ thuật"
              value={techGroup}
              onChange={(e) => setTechGroup(e.target.value as TechniqueGroupId)}
            >
              {Object.entries(TECHNIQUE_GROUP_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            {techGroup === 'kick' && (
              <select
                className={styles.select}
                aria-label="Chân đá"
                value={manualKickLeg}
                onChange={(e) => setManualKickLeg(e.target.value as typeof manualKickLeg)}
              >
                <option value="auto">Tự nhận chân đá</option>
                <option value="left">Chân đá: Trái</option>
                <option value="right">Chân đá: Phải</option>
              </select>
            )}
          </div>
          {report.metrics.length > 0 ? (
            <table className={styles.metricTable}>
              <tbody>
                {report.metrics.map((m) => (
                  <tr key={m.id}>
                    <th>{m.label}</th>
                    <td className={m.lowConfidence ? styles.analysisLowConfidence : undefined}>{m.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--pl-ink-muted)' }}>
              Ảnh không có dữ liệu 33 điểm mốc.
            </p>
          )}
          <p className={styles.disclaimer} style={{ marginTop: 8 }}>
            {report.disclaimer}
          </p>
        </section>}

        {inspector === 'tools' && <fieldset className={styles.analysisTools} disabled={analyzing}>
        <legend className={styles.sectionHeading}>Công cụ trên ảnh</legend>
        <div className={styles.analysisActions}>
          {ANNOTATION_TOOLS.map(({ id: toolId, label }) => (
            <button key={toolId} type="button" className={styles.iconBtn} aria-pressed={!panMode && tool === toolId}
              onClick={() => { setPanMode(false); setTool(toolId); setDrawStart(null); }}>{label}</button>
          ))}
        </div>
        <section>
          <h3 className={styles.sectionHeading}>Đo góc tùy chỉnh (A–B–C)</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 4 }}>
            <input className={styles.input} type="number" min={0} max={32} aria-label="Điểm A của góc" value={angleTriple.a} onChange={(e) => setAngleTriple({ ...angleTriple, a: Number(e.target.value) })} />
            <input className={styles.input} type="number" min={0} max={32} aria-label="Điểm B của góc" value={angleTriple.b} onChange={(e) => setAngleTriple({ ...angleTriple, b: Number(e.target.value) })} />
            <input className={styles.input} type="number" min={0} max={32} aria-label="Điểm C của góc" value={angleTriple.c} onChange={(e) => setAngleTriple({ ...angleTriple, c: Number(e.target.value) })} />
          </div>
          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
            <input className={styles.input} aria-label="Tên góc đo" value={angleTriple.label} onChange={(e) => setAngleTriple({ ...angleTriple, label: e.target.value })} />
            <button type="button" className={styles.primaryBtn} onClick={handleAddAngle}>
              Thêm
            </button>
          </div>
        </section>

        <section>
          <h3 className={styles.sectionHeading}>Đo khoảng cách tương đối</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 4 }}>
            <input className={styles.input} type="number" min={0} max={32} aria-label="Điểm đầu khoảng cách" value={distPair.a} onChange={(e) => setDistPair({ ...distPair, a: Number(e.target.value) })} />
            <input className={styles.input} type="number" min={0} max={32} aria-label="Điểm cuối khoảng cách" value={distPair.b} onChange={(e) => setDistPair({ ...distPair, b: Number(e.target.value) })} />
          </div>
          <button type="button" className={styles.iconBtn} style={{ marginTop: 4, width: '100%' }} onClick={handleAddDistance}>
            Thêm phép đo khoảng cách
          </button>
          {analysis?.landmarks && analysis.customDistances.length > 0 && (
            <table className={styles.metricTable} style={{ marginTop: 6 }}>
              <tbody>
                {analysis.customDistances.map((d) => {
                  const res = measureDistance(analysis.landmarks!, d.a, d.b, activePhoto.width, activePhoto.height, analysis.calibration);
                  return (
                    <tr key={d.id}>
                      <th>{d.label}</th>
                      <td>
                        {res ? `${res.pixel.toFixed(0)}px${res.bodyHeightRatio ? ` · ${(res.bodyHeightRatio * 100).toFixed(0)}% cao` : ''}` : 'Chưa đo được'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h3 className={styles.sectionHeading}>Ghi chú</h3>
          <textarea
            className={styles.textarea}
            rows={2}
            aria-label="Ghi chú ảnh"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={async () => {
              if (noteDraft === activePhoto.note) return;
              const { thumbnailUrl: _u, ...meta } = { ...activePhoto, note: noteDraft };
              void _u;
              updatePhotoSummary(activePhoto.id, { note: noteDraft });
              await photoRepository.updateMetadata(meta);
            }}
          />
        </section>
        </fieldset>}
        </div>
      </aside>
      </div>
    </div>
  );
}
