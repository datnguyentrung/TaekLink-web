import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Camera,
  Columns2,
  Images,
  SlidersHorizontal,
  ScanEye,
} from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { AnalysisWorkspace } from '../components/analysis/AnalysisWorkspace';
import { CameraWorkspace } from '../components/camera/CameraWorkspace';
import { ComparisonWorkspace } from '../components/comparison/ComparisonWorkspace';
import { PhotoGalleryPanel } from '../components/gallery/PhotoGalleryPanel';
import { MotionSequencePlayer } from '../components/motion/MotionSequencePlayer';
import { PresetManagerModal } from '../components/presets/PresetManagerModal';
import { photoRepository } from '../core/storage/photo-repository';
import { usePhotoLabStore } from '../store/usePhotoLabStore';
import type { PhotoLabTab } from '../types';
import styles from '../styles/photoLab.module.scss';

const TABS: { id: PhotoLabTab; label: string; icon: typeof Camera }[] = [
  { id: 'capture', label: 'Chụp', icon: Camera },
  { id: 'analyze', label: 'Phân tích', icon: ScanEye },
  { id: 'compare', label: 'So sánh', icon: Columns2 },
  { id: 'motion', label: 'Chuỗi động', icon: Activity },
];

export default function PhotoLabPage() {
  const activeTab = usePhotoLabStore((s) => s.activeTab);
  const setActiveTab = usePhotoLabStore((s) => s.setActiveTab);
  const setPhotos = usePhotoLabStore((s) => s.setPhotos);
  const setAlbums = usePhotoLabStore((s) => s.setAlbums);
  const setCustomPresets = usePhotoLabStore((s) => s.setCustomPresets);
  const setReferencePoses = usePhotoLabStore((s) => s.setReferencePoses);
  const setActivePhotoId = usePhotoLabStore((s) => s.setActivePhotoId);
  const galleryOpenMobile = usePhotoLabStore((s) => s.galleryOpenMobile);
  const setGalleryOpenMobile = usePhotoLabStore((s) => s.setGalleryOpenMobile);
  const photoCount = usePhotoLabStore((s) => s.photos.filter((p) => !p.softDeletedAt).length);

  const [presetOpen, setPresetOpen] = useState(false);
  const [reanalysis, setReanalysis] = useState<{ id: string; request: number } | null>(null);
  const reanalysisSequence = useRef(0);
  const galleryDialogRef = useRef<HTMLDialogElement>(null);
  const activePhotoId = usePhotoLabStore((s) => s.activePhotoId);

  useEffect(() => {
    const dialog = galleryDialogRef.current;
    if (galleryOpenMobile && dialog && !dialog.open) dialog.showModal();
  }, [galleryOpenMobile]);

  // Hydrate persisted IndexedDB state on mount, and release Object URLs on unmount.
  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    Promise.all([
      photoRepository.listPhotos(),
      photoRepository.ensureDefaultAlbums(),
      photoRepository.listCustomPresets(),
      photoRepository.listReferencePoses(),
    ])
      .then(([photoRows, albums, customPresets, refs]) => {
        if (cancelled) return;
        const summaries = photoRows.map(({ meta, thumbnailBlob }) => {
          const url = thumbnailBlob ? URL.createObjectURL(thumbnailBlob) : '';
          if (url) createdUrls.push(url);
          return { ...meta, thumbnailUrl: url };
        });
        setPhotos(summaries);
        setAlbums(albums);
        setCustomPresets(customPresets);
        setReferencePoses(refs);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [setAlbums, setCustomPresets, setPhotos, setReferencePoses]);

  const handleOpenPhoto = (id: string) => {
    setReanalysis(null);
    setActivePhotoId(id);
    setActiveTab('analyze');
  };
  const handleReanalyzePhoto = (id: string) => {
    setReanalysis({ id, request: ++reanalysisSequence.current });
    setActivePhotoId(id);
    setActiveTab('analyze');
    setGalleryOpenMobile(false);
  };

  return (
    <div className={`${styles.page} ${activeTab === 'analyze' ? styles.analysisLight : ''}`} data-testid="photo-lab-page">
      <header className={styles.topBar}>
        <div className={styles.brandGroup}>
          <Link to={ROUTES.SUPPORT} className={styles.iconBtn} aria-label="Quay lại Support">
            <ArrowLeft size={16} />
          </Link>
          <h1 className={styles.pageTitle}>Photo Lab</h1>
        </div>

        <nav className={styles.tabRow} aria-label="Chế độ làm việc">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              data-testid={`photo-lab-tab-${id}`}
              className={`${styles.tabBtn} ${activeTab === id ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className={styles.topActions}>
          <button type="button" className={styles.iconBtn} onClick={() => setPresetOpen(true)}>
            <SlidersHorizontal size={15} />
            <span>Preset</span>
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => setGalleryOpenMobile(true)}
            aria-label="Mở thư viện ảnh"
            data-testid="open-mobile-gallery"
          >
            <Images size={15} />
            <span>{photoCount}</span>
          </button>
        </div>
      </header>

      <div className={`${styles.mainLayout} ${activeTab !== 'capture' ? styles.mainLayoutFull : ''}`}>
        <main className={styles.workspacePane}>
          {activeTab === 'capture' && <CameraWorkspace />}
          {activeTab === 'analyze' && (
            <AnalysisWorkspace
              onOpenLibrary={() => setGalleryOpenMobile(true)}
              reanalysisRequest={reanalysis?.id === activePhotoId ? reanalysis?.request : undefined}
              onReanalysisStarted={() => setReanalysis(null)}
            />
          )}
          {activeTab === 'compare' && <ComparisonWorkspace />}
          {activeTab === 'motion' && <MotionSequencePlayer />}
        </main>

        {activeTab === 'capture' && (
          <aside className={styles.gallerySidebar} aria-label="Thư viện ảnh phiên">
            <PhotoGalleryPanel
              onOpenPhoto={handleOpenPhoto}
              onReanalyzePhoto={handleReanalyzePhoto}
              onCompareSelected={() => setActiveTab('compare')}
            />
          </aside>
        )}
      </div>

      {galleryOpenMobile && (
        <dialog
          ref={galleryDialogRef}
          className={styles.bottomSheetBackdrop}
          onClick={() => setGalleryOpenMobile(false)}
          onCancel={() => setGalleryOpenMobile(false)}
          aria-label="Thư viện ảnh"
        >
          <div className={styles.bottomSheet} onClick={(e) => e.stopPropagation()}>
            <PhotoGalleryPanel
              mobileSheet
              onCloseMobile={() => setGalleryOpenMobile(false)}
              onOpenPhoto={handleOpenPhoto}
              onReanalyzePhoto={handleReanalyzePhoto}
              onCompareSelected={() => setActiveTab('compare')}
            />
          </div>
        </dialog>
      )}

      <PresetManagerModal open={presetOpen} onClose={() => setPresetOpen(false)} />
    </div>
  );
}
