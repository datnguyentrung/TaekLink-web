import { useRef, useState } from 'react';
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
  return { values, submitted };
}
export type DynamicUiRendererProps = { message: UiMessage | unknown; onInteraction?: (event: InteractionEvent) => Promise<void | { completed: boolean }> | void };
export function DynamicUiRenderer({ message, onInteraction }: DynamicUiRendererProps) {
  const valid = parseUiMessage(message);
  const [restored] = useState(() => valid ? restoreState(valid) : { values: {}, submitted: {} });
  const [values, setValues] = useState<Record<string, UiValue>>(restored.values);
  const [submitted, setSubmitted] = useState<Record<string, UiValue>>(restored.submitted);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const inFlight = useRef(false);
  const attempts = useRef(new Map<string, string>());
  if (!valid) return <div className={styles.fallback} role="status">Không thể hiển thị nội dung tương tác này.</div>;
  const emit = async (event: InteractionEvent) => {
    setValues((old) => ({ ...old, [event.componentId]: event.value }));
    if (!event.actionName || event.eventType === 'change') return;
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    setFieldErrors({});
    try {
      const key = JSON.stringify([event.componentId, event.actionName, event.value]);
      const eventId = attempts.current.get(key) ?? crypto.randomUUID();
      attempts.current.set(key, eventId);
      const result = await onInteraction?.({ ...event, eventId });
      if (result?.completed) setSubmitted((old) => ({ ...old, [event.componentId]: true }));
    } catch (cause) {
      const details = (cause as { fieldErrors?: Record<string, string> })?.fieldErrors;
      if (details) setFieldErrors(details);
      setError(cause instanceof Error ? cause.message : 'Không gửi được. Dữ liệu vẫn được giữ để thử lại.');
      throw cause;
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };
  const renderNode = (node: UiNode, depth = 0): React.ReactNode => {
    if (depth > MAX_DEPTH) return <div className={styles.fallback}>Nội dung lồng nhau vượt giới hạn hiển thị.</div>;
    const Registered = componentRegistry[node.type];
    if (!Registered) return <div className={styles.fallback}>Component “{node.type}” chưa được hỗ trợ.</div>;
    return <Registered key={node.id} node={node} context={{ messageId: valid.messageId, values, submitted, fieldErrors, onInteraction: emit, renderNode }} />;
  };
  return <div className={styles.message} aria-busy={pending}>
    <fieldset disabled={pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      {valid.content.map((node) => <div key={node.id}>{renderNode(node)}</div>)}
    </fieldset>
    {pending && <span role="status">Đang xử lý…</span>}
    {error && <p role="alert" className={styles.fallback}>{error}</p>}
  </div>;
}
