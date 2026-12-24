import { useEffect, useState } from 'react';
import {
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useStudioShortcuts } from '../hooks/useStudioShortcuts';
import { AnimationsTab } from '../panels/AnimationsTab';
import { ConfigPanel } from '../panels/ConfigPanel';
import { ExportTab } from '../panels/ExportTab';
import { FrameEditorTab } from '../panels/FrameEditorTab';
import { FramesGalleryTab } from '../panels/FramesGalleryTab';
import { PreviewCanvasPanel } from '../panels/PreviewCanvasPanel';
import { QualityTab } from '../panels/QualityTab';
import { ViewActionsTab } from '../panels/ViewActionsTab';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { RightPanelTab } from '../types/studio.types';
import { studioWorkerClient } from '../workers/studio-worker-client';
import styles from '../styles/studio.module.scss';

export default function SpriteSheetStudioPage() {
  useStudioShortcuts();

  const [leftWidth, setLeftWidth] = useState(300);
  const [rightWidth, setRightWidth] = useState(410);
  const [mobilePane, setMobilePane] = useState<'CONFIG' | 'PREVIEW' | 'OUTPUT'>('PREVIEW');

  const sourceImage = useSpriteStudioStore((s) => s.sourceImage);
  const frames = useSpriteStudioStore((s) => s.frames);
  const isStale = useSpriteStudioStore((s) => s.isStale);
  const rightPanelOpen = useSpriteStudioStore((s) => s.rightPanelOpen);
  const activeRightTab = useSpriteStudioStore((s) => s.activeRightTab);
  const qualityFindings = useSpriteStudioStore((s) => s.qualityFindings);
  const undoCount = useSpriteStudioStore((s) => s.undoStack.length);
  const redoCount = useSpriteStudioStore((s) => s.redoStack.length);
  const hasUnsavedChanges = useSpriteStudioStore((s) => s.hasUnsavedChanges);

  const setRightPanelOpen = useSpriteStudioStore((s) => s.setRightPanelOpen);
  const setActiveRightTab = useSpriteStudioStore((s) => s.setActiveRightTab);
  const setCanvasMode = useSpriteStudioStore((s) => s.setCanvasMode);
  const undo = useSpriteStudioStore((s) => s.undo);
  const redo = useSpriteStudioStore((s) => s.redo);
  const resetWorkspace = useSpriteStudioStore((s) => s.resetWorkspace);

  // Release all RAM resources (Object URLs, ImageBitmaps, Workers) on unmount
  useEffect(() => {
    return () => {
      studioWorkerClient.dispose();
      useSpriteStudioStore.getState().resetWorkspace();
    };
  }, []);

  // Warn user before leaving with unexported changes (no session persistence)
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  const startSplitterDrag = (side: 'LEFT' | 'RIGHT', e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const initial = side === 'LEFT' ? leftWidth : rightWidth;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      if (side === 'LEFT') {
        setLeftWidth(Math.max(240, Math.min(460, initial + dx)));
      } else {
        setRightWidth(Math.max(320, Math.min(680, initial - dx)));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const errorCount = qualityFindings.filter((f) => f.severity === 'ERROR').length;
  const warningCount = qualityFindings.filter((f) => f.severity === 'WARNING').length;

  return (
    <div className={styles.workspaceRoot} data-testid="sprite-sheet-studio-workspace">
      {/* Top Studio Toolbar */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarGroup}>
          <h1 className={styles.studioTitle}>Sprite Sheet Studio</h1>
          <Badge tone="neutral" className={styles.ramBadge}>Chỉ lưu RAM</Badge>
          {isStale ? <Badge tone="brand">Lưới đã đổi — Cần tạo lại</Badge> : null}
        </div>

        <div className={styles.toolbarGroup}>
          <Button
            variant="ghost"
            size="sm"
            disabled={undoCount === 0}
            onClick={undo}
            title="Hoàn tác (Ctrl/Cmd + Z)"
            aria-label="Hoàn tác"
          >
            <Undo2 size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={redoCount === 0}
            onClick={redo}
            title="Làm lại (Ctrl/Cmd + Shift + Z)"
            aria-label="Làm lại"
          >
            <Redo2 size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!sourceImage && frames.length === 0}
            onClick={resetWorkspace}
            leftIcon={<RotateCcw size={13} />}
          >
            Xóa hết
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setRightPanelOpen(!rightPanelOpen)}
            leftIcon={rightPanelOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            data-testid="toggle-right-panel-btn"
            className={styles.desktopOnly}
          >
            {rightPanelOpen ? 'Ẩn kết quả' : `Kết quả (${frames.length})`}
          </Button>
        </div>
      </div>

      {/* Mobile Pane Switcher */}
      <div className={styles.mobileTabs}>
        {(['CONFIG', 'PREVIEW', 'OUTPUT'] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            className={`${styles.mobileTabBtn} ${mobilePane === pane ? styles.active : ''}`}
            aria-pressed={mobilePane === pane}
            onClick={() => {
              setMobilePane(pane);
              if (pane === 'OUTPUT') setRightPanelOpen(true);
            }}
          >
            {pane === 'CONFIG' ? 'Cấu hình' : pane === 'PREVIEW' ? 'Xem trước' : `Frame (${frames.length})`}
          </button>
        ))}
      </div>

      {/* 3-Panel Split Workspace */}
      <div className={styles.panesContainer}>
        <aside
          className={`${styles.leftPanel} ${mobilePane !== 'CONFIG' ? styles.hiddenOnMobile : ''}`}
          style={{ width: leftWidth }}
        >
          <ConfigPanel />
        </aside>

        <div
          className={styles.splitter}
          onMouseDown={(e) => startSplitterDrag('LEFT', e)}
          role="separator"
          aria-orientation="vertical"
        />

        <section
          className={`${styles.centerPanel} ${mobilePane !== 'PREVIEW' ? styles.hiddenOnMobile : ''}`}
        >
          <PreviewCanvasPanel />
        </section>

        {rightPanelOpen ? (
          <>
            <div
              className={styles.splitter}
              onMouseDown={(e) => startSplitterDrag('RIGHT', e)}
              role="separator"
              aria-orientation="vertical"
            />
            <aside
              className={`${styles.rightPanel} ${mobilePane !== 'OUTPUT' ? styles.hiddenOnMobile : ''}`}
              style={{ width: rightWidth }}
              data-testid="studio-right-panel"
            >
              <div className={styles.tabBar} role="tablist">
                {(
                  [
                    ['FRAMES', `Frame (${frames.length})`],
                    ['EDITOR', 'Chỉnh sửa'],
                    ['ANIMATIONS', 'Hoạt ảnh'],
                    ['VIEW', 'Chế độ View'],
                    ['QUALITY', `Chất lượng (${errorCount + warningCount})`],
                    ['EXPORT', 'Xuất file'],
                  ] as Array<[RightPanelTab, string]>
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={activeRightTab === tab}
                    className={`${styles.tabBtn} ${activeRightTab === tab ? styles.active : ''}`}
                    onClick={() => {
                      setActiveRightTab(tab);
                      if (tab === 'VIEW') {
                        setCanvasMode('VIEW');
                      }
                    }}
                    data-testid={`right-tab-${tab}`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className={styles.tabContent}>
                {activeRightTab === 'FRAMES' ? <FramesGalleryTab /> : null}
                {activeRightTab === 'EDITOR' ? <FrameEditorTab /> : null}
                {activeRightTab === 'ANIMATIONS' ? <AnimationsTab /> : null}
                {activeRightTab === 'VIEW' ? <ViewActionsTab /> : null}
                {activeRightTab === 'QUALITY' ? <QualityTab /> : null}
                {activeRightTab === 'EXPORT' ? <ExportTab /> : null}
              </div>
            </aside>
          </>
        ) : null}
      </div>

      {/* Bottom Status Bar */}
      <footer className={styles.statusBar} data-testid="studio-status-bar">
        <span>
          {sourceImage
            ? `${sourceImage.fileName} • ${sourceImage.width}×${sourceImage.height} • ${sourceImage.hasAlphaChannel ? 'RGBA' : 'RGB'}`
            : 'Chưa tải ảnh'}
        </span>
        <span>
          Số frame: {frames.length} • Chất lượng: {errorCount} lỗi / {warningCount} cảnh báo
        </span>
      </footer>
    </div>
  );
}
