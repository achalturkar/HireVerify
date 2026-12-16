import { afterEach, describe, expect, it, vi } from 'vitest';
import { listStandaloneUanSearches } from './bgv';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('listStandaloneUanSearches', () => {
  it('unwraps the nested API success envelope', async () => {
    const history = {
      items: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: { message: 'UAN provider search history.', data: history },
        }),
      }),
    );

    await expect(
      listStandaloneUanSearches({ page: 1, limit: 10 }, 'access-token'),
    ).resolves.toEqual(history);
  });
});
