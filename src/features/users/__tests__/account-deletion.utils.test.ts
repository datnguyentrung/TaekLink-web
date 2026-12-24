import { describe, expect, it } from 'vitest';
import {
  canAccessPlatformDeletionScope,
  canResolveDeletionExceptions,
  canViewDeletionRequests,
  isDeletionRequestOverdue,
  normalizePageResponse,
} from '../utils/account-deletion.utils';

describe('account-deletion.utils', () => {
  describe('isDeletionRequestOverdue', () => {
    const now = Date.parse('2026-12-24T12:00:00Z');

    it('never marks COMPLETED requests as overdue even when overdue flag is true or deadline passed', () => {
      expect(
        isDeletionRequestOverdue(
          {
            status: 'COMPLETED',
            deadlineAt: '2026-12-20T00:00:00Z',
            overdue: true,
          },
          now,
        ),
      ).toBe(false);
    });

    it('marks incomplete requests past deadline as overdue', () => {
      expect(
        isDeletionRequestOverdue(
          {
            status: 'IN_PROGRESS',
            deadlineAt: '2026-12-20T00:00:00Z',
            overdue: true,
          },
          now,
        ),
      ).toBe(true);
    });

    it('does not mark incomplete requests before deadline as overdue', () => {
      expect(
        isDeletionRequestOverdue(
          {
            status: 'PENDING',
            deadlineAt: '2026-12-30T00:00:00Z',
            overdue: false,
          },
          now,
        ),
      ).toBe(false);
    });

    it('marks EXCEPTION_REQUIRED past deadline as overdue', () => {
      expect(
        isDeletionRequestOverdue(
          {
            status: 'EXCEPTION_REQUIRED',
            deadlineAt: '2026-12-22T00:00:00Z',
            overdue: true,
          },
          now,
        ),
      ).toBe(true);
    });
  });

  describe('permission checks', () => {
    it('gates view on USER_READ and resolve on USER_DELETE', () => {
      expect(canViewDeletionRequests(['USER_READ'])).toBe(true);
      expect(canViewDeletionRequests(['OTHER_PERM'])).toBe(false);
      expect(canResolveDeletionExceptions(['USER_READ', 'USER_DELETE'])).toBe(true);
      expect(canResolveDeletionExceptions(['USER_READ'])).toBe(false);
    });

    it('detects platform deletion scope permission without role-name checks', () => {
      expect(canAccessPlatformDeletionScope(['USER_READ'])).toBe(false);
      expect(canAccessPlatformDeletionScope(['USER_READ', 'PLATFORM_DELETION_MANAGE'])).toBe(true);
      expect(canAccessPlatformDeletionScope(['TENANT_MANAGE'])).toBe(true);
    });
  });

  describe('normalizePageResponse', () => {
    it('supports Spring PageResponse with content/number fields', () => {
      const result = normalizePageResponse({
        content: [{ id: '1' }],
        number: 1,
        size: 10,
        totalElements: 25,
        totalPages: 3,
      });
      expect(result).toEqual({
        items: [{ id: '1' }],
        page: 1,
        size: 10,
        totalElements: 25,
        totalPages: 3,
      });
    });

    it('unwraps nested data envelope', () => {
      const result = normalizePageResponse({
        data: {
          items: [{ id: 'a' }],
          page: 0,
          size: 20,
          totalElements: 1,
          totalPages: 1,
        },
      });
      expect(result.items).toEqual([{ id: 'a' }]);
      expect(result.totalElements).toBe(1);
    });
  });
});
