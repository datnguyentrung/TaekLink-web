import { z } from 'zod';
import { COMPONENT_TYPES, type UiMessage, type UiNode } from './types';

const propsSchema = z.record(z.string(), z.unknown()).default({});
export const uiNodeSchema: z.ZodType<UiNode> = z.object({
  id: z.string().min(1).max(120),
  type: z.enum(COMPONENT_TYPES),
  props: propsSchema,
  children: z.array(z.lazy(() => uiNodeSchema)).max(30).optional(),
});
export const uiMessageSchema: z.ZodType<UiMessage> = z.object({
  messageId: z.string().min(1).max(160),
  role: z.enum(['assistant', 'user', 'system']),
  schemaVersion: z.literal('1.0'),
  content: z.array(uiNodeSchema).min(1).max(40),
});

export function parseUiMessage(value: unknown): UiMessage | null {
  const parsed = uiMessageSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Backwards-compatible parser: ordinary text remains one markdown block. */
export function parseChatContent(value: string, messageId: string): UiMessage {
  try {
    const parsed = parseUiMessage(JSON.parse(value) as unknown);
    if (parsed) return parsed;
  } catch { /* legacy markdown */ }
  return { messageId, role: 'assistant', schemaVersion: '1.0', content: [{ id: `${messageId}-markdown`, type: 'markdown', props: { content: value } }] };
}
