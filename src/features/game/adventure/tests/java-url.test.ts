import { describe, expect, it } from 'vitest';
import { javaAxiosInstance } from '@/lib/axios';

describe('Java version prefix', () => {
  it.each([
    ['http://localhost:8080/api/v1', '/api/v1/game/profile', '/game/profile'],
    ['http://localhost:8080', '/api/v1/game/profile', '/api/v1/game/profile'],
    ['http://localhost:8080/api/v1', '/game/adventure/profile', '/game/adventure/profile'],
  ])('resolves %s and %s once', async (baseURL, url, expected) => {
    const response = await javaAxiosInstance.get(url, { baseURL, adapter: async config => ({
      config, data: config.url, status: 200, statusText: 'OK', headers: {},
    }) });
    expect(response.data).toBe(expected);
  });
});
