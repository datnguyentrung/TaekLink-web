import { Award, Calendar, Clock, Coins, Users } from 'lucide-react';
import { CHAT_QUICK_ACTIONS } from '../constants/chat.constants';
import type { ChatQuickAction } from '../types/chat.types';
import styles from './chat.module.scss';

function ActionIcon({ iconKey }: { iconKey: ChatQuickAction['iconKey'] }) {
  switch (iconKey) {
    case 'class-advice':
      return <Users size={16} color="var(--brand-primary)" />;
    case 'tuition':
      return <Coins size={16} color="var(--brand-primary)" />;
    case 'trial':
      return <Calendar size={16} color="var(--brand-primary)" />;
    case 'schedule':
      return <Clock size={16} color="var(--brand-primary)" />;
    case 'belt-exam':
      return <Award size={16} color="var(--brand-primary)" />;
  }
}

export function ChatQuickActionChips({
  visible,
  onSelect,
}: {
  visible: boolean;
  onSelect: (action: ChatQuickAction) => void;
}) {
  if (!visible) return null;

  return (
    <div className={styles.quickActionsScroller}>
      {CHAT_QUICK_ACTIONS.map((action) => (
        <button
          key={action.id}
          type="button"
          onClick={() => onSelect(action)}
          className={styles.quickChip}
        >
          <ActionIcon iconKey={action.iconKey} />
          <span>{action.title}</span>
        </button>
      ))}
    </div>
  );
}
