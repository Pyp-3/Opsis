import { useCallback, useEffect, useState } from 'react';
import {
  ProviderCatalogueSchema,
  type BoardAgent,
  type BoardModelSettings,
  type ProviderCatalogue,
} from '@opsis/schema';
import { apiFetch } from '../app-url';
import { LIMITS_STALE_MS } from './useProviderLimits';

type Lookup = { key: string; report: ProviderCatalogue | null; loading: boolean };

/** Only the host's own connection can be queried. A personal path never enters a lookup. */
export function useModelCatalogue(
  provider: BoardAgent,
  settings: BoardModelSettings | undefined,
  serverExecutables: boolean,
) {
  const connection = settings?.connection ?? 'cli';
  const custom = !serverExecutables && connection === 'cli' && !!settings?.executablePath;
  const key = provider === 'demo' || custom ? '' : JSON.stringify({ provider, connection });
  const [lookup, setLookup] = useState<Lookup>();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setLookup((last) => ({ key, report: last?.key === key ? last.report : null, loading: true }));
      let report: ProviderCatalogue | null = null;
      try {
        const response = await apiFetch('/v1/providers/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: key,
          signal,
        });
        if (response.ok) report = ProviderCatalogueSchema.parse(await response.json());
      } catch {
        // A host without discovery can still use explicit IDs and saved profiles.
      }
      if (!signal.aborted) setLookup({ key, report, loading: false });
    }
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, LIMITS_STALE_MS);
    return () => {
      controller.abort();
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [key, revision, refresh]);
  const current = lookup?.key === key ? lookup : null;
  return {
    report: current?.report ?? null,
    loading: !!key && (current?.loading ?? true),
    custom,
    refresh,
  };
}
export type ModelCatalogue = ReturnType<typeof useModelCatalogue>;
