import { Layers, List, Plus, RotateCcw, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
  ARM_LABELS,
  DIRECTION_CATALOG,
  KICK_LABELS,
  SIDES,
  STANCE_LABELS,
  type ArmLabel,
  type Direction,
  type KickLabel,
  type Side,
  type StanceLabel,
  type TemplateFilter,
} from '../types';
import styles from '../styles/poomsaeTemplates.module.scss';

interface TemplateFilterBarProps {
  filter: TemplateFilter;
  grouped: boolean;
  filteredCount: number;
  totalCount: number;
  onChangeFilter: (patch: Partial<TemplateFilter>) => void;
  onResetFilters: () => void;
  onToggleGrouped: () => void;
  onOpenAddStep: () => void;
}

export function TemplateFilterBar({
  filter,
  grouped,
  filteredCount,
  totalCount,
  onChangeFilter,
  onResetFilters,
  onToggleGrouped,
  onOpenAddStep,
}: TemplateFilterBarProps) {
  const hasActiveFilters = Boolean(
    filter.search || filter.stance || filter.arm || filter.kick || filter.side || filter.direction,
  );

  return (
    <section className={styles.filterCard} aria-label="Tìm kiếm và lọc động tác">
      <div className={styles.filterTopRow}>
        <div className={styles.searchBox}>
          <Search size={15} className={styles.searchIcon} aria-hidden="true" />
          <label htmlFor="template-search-input" className={styles.srOnly}>
            Tìm kiếm bài quyền hoặc kỹ thuật
          </label>
          <Input
            id="template-search-input"
            type="search"
            value={filter.search}
            onChange={(e) => onChangeFilter({ search: e.target.value })}
            placeholder="Tìm theo mã bài quyền, tấn, đòn tay, đá, hướng..."
          />
        </div>

        <div className={styles.filterActions}>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={grouped ? <List size={14} aria-hidden="true" /> : <Layers size={14} aria-hidden="true" />}
            onClick={onToggleGrouped}
          >
            {grouped ? 'Bảng phẳng' : 'Gom theo bài'}
          </Button>

          {hasActiveFilters ? (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<RotateCcw size={14} aria-hidden="true" />}
              onClick={onResetFilters}
            >
              Xóa bộ lọc
            </Button>
          ) : null}

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus size={15} aria-hidden="true" />}
            onClick={onOpenAddStep}
            data-testid="add-step-btn"
          >
            Thêm động tác
          </Button>
        </div>
      </div>

      <div className={styles.filterGrid}>
        <label className={styles.filterSelectField}>
          <span>Tấn (Stance)</span>
          <select
            className={styles.selectControl}
            value={filter.stance}
            onChange={(e) => onChangeFilter({ stance: e.target.value as StanceLabel | '' })}
          >
            <option value="">Tất cả</option>
            {STANCE_LABELS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.filterSelectField}>
          <span>Đòn tay (Arm)</span>
          <select
            className={styles.selectControl}
            value={filter.arm}
            onChange={(e) => onChangeFilter({ arm: e.target.value as ArmLabel | '' })}
          >
            <option value="">Tất cả</option>
            {ARM_LABELS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.filterSelectField}>
          <span>Đòn đá (Kick)</span>
          <select
            className={styles.selectControl}
            value={filter.kick}
            onChange={(e) => onChangeFilter({ kick: e.target.value as KickLabel | '' })}
          >
            <option value="">Tất cả</option>
            {KICK_LABELS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.filterSelectField}>
          <span>Bên (Side)</span>
          <select
            className={styles.selectControl}
            value={filter.side}
            onChange={(e) => onChangeFilter({ side: e.target.value as Side | '' })}
          >
            <option value="">Tất cả</option>
            {SIDES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.filterSelectField}>
          <span>Hướng (Direction)</span>
          <select
            className={styles.selectControl}
            value={filter.direction}
            onChange={(e) => onChangeFilter({ direction: e.target.value as Direction | '' })}
          >
            <option value="">Tất cả</option>
            {DIRECTION_CATALOG.map((item) => (
              <option key={item.value} value={item.value}>
                {item.value} ({item.angleDeg}°)
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className={styles.filterSummary}>
        Đang hiển thị <strong>{filteredCount}</strong> / {totalCount} nhịp động tác
      </p>
    </section>
  );
}
