import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FolderInput,
  FolderPlus,
  Heart,
  RotateCcw,
  ScanLine,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { exportPhotosAsZip, triggerDownload } from '../../core/export/export-engine';
import { photoRepository } from '../../core/storage/photo-repository';
import { usePhotoLabStore } from '../../store/usePhotoLabStore';
import { CAPTURE_MODE_LABELS, TECHNIQUE_GROUP_LABELS, type LoadedPhotoSummary, type TechniqueGroupId } from '../../types';
import styles from '../../styles/photoLab.module.scss';

interface Props {
  onOpenPhoto: (id: string) => void;
  onReanalyzePhoto?: (id: string) => void;
  onCompareSelected?: () => void;
  mobileSheet?: boolean;
  onCloseMobile?: () => void;
}

const FILTER_CATS: { id: 'all' | 'favorite' | TechniqueGroupId; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'favorite', label: 'Yêu thích' },
  { id: 'kick', label: 'Đòn chân' },
  { id: 'hand', label: 'Đòn tay' },
  { id: 'stance', label: 'Tấn pháp' },
  { id: 'poomsae', label: 'Poomsae' },
  { id: 'normal', label: 'Thường' },
];

export function PhotoGalleryPanel({ onOpenPhoto, onReanalyzePhoto, onCompareSelected, mobileSheet, onCloseMobile }: Props) {
  const photos = usePhotoLabStore((s) => s.photos);
  const filters = usePhotoLabStore((s) => s.filters);
  const selectedIds = usePhotoLabStore((s) => s.selectedPhotoIds);
  const albums = usePhotoLabStore((s) => s.albums);
  const deletedUndoIds = usePhotoLabStore((s) => s.deletedUndoIds);
  const updateFilters = usePhotoLabStore((s) => s.updateFilters);
  const toggleSelectPhoto = usePhotoLabStore((s) => s.toggleSelectPhoto);
  const selectAllVisible = usePhotoLabStore((s) => s.selectAllVisible);
  const clearSelection = usePhotoLabStore((s) => s.clearSelection);
  const updatePhotoSummary = usePhotoLabStore((s) => s.updatePhotoSummary);
  const setDeletedUndoIds = usePhotoLabStore((s) => s.setDeletedUndoIds);
  const addAlbum = usePhotoLabStore((s) => s.addAlbum);
  const setComparePhotoAId = usePhotoLabStore((s) => s.setComparePhotoAId);
  const setComparePhotoBId = usePhotoLabStore((s) => s.setComparePhotoBId);

  const [newAlbumName, setNewAlbumName] = useState('');
  const [exporting, setExporting] = useState(false);
  const [destination, setDestination] = useState('');
  const [moving, setMoving] = useState(false);
  const [confirmAlbumId, setConfirmAlbumId] = useState<string | null>(null);
  const [deletingAlbum, setDeletingAlbum] = useState(false);

  const visiblePhotos = useMemo(() => {
    let list = photos.filter((p) => !p.softDeletedAt);
    if (filters.category === 'favorite') list = list.filter((p) => p.favorite);
    else if (filters.category !== 'all') list = list.filter((p) => p.techniqueGroup === filters.category);
    if (filters.side !== 'all') list = list.filter((p) => p.side === filters.side);
    if (filters.albumId === 'none') list = list.filter((p) => p.albumId == null);
    else if (filters.albumId !== 'all') list = list.filter((p) => p.albumId === filters.albumId);
    if (filters.sort === 'oldest') list = [...list].sort((a, b) => a.createdAt - b.createdAt);
    else if (filters.sort === 'group') list = [...list].sort((a, b) => a.techniqueGroup.localeCompare(b.techniqueGroup));
    else list = [...list].sort((a, b) => b.createdAt - a.createdAt);
    return list;
  }, [photos, filters]);

  const selection = new Set(selectedIds);
  const selectedPhotos = visiblePhotos.filter(photo => selection.has(photo.id));
  const albumNames = new Map(albums.map(album => [album.id, album.name]));

  const albumCounts = new Map<string | null, number>();
  let totalPhotos = 0;
  for (const photo of photos) {
    if (photo.softDeletedAt) continue;
    const albumId = photo.albumId ?? null;
    albumCounts.set(albumId, (albumCounts.get(albumId) ?? 0) + 1);
    totalPhotos++;
  }
  const selectedAlbum = albums.find(album => album.id === filters.albumId);
  const albumLabel = (album: { id: string; name: string }) => `${album.name} (${albumCounts.get(album.id) ?? 0})`;

  const handleDeleteAlbum = async () => {
    if (!selectedAlbum || confirmAlbumId !== selectedAlbum.id || moving || deletingAlbum) return;
    const { id, name } = selectedAlbum;
    setDeletingAlbum(true);
    try {
      await photoRepository.deleteAlbum(id);
      usePhotoLabStore.setState(state => ({
        albums: state.albums.filter(album => album.id !== id),
        photos: state.photos.map(photo => photo.albumId === id ? { ...photo, albumId: null } : photo),
        activeAlbumId: state.activeAlbumId === id ? null : state.activeAlbumId,
        filters: state.filters.albumId === id ? { ...state.filters, albumId: 'none' } : state.filters,
      }));
      setDestination(current => current === id ? '' : current);
      setConfirmAlbumId(null);
      toast.success(`Đã xóa album “${name}”`);
    } catch {
      toast.error('Không xóa được album. Vui lòng thử lại.');
    } finally {
      setDeletingAlbum(false);
    }
  };

  const handleMoveToAlbum = async () => {
    if (!destination || moving || deletingAlbum || !selectedPhotos.length) return;
    const albumId = destination === 'none' ? null : destination;
    setMoving(true);
    try {
      const moved = new Set(await photoRepository.movePhotosToAlbum(selectedPhotos.map(photo => photo.id), albumId));
      usePhotoLabStore.setState(state => ({
        photos: state.photos.map(photo => moved.has(photo.id) ? { ...photo, albumId } : photo),
        selectedPhotoIds: state.selectedPhotoIds.filter(id => !moved.has(id)),
      }));
      setDestination('');
      if (moved.size) {
        toast.success(albumId === null
          ? `Đã đưa ${moved.size} ảnh ra khỏi album`
          : `Đã chuyển ${moved.size} ảnh vào “${albumNames.get(albumId)}”`);
      } else {
        toast.info('Ảnh đã nằm ở vị trí đã chọn.');
      }
    } catch {
      toast.error('Không chuyển được ảnh. Vui lòng thử lại.');
    } finally {
      setMoving(false);
    }
  };

  const toggleFavorite = async (photo: LoadedPhotoSummary) => {
    const next = { ...photo, favorite: !photo.favorite };
    updatePhotoSummary(photo.id, { favorite: next.favorite });
    const { thumbnailUrl: _unused, ...meta } = next;
    void _unused;
    await photoRepository.updateMetadata(meta);
  };

  const handleSoftDelete = async (ids: string[]) => {
    if (ids.length === 0) return;
    const now = Date.now();
    for (const id of ids) {
      const p = photos.find((x) => x.id === id);
      if (!p) continue;
      updatePhotoSummary(id, { softDeletedAt: now });
      const { thumbnailUrl: _u, ...meta } = { ...p, softDeletedAt: now };
      void _u;
      await photoRepository.updateMetadata(meta);
    }
    setDeletedUndoIds(ids);
    clearSelection();
    toast.success(`Đã chuyển ${ids.length} ảnh vào thùng rác phiên`);
  };

  const handleUndoDelete = async () => {
    for (const id of deletedUndoIds) {
      const p = photos.find((x) => x.id === id);
      if (!p) continue;
      updatePhotoSummary(id, { softDeletedAt: null });
      const { thumbnailUrl: _u, ...meta } = { ...p, softDeletedAt: null };
      void _u;
      await photoRepository.updateMetadata(meta);
    }
    setDeletedUndoIds([]);
    toast.success('Đã khôi phục ảnh vừa xóa');
  };

  const handleDownloadZip = async () => {
    const targets = selectedIds.length > 0 ? visiblePhotos.filter((p) => selectedIds.includes(p.id)) : visiblePhotos;
    if (targets.length === 0) return;
    setExporting(true);
    try {
      const items = [];
      for (const p of targets) {
        const blob = await photoRepository.getOriginalBlob(p.id);
        if (blob) {
          const { thumbnailUrl: _u, ...meta } = p;
          void _u;
          items.push({ meta, blob });
        }
      }
      const zip = await exportPhotosAsZip(items);
      triggerDownload(zip, `taeklink-photo-lab-${Date.now()}.zip`);
      toast.success(`Đã xuất ${items.length} ảnh dưới dạng ZIP`);
    } catch {
      toast.error('Không thể nén ZIP ảnh.');
    } finally {
      setExporting(false);
    }
  };

  const handleCreateAlbum = async () => {
    const trimmed = newAlbumName.trim();
    if (!trimmed) return;
    const album = { id: `album-${Date.now()}`, name: trimmed, createdAt: Date.now() };
    await photoRepository.saveAlbum(album);
    addAlbum(album);
    setNewAlbumName('');
    toast.success(`Đã tạo album "${trimmed}"`);
  };

  const handleCompare = () => {
    if (selectedIds.length >= 2) {
      setComparePhotoAId(selectedIds[0]);
      setComparePhotoBId(selectedIds[1]);
      onCompareSelected?.();
      onCloseMobile?.();
    }
  };

  return (
    <>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>Thư viện ({visiblePhotos.length})</h2>
        <div style={{ display: 'flex', gap: 4 }}>
          {deletedUndoIds.length > 0 && (
            <button type="button" className={styles.miniBtn} onClick={handleUndoDelete} title="Khôi phục ảnh vừa xóa">
              <RotateCcw size={13} />
            </button>
          )}
          <button
            type="button"
            className={styles.miniBtn}
            onClick={() =>
              selectedIds.length === visiblePhotos.length
                ? clearSelection()
                : selectAllVisible(visiblePhotos.map((p) => p.id))
            }
            title="Chọn tất cả"
          >
            {selectedIds.length === visiblePhotos.length && visiblePhotos.length > 0 ? (
              <CheckSquare size={13} />
            ) : (
              <Square size={13} />
            )}
          </button>
          <button
            type="button"
            className={styles.miniBtn}
            disabled={visiblePhotos.length === 0 || exporting}
            onClick={handleDownloadZip}
            title="Tải ZIP"
          >
            <Download size={13} />
          </button>
          {selectedIds.length > 0 && (
            <button
              type="button"
              className={styles.miniBtn}
              onClick={() => handleSoftDelete(selectedIds)}
              title="Xóa ảnh đã chọn"
              disabled={moving || deletingAlbum}
            >
              <Trash2 size={13} />
            </button>
          )}
          {mobileSheet && onCloseMobile && (
            <button type="button" className={styles.miniBtn} onClick={onCloseMobile} aria-label="Đóng thư viện">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <div className={styles.panelBody}>
        <div className={styles.filterWrap}>
          {FILTER_CATS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`${styles.miniBtn} ${filters.category === cat.id ? styles.chipActive : ''}`}
              onClick={() => updateFilters({ category: cat.id })}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 6 }}>
          <select
            className={styles.select}
            aria-label="Lọc bên"
            value={filters.side}
            onChange={(e) => updateFilters({ side: e.target.value as typeof filters.side })}
          >
            <option value="all">Mọi bên</option>
            <option value="left">Bên trái</option>
            <option value="right">Bên phải</option>
            <option value="both">Hai bên</option>
          </select>
          <select
            className={styles.select}
            aria-label="Sắp xếp"
            value={filters.sort}
            onChange={(e) => updateFilters({ sort: e.target.value as typeof filters.sort })}
          >
            <option value="newest">Mới nhất</option>
            <option value="oldest">Cũ nhất</option>
            <option value="group">Nhóm kỹ thuật</option>
          </select>
        </div>

        <div className={styles.albumFilterRow}>
          <select
            className={styles.select}
            aria-label="Lọc album"
            value={filters.albumId}
            disabled={deletingAlbum}
            onChange={(e) => {
              setConfirmAlbumId(null);
              updateFilters({ albumId: e.target.value });
            }}
          >
            <option value="all">Tất cả folder ({totalPhotos})</option>
            <option value="none">Chưa có album ({albumCounts.get(null) ?? 0})</option>
            <optgroup label="10 tấn (Stances)">
              {albums
                .filter((a) => a.category === 'stance')
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {albumLabel(a)}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Đòn chân (Kicks)">
              {albums
                .filter((a) => a.category === 'kick')
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {albumLabel(a)}
                  </option>
                ))}
            </optgroup>
            {albums.some((a) => !a.category || a.category === 'custom') && (
              <optgroup label="Tùy chỉnh">
                {albums
                  .filter((a) => !a.category || a.category === 'custom')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {albumLabel(a)}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
          {selectedAlbum && (
            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Xóa album"
              title="Xóa album"
              disabled={moving || deletingAlbum}
              onClick={() => setConfirmAlbumId(selectedAlbum.id)}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>

        {selectedAlbum && confirmAlbumId === selectedAlbum.id && (
          <div className={styles.albumMoveForm}>
            <span>Xóa album “{selectedAlbum.name}”? Ảnh trong album sẽ chuyển về Chưa có album.</span>
            <div className={styles.filterWrap}>
              <button type="button" className={styles.miniBtn} disabled={deletingAlbum} onClick={() => setConfirmAlbumId(null)}>
                Hủy
              </button>
              <button type="button" className={styles.miniBtn} disabled={deletingAlbum} onClick={() => void handleDeleteAlbum()}>
                {deletingAlbum ? 'Đang xóa…' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 4 }}>
          <input
            className={styles.input}
            placeholder="Tên album mới..."
            value={newAlbumName}
            onChange={(e) => setNewAlbumName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateAlbum()}
          />
          <button type="button" className={styles.iconBtn} onClick={handleCreateAlbum} aria-label="Tạo album">
            <FolderPlus size={15} />
          </button>
        </div>

        {selectedPhotos.length > 0 && (albums.length > 0 || selectedPhotos.some(photo => photo.albumId)) && (
          <form
            className={styles.albumMoveForm}
            onSubmit={(event) => {
              event.preventDefault();
              void handleMoveToAlbum();
            }}
          >
            <label htmlFor={mobileSheet ? 'photo-album-move-mobile' : 'photo-album-move'}>
              Chuyển {selectedPhotos.length} ảnh đã chọn
            </label>
            <select
              id={mobileSheet ? 'photo-album-move-mobile' : 'photo-album-move'}
              className={styles.select}
              aria-label="Album đích"
              value={destination}
              disabled={moving || deletingAlbum}
              onChange={(event) => setDestination(event.target.value)}
            >
              <option value="">Chọn album đích…</option>
              <option value="none">Không thuộc album</option>
              {albums.map(album => <option key={album.id} value={album.id}>{albumLabel(album)}</option>)}
            </select>
            <button type="submit" className={styles.primaryBtn} disabled={!destination || moving || deletingAlbum}>
              <FolderInput size={15} aria-hidden="true" />
              {moving ? 'Đang chuyển…' : 'Chuyển ảnh'}
            </button>
          </form>
        )}

        {selectedIds.length >= 2 && (
          <button type="button" className={styles.primaryBtn} onClick={handleCompare}>
            So sánh {selectedIds.length} ảnh đã chọn
          </button>
        )}

        {visiblePhotos.length === 0 ? (
          <p style={{ margin: '18px 0', fontSize: 12.5, color: 'var(--pl-ink-muted)', textAlign: 'center' }}>
            Chưa có ảnh nào trong bộ lọc này. Hãy bật camera để chụp ảnh đầu tiên.
          </p>
        ) : (
          <div className={styles.photoGrid}>
            {visiblePhotos.map((p) => {
              const selected = selectedIds.includes(p.id);
              return (
                <div
                  key={p.id}
                  className={`${styles.photoCard} ${selected ? styles.photoCardSelected : ''}`}
                >
                  <button
                    type="button"
                    className={styles.photoThumbBtn}
                    onClick={() => {
                      onOpenPhoto(p.id);
                      onCloseMobile?.();
                    }}
                  >
                    <img src={p.thumbnailUrl} alt={p.title} loading="lazy" />
                  </button>
                  <div className={styles.photoMeta}>
                    <span className={styles.photoTitleText} title={p.title}>
                      {p.title}
                    </span>
                    <span>
                      {TECHNIQUE_GROUP_LABELS[p.techniqueGroup]} · {CAPTURE_MODE_LABELS[p.captureMode]}
                    </span>
                    <span>
                      {p.width}×{p.height}
                    </span>
                    {p.albumId && albumNames.has(p.albumId) && (
                      <span className={styles.photoTitleText} title={albumNames.get(p.albumId)}>
                        {albumNames.get(p.albumId)}
                      </span>
                    )}
                    {onReanalyzePhoto && (
                      <button type="button" className={`${styles.miniBtn} ${styles.analysisGalleryAction}`}
                        aria-label={`Phân tích lại ${p.title}`}
                        onClick={() => onReanalyzePhoto(p.id)}>
                        <ScanLine size={14} aria-hidden="true" /> Phân tích lại
                      </button>
                    )}
                    <div className={styles.photoCardActions}>
                      <button
                        type="button"
                        className={styles.miniBtn}
                        onClick={() => toggleSelectPhoto(p.id)}
                        aria-label="Chọn ảnh"
                        aria-pressed={selected}
                      >
                        {selected ? <CheckSquare size={12} /> : <Square size={12} />}
                      </button>
                      <button
                        type="button"
                        className={styles.miniBtn}
                        onClick={() => toggleFavorite(p)}
                        aria-label="Yêu thích"
                        disabled={moving || deletingAlbum}
                        style={p.favorite ? { color: '#f43f5e' } : undefined}
                      >
                        <Heart size={12} fill={p.favorite ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        className={styles.miniBtn}
                        onClick={() => handleSoftDelete([p.id])}
                        aria-label="Xóa ảnh"
                        disabled={moving || deletingAlbum}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
