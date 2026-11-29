import { useState } from 'react';
import { componentRegistry } from '../registry';
import { parseUiMessage } from '../schema';
import type { InteractionEvent, UiMessage, UiNode, UiValue } from '../types';
import styles from '../styles/generative-ui.module.scss';

const MAX_DEPTH = 6;
function restoreState(message: UiMessage) {
  const values: Record<string, UiValue> = {};
  const submitted: Record<string, UiValue> = {};
  const walk = (nodes: UiNode[]) => nodes.forEach((node) => {
    if ('defaultValue' in node.props) values[node.id] = node.props.defaultValue as UiValue;
    if ('submittedValue' in node.props) {
      const value = node.props.submittedValue as UiValue;
      values[node.id] = value;
      submitted[node.id] = value;
    }
    if (node.children) walk(node.children);
  });
  walk(message.content);
  try {
    const persisted = window.localStorage.getItem(`tbot:a2ui:submitted:${message.messageId}`);
    if (persisted) {
      const restoredSubmitted = JSON.parse(persisted) as Record<string, UiValue>;
      Object.assign(values, restoredSubmitted);
      Object.assign(submitted, restoredSubmitted);
    }
  } catch { /* corrupt browser state is ignored */ }
  return { values, submitted };
}
export type DynamicUiRendererProps = { message: UiMessage | unknown; onInteraction?: (event: InteractionEvent) => Promise<void> | void };
export function DynamicUiRenderer({ message, onInteraction }: DynamicUiRendererProps) {
  const valid = parseUiMessage(message);
  const [restored] = useState(() => valid ? restoreState(valid) : { values: {}, submitted: {} });
  const [values, setValues] = useState<Record<string, UiValue>>(restored.values);
  const [submitted, setSubmitted] = useState<Record<string, UiValue>>(restored.submitted);
  if (!valid) return <div className={styles.fallback} role="status">Không thể hiển thị nội dung tương tác này.</div>;
  const emit = async (event: InteractionEvent) => {
    setValues((old) => ({ ...old, [event.componentId]: event.value }));
    await onInteraction?.(event);
    if (event.actionName && (event.eventType === 'submit' || event.eventType === 'confirm' || event.eventType === 'select' || event.eventType === 'click' || event.eventType === 'feedback')) setSubmitted((old) => {
      const next = { ...old, [event.componentId]: event.value };
      try { window.localStorage.setItem(`tbot:a2ui:submitted:${valid.messageId}`, JSON.stringify(next)); } catch { /* storage is optional */ }
      return next;
    });
  };
  const renderNode = (node: UiNode, depth = 0): React.ReactNode => {
    if (depth > MAX_DEPTH) return <div className={styles.fallback}>Nội dung lồng nhau vượt giới hạn hiển thị.</div>;
    const Registered = componentRegistry[node.type];
    if (!Registered) return <div className={styles.fallback}>Component “{node.type}” chưa được hỗ trợ.</div>;
    return Registered(node, { messageId: valid.messageId, values, submitted, onInteraction: emit, renderNode });
  };
  return <div className={styles.message}>{valid.content.map((node) => <div key={node.id}>{renderNode(node)}</div>)}</div>;
}
