import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS } from '@/constants/storage.constants';
import { localStorageService } from '@/services/storage/local-storage.service';
import type { KnowledgeFormType } from '../types/knowledge.types';

export type CompletedFormsMap = Partial<Record<KnowledgeFormType, boolean>>;

let completedForms: CompletedFormsMap = localStorageService.get<CompletedFormsMap>(
  STORAGE_KEYS.KNOWLEDGE_PROGRESS,
  {},
);

const listeners = new Set<() => void>();

function emit() {
  localStorageService.set(STORAGE_KEYS.KNOWLEDGE_PROGRESS, completedForms);
  for (const listener of listeners) {
    listener();
  }
}

export function markKnowledgeFormCompleted(formType: KnowledgeFormType) {
  if (completedForms[formType]) return;
  completedForms = { ...completedForms, [formType]: true };
  emit();
}

export function toggleKnowledgeFormCompleted(formType: KnowledgeFormType) {
  completedForms = {
    ...completedForms,
    [formType]: !completedForms[formType],
  };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): CompletedFormsMap {
  return completedForms;
}

export function useCompletedKnowledgeForms(): CompletedFormsMap {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
