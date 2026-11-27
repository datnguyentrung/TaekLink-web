import { format, formatDistanceToNow, isToday, isYesterday } from 'date-fns';
import { vi } from 'date-fns/locale';

export function formatChatTime(dateInput: Date | number | string = new Date()): string {
  const date = typeof dateInput === 'object' ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '00:00';
  return format(date, 'HH:mm');
}

export function formatRelativeTime(dateInput: Date | number | string): string {
  const date = typeof dateInput === 'object' ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return formatDistanceToNow(date, { addSuffix: true, locale: vi });
}

export function getHistoryGroupLabel(timestampMs: number): string {
  const date = new Date(timestampMs);
  if (isToday(date)) return 'Hôm nay';
  if (isYesterday(date)) return 'Hôm qua';
  return 'Trước đó';
}
