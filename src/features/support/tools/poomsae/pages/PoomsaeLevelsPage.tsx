import { useState } from 'react';
import { GripVertical } from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { FAULTS } from '../core/rules';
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

export function PoomsaeLevelsPage() {
  const library = useRuleLibrary();
  const { levels } = activeSet(library.library).rules;
  const [over, setOver] = useState<Level | null>(null);
  const [said, setSaid] = useState('');

  const move = (fault: FaultSpec, level: Level) => {
    if (levels[fault.id] === level) return;
    library.update((l) => editActive(l, (r) => ({ ...r, levels: { ...r.levels, [fault.id]: level } })));
    setSaid(`Đã chuyển "${fault.label}" sang ${ZONES.find((z) => z.level === level)?.title}.`);
  };

  return (
    <div className={styles.page}>
      <RuleSetBar page={ROUTES.SUPPORT_POOMSAE_LEVELS} rules={library} />
      <p className={styles.hint}>
        Kéo thẻ giữa ba vùng, hoặc dùng ô chọn trên thẻ. Một tấn hay một đòn mắc nhiều lỗi thì các mức được cộng lại.
      </p>
      <p className={styles.srOnly} role="status">
        {said}
      </p>
      <div className={styles.board}>
        {ZONES.map((zone) => {
          const faults = FAULTS.filter((f) => levels[f.id] === zone.level);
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
                {zone.title} <span>{faults.length}</span>
              </h2>
              {faults.length === 0 && <p className={styles.hint}>{zone.empty}</p>}
              <ul>
                {faults.map((fault) => (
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
                    <span>
                      {fault.label}
                      <small>{fault.group}</small>
                    </span>
                    <select value={zone.level} aria-label={`Mức trừ của "${fault.label}"`} onChange={(e) => move(fault, Number(e.target.value) as Level)}>
                      {ZONES.map((z) => (
                        <option key={z.level} value={z.level}>
                          {z.title}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export default PoomsaeLevelsPage;
