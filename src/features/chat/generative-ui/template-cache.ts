import { z } from 'zod';

export const templateDisplaySchema = z.object({
  presentation: z.enum(['sheet', 'modal', 'inline']).default('sheet'),
  title: z.string().min(1),
  subtitle: z.string().nullable().optional(),
  submitLabel: z.string().default('Xác nhận'),
  cancelLabel: z.string().nullable().optional(),
});

export const compiledTemplateBundleSchema = z.object({
  templateId: z.string().min(1),
  version: z.string().min(1),
  templateHash: z.string().min(1),
  domain: z.string().min(1),
  submitAction: z.string().min(1),
  authRequiredForSubmit: z.boolean().default(true),
  display: templateDisplaySchema,
  surface: z.record(z.string(), z.unknown()),
});

export type CompiledTemplateBundle = z.infer<typeof compiledTemplateBundleSchema>;

export class TemplateCache {
  private readonly store = new Map<string, CompiledTemplateBundle>();

  private key(templateId: string, version?: string): string {
    return `${templateId}@${version ?? 'latest'}`;
  }

  hydrate(templates?: Record<string, unknown> | null): void {
    if (!templates || typeof templates !== 'object') return;
    for (const raw of Object.values(templates)) {
      const parsed = compiledTemplateBundleSchema.safeParse(raw);
      if (parsed.success) {
        this.set(parsed.data);
      }
    }
  }

  set(bundle: CompiledTemplateBundle): void {
    this.store.set(this.key(bundle.templateId, bundle.version), bundle);
    this.store.set(this.key(bundle.templateId), bundle);
  }

  get(templateId: string, version?: string): CompiledTemplateBundle | undefined {
    return this.store.get(this.key(templateId, version)) ?? this.store.get(this.key(templateId));
  }
}

export function applyPrefillToSurface(
  surface: Record<string, unknown>,
  prefill?: Record<string, unknown>,
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(surface)) as Record<string, unknown>;
  const cs = cloned.createSurface as Record<string, unknown> | undefined;
  if (!cs || typeof cs !== 'object') return cloned;
  cs.surfaceId = `local_${String(cs.surfaceId ?? 'tpl')}_${Date.now()}`;
  if (!prefill || typeof prefill !== 'object') return cloned;
  const dataModel = (cs.dataModel as Record<string, unknown> | undefined) ?? {};
  const form = (dataModel.form as Record<string, unknown> | undefined) ?? {};
  for (const [key, val] of Object.entries(prefill)) {
    if (typeof val === 'string' && val.trim() && key in form) {
      form[key] = val.trim();
    }
  }
  dataModel.form = form;
  cs.dataModel = dataModel;
  return cloned;
}
