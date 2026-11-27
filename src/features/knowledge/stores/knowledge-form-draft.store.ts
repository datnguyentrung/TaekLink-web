import { STORAGE_KEYS } from '@/constants/storage.constants';
import { localStorageService } from '@/services/storage/local-storage.service';
import type { KnowledgeFormType } from '../types/knowledge.types';

export type KnowledgeFormRecoverySource =
  | 'loading'
  | 'remote_published'
  | 'local_draft'
  | 'local_submitted'
  | 'empty';

export interface KnowledgeFormDraftBucket {
  editingDraft?: Record<string, unknown>;
  editingUpdatedAt?: string;
  lastSubmitted?: Record<string, unknown>;
  lastSubmittedAt?: string;
  remotePublished?: Record<string, unknown>;
  remotePublishedAt?: string;
}

type KnowledgeFormDraftMap = Record<string, KnowledgeFormDraftBucket>;

function buildScopeKey(tenantId: string, formType: KnowledgeFormType): string {
  return `${tenantId || 'default'}::${formType}`;
}

function readAllBuckets(): KnowledgeFormDraftMap {
  return localStorageService.get<KnowledgeFormDraftMap>(
    STORAGE_KEYS.KNOWLEDGE_FORM_DRAFTS,
    {},
  );
}

function writeAllBuckets(buckets: KnowledgeFormDraftMap): void {
  localStorageService.set(STORAGE_KEYS.KNOWLEDGE_FORM_DRAFTS, buckets);
}

export function getFormDraftBucket(
  tenantId: string,
  formType: KnowledgeFormType,
): KnowledgeFormDraftBucket {
  const buckets = readAllBuckets();
  return buckets[buildScopeKey(tenantId, formType)] ?? {};
}

export function saveEditingDraft(
  tenantId: string,
  formType: KnowledgeFormType,
  payload: Record<string, unknown>,
): void {
  const buckets = readAllBuckets();
  const key = buildScopeKey(tenantId, formType);
  const current = buckets[key] ?? {};
  buckets[key] = {
    ...current,
    editingDraft: payload,
    editingUpdatedAt: new Date().toISOString(),
  };
  writeAllBuckets(buckets);
}

export function saveLastSubmitted(
  tenantId: string,
  formType: KnowledgeFormType,
  payload: Record<string, unknown>,
): void {
  const buckets = readAllBuckets();
  const key = buildScopeKey(tenantId, formType);
  const current = buckets[key] ?? {};
  buckets[key] = {
    ...current,
    lastSubmitted: payload,
    lastSubmittedAt: new Date().toISOString(),
    editingDraft: undefined,
    editingUpdatedAt: undefined,
  };
  writeAllBuckets(buckets);
}

export function saveRemotePublishedSnapshot(
  tenantId: string,
  formType: KnowledgeFormType,
  payload: Record<string, unknown>,
  publishedAt?: string | null,
): void {
  const buckets = readAllBuckets();
  const key = buildScopeKey(tenantId, formType);
  const current = buckets[key] ?? {};
  buckets[key] = {
    ...current,
    remotePublished: payload,
    remotePublishedAt: publishedAt ?? new Date().toISOString(),
  };
  writeAllBuckets(buckets);
}

export function clearLocalFormData(
  tenantId: string,
  formType: KnowledgeFormType,
): void {
  const buckets = readAllBuckets();
  const key = buildScopeKey(tenantId, formType);
  const current = buckets[key];
  if (!current) return;

  if (current.remotePublished) {
    buckets[key] = {
      remotePublished: current.remotePublished,
      remotePublishedAt: current.remotePublishedAt,
    };
  } else {
    delete buckets[key];
  }
  writeAllBuckets(buckets);
}

export function resolveLocalFallback(
  tenantId: string,
  formType: KnowledgeFormType,
): {
  values?: Record<string, unknown>;
  source: Exclude<KnowledgeFormRecoverySource, 'loading' | 'remote_published'>;
} {
  const bucket = getFormDraftBucket(tenantId, formType);
  if (bucket.editingDraft) {
    return { values: bucket.editingDraft, source: 'local_draft' };
  }
  if (bucket.lastSubmitted) {
    return { values: bucket.lastSubmitted, source: 'local_submitted' };
  }
  return { values: undefined, source: 'empty' };
}
