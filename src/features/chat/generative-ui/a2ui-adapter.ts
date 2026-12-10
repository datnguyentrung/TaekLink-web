import { z } from 'zod';
import { COMPONENT_TYPES, type ComponentType, type UiMessage, type UiNode } from './types';

export const TBOT_CATALOG_ID = 'https://taeklink.vn/a2ui/catalogs/tbot-generative-ui/v2/catalog.json';

const componentSchema = z.object({
  id: z.string().min(1).max(200),
  component: z.enum(COMPONENT_TYPES),
}).passthrough();

const createSurfaceMessageSchema = z.object({
  version: z.literal('1.0'),
  createSurface: z.object({
    surfaceId: z.string().min(1).max(200),
    catalogId: z.literal(TBOT_CATALOG_ID),
    components: z.array(componentSchema).min(1).max(120),
    dataModel: z.record(z.string(), z.unknown()).optional(),
  }),
});

const CHILD_KEYS = new Set(['children', 'child', 'fields', 'items']);

function actionMetadata(value: Record<string, unknown>) {
  const inspect = (candidate: unknown): { name: string; userMessage?: string; context?: Record<string, unknown> } | null => {
    if (!candidate || typeof candidate !== 'object') return null;
    const record = candidate as Record<string, unknown>;
    const event = record.event;
    if (event && typeof event === 'object' && typeof (event as Record<string, unknown>).name === 'string') {
      return {
        name: String((event as Record<string, unknown>).name),
        userMessage: typeof (event as Record<string, unknown>).userMessage === 'string'
          ? String((event as Record<string, unknown>).userMessage) : undefined,
        context: typeof (event as Record<string, unknown>).context === 'object'
          ? (event as Record<string, unknown>).context as Record<string, unknown> : undefined,
      };
    }
    for (const nested of Object.values(record)) {
      const found = inspect(nested);
      if (found) return found;
    }
    return null;
  };
  return inspect(value);
}

export function adaptA2uiMessages(messages: Record<string, unknown>[], messageId: string): UiMessage[] {
  return messages.flatMap((raw) => {
    const parsed = createSurfaceMessageSchema.safeParse(raw);
    if (!parsed.success) return [];
    const { surfaceId, components, dataModel = {} } = parsed.data.createSurface;
    const resolve = (value: unknown): unknown => {
      if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 1 && '@path' in value) {
        const pointer = String((value as Record<string, unknown>)['@path']);
        return pointer.split('/').slice(1).reduce<unknown>((current, token) =>
          current && typeof current === 'object' ? (current as Record<string, unknown>)[token.replace(/~1/g, '/').replace(/~0/g, '~')] : undefined, dataModel);
      }
      if (Array.isArray(value)) return value.map(resolve);
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, nested]) => [key, resolve(nested)]));
      return value;
    };
    const byId = new Map(components.map((component) => [component.id, component]));
    const visiting = new Set<string>();
    const build = (id: string, depth = 0): UiNode | null => {
      if (depth > 12 || visiting.has(id)) return null;
      const source = byId.get(id);
      if (!source) return null;
      visiting.add(id);
      const props: Record<string, unknown> = {};
      const childIds: string[] = [];
      Object.entries(source).forEach(([key, value]) => {
        if (key === 'id' || key === 'component' || key.startsWith('@')) return;
        if (CHILD_KEYS.has(key) && (typeof value === 'string' || Array.isArray(value))) {
          if (typeof value === 'string' && byId.has(value)) childIds.push(value);
          if (Array.isArray(value)) childIds.push(...value.filter((item): item is string => typeof item === 'string' && byId.has(item)));
          if (childIds.length) return;
        }
        props[key] = resolve(value);
      });
      const binding = source.value as Record<string, unknown> | undefined;
      if (binding && typeof binding['@path'] === 'string') {
        props.__a2uiFieldKey = binding['@path'].split('/').at(-1);
        props.defaultValue = resolve(source.value) ?? '';
      }
      const action = actionMetadata({ action: source.action });
      props.__a2uiSurfaceId = surfaceId;
      if (action) {
        props.__a2uiActionName = action.name;
        props.__a2uiUserMessage = action.userMessage;
        props.__a2uiActionContext = resolve(action.context ?? {});
      }
      const children = childIds.map((child) => build(child, depth + 1)).filter((child): child is UiNode => Boolean(child));
      visiting.delete(id);
      return { id, type: source.component as ComponentType, props, children: children.length ? children : undefined };
    };
    const root = build('root');
    return root ? [{ messageId: `${messageId}:${surfaceId}`, role: 'assistant' as const, schemaVersion: '1.0' as const, content: [root] }] : [];
  });
}
