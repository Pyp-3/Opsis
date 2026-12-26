// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_BOARD_MODELS, type ProviderAgent } from '@opsis/schema';
import { useModelCatalogue } from './useModelCatalogue';
import { suggestModel } from './model-choices';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function catalogue(id: string) {
  return Response.json({
    models: [{ id, label: id }],
    plan: id,
    problem: null,
    partial: false,
    checkedAt: new Date().toISOString(),
  });
}

it('discards late model and plan responses when switching providers', async () => {
  let finish!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi.fn().mockReturnValueOnce(delayed).mockResolvedValueOnce(catalogue('next'));
  vi.stubGlobal('fetch', fetch);
  const { result, rerender } = renderHook(
    (agent: ProviderAgent) => useModelCatalogue(agent, DEFAULT_BOARD_MODELS[agent], false),
    { initialProps: 'claude' as ProviderAgent },
  );
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  rerender('codex');
  await waitFor(() => expect(result.current.report?.plan).toBe('next'));
  await act(async () => {
    finish(catalogue('earlier'));
    await delayed;
  });
  expect(result.current.report?.models.map((m) => m.id)).toEqual(['next']);
  expect(result.current.report?.plan).toBe('next');
});

it('keeps a personal CLI path out of catalogue requests even on a server that ignores it', async () => {
  const fetch = vi.fn().mockResolvedValue(catalogue('shared'));
  vi.stubGlobal('fetch', fetch);
  const settings = { ...DEFAULT_BOARD_MODELS.claude, executablePath: '/personal/cli' };
  const { result, rerender } = renderHook(
    (server: boolean) => useModelCatalogue('claude', settings, server),
    { initialProps: false },
  );
  expect(result.current.custom).toBe(true);
  rerender(true);
  await waitFor(() => expect(result.current.report?.plan).toBe('shared'));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({
    provider: 'claude',
    connection: 'cli',
  });
  rerender(false);
  expect(result.current.report).toBeNull();
});

it('leaves the connection alone when applying an offline suggestion and narrows reported efforts', () => {
  const cli = { ...DEFAULT_BOARD_MODELS.kimi, connection: 'cli' as const };
  const suggestion = suggestModel('kimi', cli, 'overview', [], null);
  expect({ ...cli, ...suggestion }).toEqual(cli);
  expect(
    suggestModel(
      'codex',
      DEFAULT_BOARD_MODELS.codex,
      'branches',
      [{ id: 'next', label: 'Next', efforts: ['high', 'max'] }],
      null,
    ),
  ).toEqual({ model: 'next', effort: 'high' });
});
