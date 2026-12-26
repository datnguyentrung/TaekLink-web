import { useState } from 'react';
import { ChevronDown, GripVertical, Search, X } from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { FAULTS, FAULT_GROUPS } from '../core/rules';
import type { FaultSpec, Level } from '../core/rules';
import { useRuleLibrary } from '../hooks/useRuleLibrary';
import { activeSet, editActive } from '../storage/rule-sets';
import { RuleSetBar } from '../ui/RuleSetBar';
import styles from '../ui/styles/rules.module.scss';

const ZONES: { level: Level; title: string; empty: string }[] = [
  { level: 1, title: 'Trừ 0,1', empty: 'Chưa có lỗi nào trừ 0,1.' },
  { level: 3, title: 'Trừ 0,3', empty: 'Chưa có lỗi nào trừ 0,3.' },
  { level: 0, title: 'Không trừ', empty: 'Kéo một lỗi vào đây để tạm tắt nó.' },
];
const DRAG_TYPE = 'text/x-poomsae-fault';

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd');

export function PoomsaeLevelsPage() {
  const library = useRuleLibrary();
  const { levels } = activeSet(library.library).rules;
  const [over, setOver] = useState<Level | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [said, setSaid] = useState('');

  const needle = fold(query.trim());
  const matches = (f: FaultSpec) =>
    !needle || fold(`${f.stt} ${f.label} ${f.group}`).includes(needle);
  const visibleCount = FAULTS.filter(matches).length;

  const toggleGroup = (key: string) => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

  const move = (fault: FaultSpec, level: Level) => {
    if (levels[fault.id] === level) return;
    library.update((l) => editActive(l, (r) => ({ ...r, levels: { ...r.levels, [fault.id]: level } })));
    setSaid(`Đã chuyển "${fault.label}" (${fault.group}) sang ${ZONES.find((z) => z.level === level)?.title}.`);
  };

  return (
    <div className={styles.page}>
      <RuleSetBar page={ROUTES.SUPPORT_POOMSAE_LEVELS} rules={library} />
      <p className={styles.hint}>
        Kéo thẻ giữa các vùng hoặc dùng ô chọn trên thẻ. Mỗi bảng điểm trừ được chia thành 3 nhóm: Tấn, Tay, Đòn chân.
      </p>
      <p className={styles.srOnly} role="status">
        {said}
      </p>
      <div className={styles.searchRow}>
        <label className={styles.searchBox}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm lỗi theo tên, nhóm (tấn, tay, đòn chân) hoặc STT..."
            aria-label="Tìm kiếm lỗi trừ Poomsae"
          />
          {query && (
            <button
              type="button"
              className={styles.searchClear}
              onClick={() => setQuery('')}
              aria-label="Xoá từ khoá tìm kiếm"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </label>
        {needle && (
          <span className={styles.searchMeta}>
            Tìm thấy {visibleCount} / {FAULTS.length} lỗi
          </span>
        )}
      </div>
      <div className={styles.board}>
        {ZONES.map((zone) => {
          const allZoneFaults = FAULTS.filter((f) => levels[f.id] === zone.level);
          const faults = allZoneFaults.filter(matches);
          return (
            <section
              key={zone.level}
              className={styles.zone}
              data-level={zone.level}
              data-over={over === zone.level || undefined}
              aria-labelledby={`zone-${zone.level}`}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                e.preventDefault();
                setOver(zone.level);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const fault = FAULTS.find((f) => f.id === e.dataTransfer.getData(DRAG_TYPE));
                if (fault) move(fault, zone.level);
              }}
            >
              <h2 id={`zone-${zone.level}`}>
                {zone.title} <span>{needle ? `${faults.length}/${allZoneFaults.length}` : allZoneFaults.length}</span>
              </h2>
              {faults.length === 0 ? (
                <p className={styles.hint}>{needle ? 'Không có lỗi khớp từ khoá.' : zone.empty}</p>
              ) : (
                <div className={styles.zoneBody}>
                  {FAULT_GROUPS.map((group) => {
                    const groupFaults = faults.filter((f) => f.group === group);
                    if (groupFaults.length === 0) return null;
                    const key = `${zone.level}:${group}`;
                    const isCollapsed = !needle && Boolean(collapsed[key]);
                    const listId = `group-${zone.level}-${group}`;
                    return (
                      <div key={group} className={styles.groupSection} data-group={group} data-collapsed={isCollapsed || undefined}>
                        <button
                          type="button"
                          className={styles.groupTitle}
                          aria-expanded={!isCollapsed}
                          aria-controls={listId}
                          onClick={() => toggleGroup(key)}
                        >
                          <span className={styles.groupTitleMain}>
                            <ChevronDown size={15} aria-hidden="true" />
                            <span>{group}</span>
                          </span>
                          <span className={styles.groupCount}>{groupFaults.length}</span>
                        </button>
                        {!isCollapsed && (
                          <ul id={listId}>
                            {groupFaults.map((fault) => (
                              <li
                                key={fault.id}
                                className={styles.card}
                                draggable
                                onDragStart={(e) => {
                                  e.dataTransfer.setData(DRAG_TYPE, fault.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => setOver(null)}
                              >
                                <GripVertical size={16} aria-hidden="true" />
                                <span className={styles.stt}>{fault.stt}</span>
                                <span>{fault.label}</span>
                                <select
                                  value={zone.level}
                                  aria-label={`Mức trừ của "${fault.label}" (${fault.group})`}
                                  onChange={(e) => move(fault, Number(e.target.value) as Level)}
                                >
                                  {ZONES.map((z) => (
                                    <option key={z.level} value={z.level}>
                                      {z.title}
                                    </option>
                                  ))}
                                </select>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export default PoomsaeLevelsPage;
