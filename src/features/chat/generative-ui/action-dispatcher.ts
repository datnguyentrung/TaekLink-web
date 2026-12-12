import type { InteractionEvent } from './types';
import {
  applyPrefillToSurface,
  type CompiledTemplateBundle,
  type TemplateCache,
} from './template-cache';

export type DispatchedActionKind = 'UI_LOCAL' | 'BUSINESS_ACTION' | 'AGENT_EVENT';

export function classifyAction(event: InteractionEvent): DispatchedActionKind {
  const ctx = event.actionContext ?? {};
  if (ctx.actionKind === 'UI_LOCAL' || typeof ctx.templateId === 'string') {
    return 'UI_LOCAL';
  }
  if (event.eventType === 'submit' || ctx.actionKind === 'BUSINESS_ACTION') {
    return 'BUSINESS_ACTION';
  }
  return 'AGENT_EVENT';
}

export async function resolveAndOpenLocalTemplate(
  event: InteractionEvent,
  cache: TemplateCache,
  fetchTemplate: (templateId: string, version?: string) => Promise<CompiledTemplateBundle>,
): Promise<{ bundle: CompiledTemplateBundle; messages: Record<string, unknown>[] }> {
  const ctx = event.actionContext ?? {};
  const templateId =
    typeof ctx.templateId === 'string' ? ctx.templateId : event.actionName ?? '';
  const version =
    typeof ctx.templateVersion === 'string' ? ctx.templateVersion : undefined;

  if (!templateId) {
    throw new Error('Không xác định được biểu mẫu cần mở.');
  }

  let bundle = cache.get(templateId, version);
  if (!bundle) {
    bundle = await fetchTemplate(templateId, version);
    cache.set(bundle);
  }

  const prefill =
    ctx.prefill && typeof ctx.prefill === 'object' && !Array.isArray(ctx.prefill)
      ? (ctx.prefill as Record<string, unknown>)
      : undefined;

  return {
    bundle,
    messages: [applyPrefillToSurface(bundle.surface, prefill)],
  };
}
