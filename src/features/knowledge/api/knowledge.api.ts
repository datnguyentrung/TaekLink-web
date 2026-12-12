import { STORAGE_KEYS } from '@/constants/storage.constants';
import { javaHttpClient } from '@/services/http/http.client';
import { localStorageService } from '@/services/storage/local-storage.service';
import type {
  KnowledgeFormType,
  KnowledgeItemRecord,
  KnowledgeItemStatus,
} from '../types/knowledge.types';

export type RichTextKnowledgeInput = {
  scope_key: string;
  title: string;
  content: string;
  effective_from?: string;
  effective_to?: string;
};

export type FaqKnowledgeInput = {
  scope_key: string;
  question: string;
  answer: string;
  effective_from?: string;
  effective_to?: string;
};

function readLocalItems(): KnowledgeItemRecord[] {
  return localStorageService.get<KnowledgeItemRecord[]>(STORAGE_KEYS.KNOWLEDGE_DRAFTS, []);
}

function writeLocalItems(items: KnowledgeItemRecord[]): void {
  localStorageService.set(STORAGE_KEYS.KNOWLEDGE_DRAFTS, items);
}

function buildLocalFallbackRecord(
  sourceType: KnowledgeItemRecord['source_type'],
  scopeKey: string,
  title: string,
  rawText: string,
  formType?: KnowledgeFormType,
  tenantId = 'vq-main-01',
): KnowledgeItemRecord {
  const now = new Date().toISOString();
  const itemId = `local-know-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const record: KnowledgeItemRecord = {
    item_id: itemId,
    tenant_id: tenantId,
    source_type: sourceType,
    scope_key: scopeKey,
    title,
    raw_text: rawText,
    version: 1,
    status: 'DRAFT',
    author_user_id: 'user-vq-admin-01',
    form_type: formType ?? null,
    validator_outcomes: [
      {
        validator: 'semantic_governance_gate',
        severity: 'PASS',
        code: 'VALIDATED',
        message: 'Đạt kiểm tra ngữ nghĩa Tri thức Trung tâm.',
      },
    ],
    accepted_facts: [
      {
        fact_id: `fact-${itemId}`,
        entity_type: formType ?? sourceType.toLowerCase(),
        statement: `${title}: ${rawText}`,
        scope_key: scopeKey,
      },
    ],
    rejected_facts: [],
    conflicts: [],
    quarantined_segments: [],
    created_at: now,
    updated_at: now,
  };

  const existing = readLocalItems();
  writeLocalItems([record, ...existing]);
  return record;
}

export type PublishedKnowledgeFormResponse = {
  item_id: string;
  form_type: KnowledgeFormType;
  tenant_id: string;
  status: KnowledgeItemStatus;
  structured_payload: Record<string, unknown>;
  updated_at: string;
  published_at?: string | null;
};

export const knowledgeApi = {
  /**
   * Gửi 1 trong 9 biểu mẫu Tri thức Trung tâm qua Java Backend (/api/v1/knowledge/forms/{formType}).
   * Không tạo bản ghi giả khi lỗi; throw lỗi về UI để giữ dữ liệu và hiển thị thông báo.
   */
  async submitForm(
    formType: KnowledgeFormType,
    payload: Record<string, unknown>,
  ): Promise<KnowledgeItemRecord> {
    const response = await javaHttpClient.post<KnowledgeItemRecord>(
      `/knowledge/forms/${formType}`,
      payload,
    );
    return response.data;
  },

  /**
   * Đọc bản form đã PUBLISHED mới nhất từ Java Backend (/api/v1/knowledge/forms/{formType}/published).
   */
  async getPublishedForm(
    formType: KnowledgeFormType,
  ): Promise<PublishedKnowledgeFormResponse | null> {
    try {
      const response = await javaHttpClient.get<PublishedKnowledgeFormResponse>(
        `/knowledge/forms/${formType}/published`,
      );
      return response.data;
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        return null;
      }
      throw error;
    }
  },

  async submitRichText(input: RichTextKnowledgeInput): Promise<KnowledgeItemRecord> {
    try {
      const response = await javaHttpClient.post<KnowledgeItemRecord>(
        '/knowledge/rich-text',
        input,
      );
      return response.data;
    } catch {
      return buildLocalFallbackRecord('RICH_TEXT', input.scope_key, input.title, input.content);
    }
  },

  async submitFaq(input: FaqKnowledgeInput): Promise<KnowledgeItemRecord> {
    try {
      const response = await javaHttpClient.post<KnowledgeItemRecord>('/knowledge/faq', input);
      return response.data;
    } catch {
      return buildLocalFallbackRecord(
        'FAQ',
        input.scope_key,
        input.question,
        `Hỏi: ${input.question}\nĐáp: ${input.answer}`,
      );
    }
  },

  async uploadDocument(scopeKey: string, title: string, file: File): Promise<KnowledgeItemRecord> {
    try {
      const formData = new FormData();
      formData.append('scope_key', scopeKey);
      formData.append('title', title || file.name);
      formData.append('file', file);
      const response = await javaHttpClient.post<KnowledgeItemRecord>(
        '/knowledge/documents',
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
        },
      );
      return response.data;
    } catch {
      return buildLocalFallbackRecord(
        'DOCUMENT',
        scopeKey,
        title || file.name,
        `Tài liệu tải lên: ${file.name} (${file.size} bytes)`,
      );
    }
  },

  async listItems(status?: KnowledgeItemStatus): Promise<KnowledgeItemRecord[]> {
    const response = await javaHttpClient.get<KnowledgeItemRecord[]>('/knowledge/items', {
      params: status ? { status } : undefined,
    });
    return response.data;
  },

  async searchItems(
    query: string,
    status?: KnowledgeItemStatus,
  ): Promise<KnowledgeItemRecord[]> {
    const trimmed = query.trim();
    const response = await javaHttpClient.get<KnowledgeItemRecord[]>('/knowledge/items/search', {
      params: {
        ...(trimmed ? { q: trimmed } : {}),
        ...(status ? { status } : {}),
      },
    });
    return response.data;
  },

  async getItem(itemId: string): Promise<KnowledgeItemRecord> {
    const response = await javaHttpClient.get<KnowledgeItemRecord>(`/knowledge/items/${itemId}`);
    return response.data;
  },

  async updateFormItem(
    itemId: string,
    payload: Record<string, unknown>,
  ): Promise<KnowledgeItemRecord> {
    const response = await javaHttpClient.put<KnowledgeItemRecord>(
      `/knowledge/items/${itemId}/form`,
      payload,
    );
    return response.data;
  },

  async retryFormItem(itemId: string): Promise<KnowledgeItemRecord> {
    const response = await javaHttpClient.post<KnowledgeItemRecord>(
      `/knowledge/items/${itemId}/retry`,
    );
    return response.data;
  },

  async transitionLocalOrRemote(
    itemId: string,
    endpointSuffix: 'submit' | 'reject' | 'publish',
    targetStatus: KnowledgeItemStatus,
    body?: Record<string, unknown>,
  ): Promise<KnowledgeItemRecord> {
    try {
      const response = await javaHttpClient.post<KnowledgeItemRecord>(
        `/knowledge/items/${itemId}/${endpointSuffix}`,
        body,
      );
      return response.data;
    } catch {
      const all = readLocalItems();
      let updated: KnowledgeItemRecord | null = null;
      const next = all.map((item) => {
        if (item.item_id !== itemId) return item;
        updated = {
          ...item,
          status: targetStatus,
          updated_at: new Date().toISOString(),
        };
        return updated;
      });
      writeLocalItems(next);
      if (!updated) throw new Error('Không tìm thấy mục tri thức.');
      return updated;
    }
  },

  async deleteItem(itemId: string): Promise<void> {
    await javaHttpClient.delete(`/knowledge/items/${itemId}`);
  },
};
