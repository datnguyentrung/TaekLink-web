import { Check, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import {
  fetchBranchesCatalog,
  fetchCoursesCatalog,
  fetchTrainingPlansCatalog,
  type BranchCatalogItem,
  type CourseCatalogItem,
  type TrainingPlanCatalogItem,
} from '../api/catalog.api';
import styles from './knowledge.module.scss';

type CatalogLoadState<T> = {
  items: T[];
  loading: boolean;
  error: string | null;
  reload: () => void;
};

function formatCatalogError(err: unknown): string {
  if (err && typeof err === 'object') {
    const status = (err as { status?: number; response?: { status?: number } }).status ??
      (err as { response?: { status?: number } }).response?.status;
    if (status === 403) {
      return 'Tài khoản không có quyền đọc danh mục này (403).';
    }
    if (status === 404) {
      return 'Không tìm thấy API danh mục (404).';
    }
    if (status && status >= 500) {
      return `Máy chủ danh mục gặp sự cố (${status}).`;
    }
    const message = (err as { message?: string }).message;
    if (message) return message;
  }
  return 'Không thể tải danh sách dữ liệu. Vui lòng thử lại.';
}

function useCatalogLoader<T>(fetcher: () => Promise<T[]>): CatalogLoadState<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [reloadTick, setReloadTick] = useState(0);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetcher()
      .then((data) => {
        if (!cancelled) {
          setItems(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(formatCatalogError(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, reloadTick]);

  return { items, loading, error, reload };
}

function formatCurrencyVnd(value?: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${new Intl.NumberFormat('vi-VN').format(value)} đ`;
}

function getStatusTone(status?: string | null): 'success' | 'brand' | 'neutral' {
  const normalized = (status ?? '').toUpperCase();
  if (normalized === 'ACTIVE' || normalized === 'OPEN' || normalized === 'PUBLISHED') {
    return 'success';
  }
  if (normalized === 'INACTIVE' || normalized === 'CLOSED' || normalized === 'ARCHIVED') {
    return 'neutral';
  }
  return 'brand';
}

type CatalogPickerFieldProps<T, ID extends string | number> = {
  label: string;
  modalTitle: string;
  buttonLabel: string;
  emptyPlaceholder?: string;
  multiple: boolean;
  selectedIds: ID[];
  onChangeIds: (ids: ID[]) => void;
  catalog: CatalogLoadState<T>;
  getId: (item: T) => ID;
  getName: (item: T) => string;
  getSearchText: (item: T) => string;
  renderMeta: (item: T) => ReactNode;
  getStatus: (item: T) => string | null | undefined;
};

function CatalogPickerField<T, ID extends string | number>({
  label,
  modalTitle,
  buttonLabel,
  emptyPlaceholder = 'Chưa chọn mục nào',
  multiple,
  selectedIds,
  onChangeIds,
  catalog,
  getId,
  getName,
  getSearchText,
  renderMeta,
  getStatus,
}: CatalogPickerFieldProps<T, ID>) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');

  const itemById = useMemo(() => {
    const map = new Map<ID, T>();
    for (const item of catalog.items) {
      map.set(getId(item), item);
    }
    return map;
  }, [catalog.items, getId]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.items;
    return catalog.items.filter((item) => getSearchText(item).toLowerCase().includes(q));
  }, [catalog.items, getSearchText, search]);

  const toggleId = (id: ID) => {
    if (multiple) {
      if (selectedIds.includes(id)) {
        onChangeIds(selectedIds.filter((item) => item !== id));
      } else {
        onChangeIds([...selectedIds, id]);
      }
      return;
    }
    if (selectedIds.includes(id)) {
      onChangeIds([]);
    } else {
      onChangeIds([id]);
      setIsOpen(false);
    }
  };

  const removeId = (id: ID) => {
    onChangeIds(selectedIds.filter((item) => item !== id));
  };

  return (
    <div className={styles.fieldGroup}>
      <span className={styles.fieldLabel}>{label}</span>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {selectedIds.length === 0 ? (
          <span className={styles.fieldHint}>{emptyPlaceholder}</span>
        ) : (
          selectedIds.map((id) => {
            const item = itemById.get(id);
            const displayName = item
              ? getName(item)
              : catalog.loading
                ? 'Đang tải...'
                : `ID: ${String(id)}`;
            return (
              <span
                key={String(id)}
                className={styles.chipButton}
                data-active="true"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <span>{displayName}</span>
                <button
                  type="button"
                  onClick={() => removeId(id)}
                  aria-label={`Bỏ chọn ${displayName}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 2,
                    borderRadius: 999,
                  }}
                >
                  <X size={13} />
                </button>
              </span>
            );
          })
        )}

        <Button type="button" variant="secondary" size="sm" onClick={() => setIsOpen(true)}>
          {buttonLabel}
        </Button>
      </div>

      <Modal isOpen={isOpen} title={modalTitle} onClose={() => setIsOpen(false)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Input
              type="text"
              placeholder="Tìm theo tên..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ flex: 1 }}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={catalog.reload}
              disabled={catalog.loading}
              aria-label="Tải lại danh sách"
            >
              <RefreshCw size={14} />
            </Button>
          </div>

          {catalog.loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '16px 0' }}>
              <Spinner size={16} />
              <span className={styles.fieldHint}>Đang tải danh sách...</span>
            </div>
          ) : catalog.error ? (
            <div
              style={{
                padding: 12,
                borderRadius: 8,
                border: '1px solid var(--danger, #dc2626)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <span style={{ color: 'var(--danger, #dc2626)', fontSize: 13 }}>
                {catalog.error}
              </span>
              <div>
                <Button type="button" variant="secondary" size="sm" onClick={catalog.reload}>
                  Tải lại
                </Button>
              </div>
            </div>
          ) : filteredItems.length === 0 ? (
            <p className={styles.fieldHint} style={{ padding: '12px 0' }}>
              Không có dữ liệu phù hợp.
            </p>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxHeight: 360,
                overflowY: 'auto',
              }}
            >
              {filteredItems.map((item) => {
                const id = getId(item);
                const selected = selectedIds.includes(id);
                const status = getStatus(item);
                return (
                  <button
                    key={String(id)}
                    type="button"
                    onClick={() => toggleId(id)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12,
                      padding: 12,
                      borderRadius: 10,
                      border: selected
                        ? '1px solid var(--brand-primary, #d71113)'
                        : '1px solid var(--border-subtle, #e2e8f0)',
                      background: selected ? 'rgba(215, 17, 19, 0.04)' : 'transparent',
                      textAlign: 'left',
                      width: '100%',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14 }}>{getName(item)}</strong>
                        {status ? (
                          <Badge tone={getStatusTone(status)}>{status}</Badge>
                        ) : null}
                      </div>
                      <div className={styles.fieldHint} style={{ fontSize: 12 }}>
                        {renderMeta(item)}
                      </div>
                    </div>
                    <span
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: multiple ? 6 : 999,
                        border: selected
                          ? '1px solid var(--brand-primary, #d71113)'
                          : '1px solid var(--border-subtle, #cbd5e1)',
                        background: selected ? 'var(--brand-primary, #d71113)' : 'transparent',
                        color: '#fff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: 2,
                      }}
                    >
                      {selected ? <Check size={12} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
            {!multiple && selectedIds.length > 0 ? (
              <Button type="button" variant="secondary" size="sm" onClick={() => onChangeIds([])}>
                Bỏ chọn
              </Button>
            ) : null}
            <Button type="button" variant="primary" size="sm" onClick={() => setIsOpen(false)}>
              Xong
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

type BranchPickerProps =
  | {
      label?: string;
      multiple: true;
      value: number[];
      onChange: (branchIds: number[]) => void;
    }
  | {
      label?: string;
      multiple?: false;
      value?: number;
      onChange: (branchId?: number) => void;
    };

export function BranchPicker(props: BranchPickerProps) {
  const catalog = useCatalogLoader(fetchBranchesCatalog);
  const selectedIds = props.multiple
    ? props.value
    : props.value != null
      ? [props.value]
      : [];

  return (
    <CatalogPickerField<BranchCatalogItem, number>
      label={props.label ?? (props.multiple ? 'Cơ sở áp dụng' : 'Cơ sở (tùy chọn)')}
      modalTitle="Chọn cơ sở"
      buttonLabel={props.multiple ? 'Chọn cơ sở' : 'Chọn 1 cơ sở'}
      emptyPlaceholder={props.multiple ? 'Chưa chọn cơ sở nào' : 'Không gắn cơ sở cụ thể'}
      multiple={Boolean(props.multiple)}
      selectedIds={selectedIds}
      onChangeIds={(ids) => {
        if (props.multiple) {
          props.onChange(ids);
        } else {
          props.onChange(ids[0]);
        }
      }}
      catalog={catalog}
      getId={(item) => item.branchId}
      getName={(item) => item.name}
      getSearchText={(item) => `${item.name} ${item.address ?? ''} ${item.hotline ?? ''}`}
      getStatus={(item) => item.status}
      renderMeta={(item) =>
        [item.address, item.hotline ? `Hotline: ${item.hotline}` : null]
          .filter(Boolean)
          .join(' • ') || 'Chưa có địa chỉ / hotline'
      }
    />
  );
}

type CoursePickerProps = {
  label?: string;
  value?: string;
  onChange: (courseId?: string) => void;
};

export function CoursePicker({ label = 'Lớp học liên kết (tùy chọn)', value, onChange }: CoursePickerProps) {
  const catalog = useCatalogLoader(fetchCoursesCatalog);
  const selectedIds = value ? [value] : [];

  return (
    <CatalogPickerField<CourseCatalogItem, string>
      label={label}
      modalTitle="Chọn lớp học"
      buttonLabel="Chọn lớp học"
      emptyPlaceholder="Chưa chọn lớp học"
      multiple={false}
      selectedIds={selectedIds}
      onChangeIds={(ids) => onChange(ids[0])}
      catalog={catalog}
      getId={(item) => item.courseId}
      getName={(item) => item.name}
      getSearchText={(item) => `${item.name} ${item.level ?? ''}`}
      getStatus={(item) => item.status}
      renderMeta={(item) =>
        [
          item.level ? `Cấp độ: ${item.level}` : null,
          `Sĩ số: ${item.currentStudentCount}/${item.capacity}`,
        ]
          .filter(Boolean)
          .join(' • ')
      }
    />
  );
}

type TrainingPlanPickerProps = {
  label?: string;
  value: string[];
  onChange: (planIds: string[]) => void;
};

export function TrainingPlanPicker({
  label = 'Gói đào tạo áp dụng',
  value,
  onChange,
}: TrainingPlanPickerProps) {
  const catalog = useCatalogLoader(fetchTrainingPlansCatalog);

  return (
    <CatalogPickerField<TrainingPlanCatalogItem, string>
      label={label}
      modalTitle="Chọn gói đào tạo"
      buttonLabel="Chọn gói đào tạo"
      emptyPlaceholder="Chưa chọn gói đào tạo nào"
      multiple
      selectedIds={value}
      onChangeIds={onChange}
      catalog={catalog}
      getId={(item) => item.trainingPlanId}
      getName={(item) => item.name}
      getSearchText={(item) => `${item.name} ${item.level ?? ''}`}
      getStatus={(item) => item.status}
      renderMeta={(item) =>
        [
          item.level ? `Cấp độ: ${item.level}` : null,
          `Thời lượng: ${item.durationMonths} tháng (${item.includedSessionCount} buổi)`,
          `Học phí: ${formatCurrencyVnd(item.finalPrice ?? item.basePrice)}`,
        ]
          .filter(Boolean)
          .join(' • ')
      }
    />
  );
}
