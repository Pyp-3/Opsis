import {
  BoardModelSettingsSchema,
  ProviderCatalogueSchema,
  ProviderModelSchema,
  ProviderApiKeySchema,
  type ProviderModelRequest,
  type ProviderCatalogue,
  type ProviderModel,
  type BoardModelSettings,
} from '@opsis/schema';
import { HarnessError } from '../harness/errors';
import { modelListCheck } from '../harness/model-list';
import type { LimitCheck } from '../harness/limits';
import type { ProviderTransport } from './api-client';

type Row = Record<string, unknown>;
const row = (v: unknown): Row =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
function message(line: string) {
  try {
    return row(JSON.parse(line));
  } catch {
    return {};
  }
}

function efforts(raw: unknown) {
  const allowed = new Set<BoardModelSettings['effort']>();
  for (const value of list(raw)) {
    const level = BoardModelSettingsSchema.shape.effort.safeParse(
      row(value).reasoningEffort ?? value,
    );
    if (level.success) allowed.add(level.data);
  }
  return allowed.size ? [...allowed] : undefined;
}

function model(id: unknown, label: unknown, extra: Partial<ProviderModel> = {}) {
  const name = ProviderModelSchema.shape.label.safeParse(label);
  const parsed = ProviderModelSchema.safeParse({
    id,
    label: name.success ? name.data : id,
    ...extra,
  });
  return parsed.success ? [parsed.data] : [];
}

type CatalogueData = { models: ProviderModel[]; plan?: unknown; partial?: boolean };
/** Extract only display metadata. In particular account records may contain email and workspace IDs. */
export function cliCatalogue(
  provider: ProviderModelRequest['provider'],
  stdout: string,
): CatalogueData {
  const lines = stdout.split(/\r?\n/u);
  if (provider === 'codex') {
    const replies = lines.map(message);
    const models = row(replies.find((r) => r.id === 3)?.result);
    const account = row(row(replies.find((r) => r.id === 4)?.result).account);
    return {
      plan: account.planType,
      partial: !!models.nextCursor,
      models: list(models.data).flatMap((item) => {
        const m = row(item);
        return m.hidden === true
          ? []
          : model(m.model ?? m.id, m.displayName, {
              efforts: efforts(m.supportedReasoningEfforts),
            });
      }),
    };
  }
  if (provider === 'claude') {
    for (const line of lines) {
      const envelope = message(line);
      const result = row(envelope.response);
      if (
        envelope.type !== 'control_response' ||
        result.request_id !== 'opsis-models' ||
        result.subtype !== 'success'
      )
        continue;
      const info = row(result.response);
      return {
        plan: row(info.account).subscriptionType,
        models: list(info.models).flatMap((item) => {
          const m = row(item);
          return model(m.value, m.displayName, {
            efforts: m.supportsEffort === false ? [] : efforts(m.supportedEffortLevels),
          });
        }),
      };
    }
    return { models: [] };
  }
  // Accept only explicit model slugs. Do not forward CLI headings, warnings or descriptions.
  const pattern =
    provider === 'grok'
      ? /^\s*(grok-[a-zA-Z0-9._-]+)(?:\s|$)/
      : /^\s*((?:gemini|claude|gpt)-[a-zA-Z0-9._-]+)(?:\s|$)/;
  return {
    models: lines.flatMap((line) => {
      const id = pattern.exec(line)?.[1];
      return id ? model(id, id) : [];
    }),
  };
}

function tokenCount(n: unknown) {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= 1_000_000_000
    ? n
    : undefined;
}

async function apiCatalogue(
  provider: 'kimi' | 'grok' | 'antigravity',
  key: string | undefined,
  send: ProviderTransport,
): Promise<CatalogueData> {
  if (!key || !ProviderApiKeySchema.safeParse(key).success) throw new HarnessError('provider_key');
  const path = {
    kimi: '/v1/models',
    grok: '/v1/language-models',
    antigravity: '/v1beta/models?pageSize=250',
  }[provider];
  const result = row(await send({ provider, method: 'GET', path, key }));
  return {
    partial: !!result.nextPageToken,
    models: list(result.models ?? result.data).flatMap((item) => {
      const m = row(item);
      if (provider === 'antigravity') {
        if (
          typeof m.name !== 'string' ||
          !m.name.startsWith('models/gemini-') ||
          !list(m.supportedGenerationMethods).includes('generateContent')
        )
          return [];
        return model(m.name.slice(7), m.displayName, {
          contextTokens: tokenCount(m.inputTokenLimit),
          outputTokens: tokenCount(m.outputTokenLimit),
        });
      }
      return model(m.id, m.id, { contextTokens: tokenCount(m.context_length) });
    }),
  };
}

export function catalogueProblem(problem: ProviderCatalogue['problem']): ProviderCatalogue {
  return { models: [], plan: null, checkedAt: new Date().toISOString(), partial: false, problem };
}

/** Shared by Fastify and the desktop VM. No raw command, auth or error output leaves the host. */
export async function discoverModels(
  { provider, connection }: ProviderModelRequest,
  run: (check: LimitCheck) => Promise<string>,
  key: string | undefined,
  send: ProviderTransport,
): Promise<ProviderCatalogue> {
  try {
    let data: CatalogueData;
    if (connection === 'api') {
      if (provider === 'claude' || provider === 'codex') return catalogueProblem('unsupported');
      data = await apiCatalogue(provider, key, send);
    } else {
      const check = modelListCheck(provider);
      if (!check) return catalogueProblem('unsupported');
      data = cliCatalogue(provider, await run(check));
    }
    const unique = new Map(data.models.map((m) => [m.id, m]));
    const plan = ProviderCatalogueSchema.shape.plan.safeParse(data.plan);
    return {
      ...catalogueProblem(unique.size ? null : 'unavailable'),
      models: [...unique.values()].slice(0, 250),
      partial: !!data.partial || unique.size > 250,
      plan: plan.success ? plan.data : null,
    };
  } catch (error) {
    if (error instanceof HarnessError) {
      if (error.code === 'provider_auth' || error.code === 'provider_key')
        return catalogueProblem('login');
      if (error.code === 'harness_config' || error.code === 'harness_missing')
        return catalogueProblem('missing');
    }
    return catalogueProblem('unavailable');
  }
}
