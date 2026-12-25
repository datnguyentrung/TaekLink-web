import { afterEach, expect, it, vi } from 'vitest';
import { getOrCreateSessionId } from '../core/storage/photo-repository';

const key = 'taeklink.photo-lab.session-id.v1';

afterEach(() => vi.unstubAllGlobals());

it('keeps the Photo Lab identifier after reopening the tab', () => {
  const local = new Map<string, string>();
  const localStorage = {
    getItem: (name: string) => local.get(name) ?? null,
    setItem: (name: string, value: string) => local.set(name, value),
  };
  const legacy = vi.fn(() => 'legacy-photo-library');
  vi.stubGlobal('window', { localStorage, sessionStorage: { getItem: legacy } });

  expect(getOrCreateSessionId()).toBe('legacy-photo-library');
  expect(local.get(key)).toBe('legacy-photo-library');

  vi.stubGlobal('window', { localStorage, sessionStorage: { getItem: () => null } });
  expect(getOrCreateSessionId()).toBe('legacy-photo-library');
  expect(legacy).toHaveBeenCalledOnce();
});
