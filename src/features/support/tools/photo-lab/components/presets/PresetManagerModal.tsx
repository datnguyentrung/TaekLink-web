import { useState } from 'react';
import { Copy, Download, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { BUILT_IN_PRESETS, parsePresetJson, serializePreset } from '../../core/presets/preset-schema';
import { triggerDownload } from '../../core/export/export-engine';
import { photoRepository } from '../../core/storage/photo-repository';
import { usePhotoLabStore } from '../../store/usePhotoLabStore';
import { TECHNIQUE_GROUP_LABELS, type AnalysisPreset } from '../../types';
import styles from '../../styles/photoLab.module.scss';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function PresetManagerModal({ open, onClose }: Props) {
  const customPresets = usePhotoLabStore((s) => s.customPresets);
  const activePresetId = usePhotoLabStore((s) => s.activePresetId);
  const applyPreset = usePhotoLabStore((s) => s.applyPreset);
  const upsertCustomPreset = usePhotoLabStore((s) => s.upsertCustomPreset);
  const removeCustomPreset = usePhotoLabStore((s) => s.removeCustomPreset);

  const [jsonText, setJsonText] = useState('');

  if (!open) return null;

  const allPresets = [...BUILT_IN_PRESETS, ...customPresets];

  const handleDuplicate = async (preset: AnalysisPreset) => {
    const copy: AnalysisPreset = {
      ...preset,
      id: `preset-custom-${Date.now()}`,
      name: `${preset.name} (Bản sao)`,
      isBuiltIn: false,
    };
    await photoRepository.saveCustomPreset(copy);
    upsertCustomPreset(copy);
    toast.success('Đã tạo bản sao preset');
  };

  const handleImport = async () => {
    const res = parsePresetJson(jsonText);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    await photoRepository.saveCustomPreset(res.preset);
    upsertCustomPreset(res.preset);
    setJsonText('');
    toast.success(`Đã nhập preset "${res.preset.name}"`);
  };

  const handleDelete = async (id: string) => {
    await photoRepository.deleteCustomPreset(id);
    removeCustomPreset(id);
    toast.success('Đã xóa preset tùy chỉnh');
  };

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true" aria-label="Quản lý preset">
      <div className={styles.drawer} onClick={(e) => e.stopPropagation()}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>Preset phân tích ({allPresets.length})</h2>
          <button type="button" className={styles.miniBtn} onClick={onClose} aria-label="Đóng">
            <X size={16} />
          </button>
        </div>
        <div className={styles.panelBody}>
          {allPresets.map((p) => (
            <div
              key={p.id}
              style={{
                padding: 10,
                borderRadius: 6,
                border: `1px solid ${activePresetId === p.id ? 'var(--pl-accent-capture)' : 'var(--pl-border)'}`,
                background: 'var(--pl-canvas)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ fontSize: 13 }}>{p.name}</strong>
                <span style={{ fontSize: 11, color: 'var(--pl-ink-muted)' }}>
                  {TECHNIQUE_GROUP_LABELS[p.techniqueGroup]}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--pl-ink-muted)' }}>{p.description}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                <button
                  type="button"
                  className={styles.miniBtn}
                  onClick={() => {
                    applyPreset(p.id);
                    toast.success(`Đã áp dụng "${p.name}"`);
                    onClose();
                  }}
                >
                  Áp dụng
                </button>
                <button type="button" className={styles.miniBtn} onClick={() => void handleDuplicate(p)}>
                  <Copy size={12} /> Sao chép
                </button>
                <button
                  type="button"
                  className={styles.miniBtn}
                  onClick={() =>
                    triggerDownload(
                      new Blob([serializePreset(p)], { type: 'application/json' }),
                      `${p.id}.json`,
                    )
                  }
                >
                  <Download size={12} /> JSON
                </button>
                {!p.isBuiltIn && (
                  <button type="button" className={styles.miniBtn} onClick={() => void handleDelete(p.id)}>
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>
          ))}

          <section style={{ marginTop: 8 }}>
            <h3 className={styles.sectionHeading}>Nhập preset JSON</h3>
            <textarea
              className={styles.textarea}
              rows={5}
              placeholder="Dán nội dung JSON preset..."
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
            />
            <button
              type="button"
              className={styles.primaryBtn}
              style={{ marginTop: 6, width: '100%' }}
              disabled={!jsonText.trim()}
              onClick={() => void handleImport()}
            >
              <Upload size={14} /> Nhập preset
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
