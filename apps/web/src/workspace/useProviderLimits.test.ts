// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useProviderLimits } from './useProviderLimits';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function report(usedPercent: number, seconds: number) {
  return Response.json({
    providers: [
      {
        provider: 'codex',
        checking: false,
        problem: null,
        limits: {
          provider: 'codex',
          plan: 'plus',
          source: 'check',
          status: 'allowed',
          observedAt: new Date(seconds * 1000).toISOString(),
          windows: [
            {
              id: 'session',
              label: '5h',
              usedPercent,
              models: null,
              resetsAt: null,
              windowMinutes: 300,
            },
          ],
        },
      },
    ],
  });
}

it('lets a reader retry a failed limit refresh without losing the last report', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(report(25, 1)).mockRejectedValueOnce(new Error('Offline')),
  );
  const { result } = renderHook(() => useProviderLimits(null));
  await act(async () => {
    await result.current.refresh('codex');
  });
  await act(async () => {
    await result.current.refresh('codex');
  });
  expect(result.current.entryOf('codex')?.checking).toBe(false);
  expect(result.current.entryOf('codex')?.limits?.windows[0]?.usedPercent).toBe(25);
  expect(result.current.entryOf('codex')?.problem).toBeTruthy();
});

it('keeps the newest limit report when an earlier response arrives late', async () => {
  let finish!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(delayed).mockResolvedValueOnce(report(85, 2)));
  const { result } = renderHook(() => useProviderLimits(null));
  await act(async () => {
    const first = result.current.refresh('codex');
    await result.current.refresh('codex');
    finish(report(10, 1));
    await first;
  });
  expect(result.current.entryOf('codex')?.limits?.windows[0]?.usedPercent).toBe(85);
});
