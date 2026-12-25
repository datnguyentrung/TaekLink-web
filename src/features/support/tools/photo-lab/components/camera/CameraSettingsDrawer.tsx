import { X } from 'lucide-react';
import { usePhotoLabStore } from '../../store/usePhotoLabStore';
import type { CameraDeviceInfo } from '../../core/camera/camera-controller';
import styles from '../../styles/photoLab.module.scss';

interface Props {
  open: boolean;
  onClose: () => void;
  devices: CameraDeviceInfo[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  zoomSupported: boolean;
  zoomRange: { min: number; max: number; step: number };
}

export function CameraSettingsDrawer({
  open,
  onClose,
  devices,
  selectedDeviceId,
  onSelectDevice,
  zoomSupported,
  zoomRange,
}: Props) {
  const cameraSettings = usePhotoLabStore((s) => s.cameraSettings);
  const updateCameraSettings = usePhotoLabStore((s) => s.updateCameraSettings);
  const targetConfig = usePhotoLabStore((s) => s.targetConfig);
  const updateTargetConfig = usePhotoLabStore((s) => s.updateTargetConfig);

  if (!open) return null;

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true" aria-label="Thiết lập nâng cao">
      <div className={styles.drawer} onClick={(e) => e.stopPropagation()}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>Thiết lập camera &amp; nhận diện</h2>
          <button type="button" className={styles.miniBtn} onClick={onClose} aria-label="Đóng">
            <X size={16} />
          </button>
        </div>

        <div className={styles.panelBody}>
          <section>
            <h3 className={styles.sectionHeading}>Thiết bị &amp; khung hình</h3>
            {devices.length > 0 && (
              <label className={styles.fieldRow}>
                Thiết bị camera
                <select
                  className={styles.select}
                  value={selectedDeviceId}
                  onChange={(e) => onSelectDevice(e.target.value)}
                >
                  <option value="">Tự động</option>
                  {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className={styles.fieldRow} style={{ marginTop: 8 }}>
              Tỷ lệ khung hình
              <select
                className={styles.select}
                value={cameraSettings.aspectRatio}
                onChange={(e) =>
                  updateCameraSettings({ aspectRatio: e.target.value as typeof cameraSettings.aspectRatio })
                }
              >
                <option value="auto">Tự động theo camera</option>
                <option value="16:9">16:9 (Ngang)</option>
                <option value="4:3">4:3</option>
                <option value="1:1">1:1 (Vuông)</option>
                <option value="9:16">9:16 (Dọc)</option>
              </select>
            </label>

            <label className={styles.fieldRow} style={{ marginTop: 8 }}>
              Phóng to ({cameraSettings.zoom.toFixed(1)}× {!zoomSupported ? '· Digital' : ''})
              <input
                type="range"
                min={zoomRange.min}
                max={zoomRange.max}
                step={zoomRange.step}
                value={cameraSettings.zoom}
                onChange={(e) => updateCameraSettings({ zoom: Number(e.target.value) })}
              />
            </label>
          </section>

          <section>
            <h3 className={styles.sectionHeading}>Chụp thủ công &amp; giữ tư thế</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
              <label className={styles.fieldRow}>
                Đếm ngược (giây)
                <select
                  className={styles.select}
                  value={cameraSettings.countdownSec}
                  onChange={(e) =>
                    updateCameraSettings({ countdownSec: Number(e.target.value) as typeof cameraSettings.countdownSec })
                  }
                >
                  {[0, 2, 3, 5, 10].map((v) => (
                    <option key={v} value={v}>
                      {v === 0 ? 'Tắt' : `${v}s`}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldRow}>
                Số ảnh chụp liên tiếp
                <input
                  className={styles.input}
                  type="number"
                  min={1}
                  max={10}
                  value={cameraSettings.burstCount}
                  onChange={(e) =>
                    updateCameraSettings({ burstCount: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })
                  }
                />
              </label>
              <label className={styles.fieldRow}>
                Khoảng cách burst (ms)
                <input
                  className={styles.input}
                  type="number"
                  min={200}
                  max={5000}
                  step={100}
                  value={cameraSettings.burstIntervalMs}
                  onChange={(e) =>
                    updateCameraSettings({
                      burstIntervalMs: Math.max(200, Math.min(5000, Number(e.target.value) || 500)),
                    })
                  }
                />
              </label>
              <label className={styles.fieldRow}>
                Giữ tư thế tự chụp (s)
                <select
                  className={styles.select}
                  value={cameraSettings.poseHoldSec}
                  onChange={(e) =>
                    updateCameraSettings({ poseHoldSec: Number(e.target.value) as typeof cameraSettings.poseHoldSec })
                  }
                >
                  {[1, 2, 3, 4, 5].map((v) => (
                    <option key={v} value={v}>
                      {v}s
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section>
            <h3 className={styles.sectionHeading}>Hiển thị &amp; âm thanh</h3>
            <div className={styles.filterWrap}>
              {(
                [
                  ['mirror', 'Phản chiếu'],
                  ['showSkeleton', 'Khung xương'],
                  ['showLandmarkIds', 'ID điểm mốc'],
                  ['showGrid', 'Lưới căn chỉnh'],
                  ['showCenterline', 'Đường trung tâm'],
                  ['showSafeZone', 'Vùng an toàn'],
                  ['showTargets', 'Mục tiêu đá/tay'],
                  ['guideAudio', 'Âm hướng dẫn'],
                  ['shutterAudio', 'Âm chụp ảnh'],
                  ['flash', 'Hiệu ứng flash'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`${styles.chip} ${cameraSettings[key] ? styles.chipActive : ''}`}
                  onClick={() => updateCameraSettings({ [key]: !cameraSettings[key] })}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className={styles.sectionHeading}>Mục tiêu đá / đòn tay (2D)</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
              <label className={styles.fieldRow}>
                Phía mục tiêu
                <select
                  className={styles.select}
                  value={targetConfig.sideMode}
                  onChange={(e) => updateTargetConfig({ sideMode: e.target.value as typeof targetConfig.sideMode })}
                >
                  <option value="both">Cả hai bên</option>
                  <option value="left">Bên trái</option>
                  <option value="right">Bên phải</option>
                </select>
              </label>
              <label className={styles.fieldRow}>
                Cao độ mặc định
                <select
                  className={styles.select}
                  value={targetConfig.heightPreset}
                  onChange={(e) =>
                    updateTargetConfig({
                      heightPreset: e.target.value as typeof targetConfig.heightPreset,
                      followBodyHeight: e.target.value !== 'custom',
                    })
                  }
                >
                  <option value="eye">Ngang mắt</option>
                  <option value="head">Ngang đầu</option>
                  <option value="chest">Ngang ngực</option>
                  <option value="belly">Ngang bụng</option>
                  <option value="custom">Cố định tùy chỉnh</option>
                </select>
              </label>
              <label className={styles.fieldRow}>
                Độ nhạy va chạm
                <select
                  className={styles.select}
                  value={targetConfig.sensitivity}
                  onChange={(e) =>
                    updateTargetConfig({ sensitivity: e.target.value as typeof targetConfig.sensitivity })
                  }
                >
                  <option value="low">Thấp (ít nhầm)</option>
                  <option value="medium">Vừa</option>
                  <option value="high">Cao (nhạy hơn)</option>
                </select>
              </label>
              <label className={styles.fieldRow}>
                Bám chiều cao cơ thể
                <select
                  className={styles.select}
                  value={targetConfig.followBodyHeight ? 'yes' : 'no'}
                  onChange={(e) => updateTargetConfig({ followBodyHeight: e.target.value === 'yes' })}
                >
                  <option value="yes">Có</option>
                  <option value="no">Cố định</option>
                </select>
              </label>
            </div>
            <label className={styles.fieldRow} style={{ marginTop: 8 }}>
              Khoảng cách hai bên ({Math.round(targetConfig.horizontalOffset * 100)}%)
              <input
                type="range"
                min={0.14}
                max={0.44}
                step={0.01}
                value={targetConfig.horizontalOffset}
                onChange={(e) => updateTargetConfig({ horizontalOffset: Number(e.target.value) })}
              />
            </label>
            <label className={styles.fieldRow} style={{ marginTop: 6 }}>
              Kích thước vùng mục tiêu ({Math.round(targetConfig.radius * 100)}%)
              <input
                type="range"
                min={0.05}
                max={0.16}
                step={0.005}
                value={targetConfig.radius}
                onChange={(e) => updateTargetConfig({ radius: Number(e.target.value) })}
              />
            </label>
            {!targetConfig.followBodyHeight && (
              <label className={styles.fieldRow} style={{ marginTop: 6 }}>
                Chiều cao cố định ({Math.round(targetConfig.customY * 100)}%)
                <input
                  type="range"
                  min={0.12}
                  max={0.85}
                  step={0.01}
                  value={targetConfig.customY}
                  onChange={(e) => updateTargetConfig({ customY: Number(e.target.value) })}
                />
              </label>
            )}
          </section>

        </div>
      </div>
    </div>
  );
}
