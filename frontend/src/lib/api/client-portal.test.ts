import { afterEach, describe, expect, it, vi } from 'vitest';
import { listPortalCandidates } from './client-portal';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('listPortalCandidates', () => {
  it('uses the selected page size in the request', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { data: [], meta: { total: 0, totalPages: 1 } },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await listPortalCandidates(1, 'access-token', { status: 'INVITED' }, 50);

    expect(fetchMock.mock.calls[0][0]).toContain('limit=50');
    expect(fetchMock.mock.calls[0][0]).toContain('status=INVITED');
  });
});
