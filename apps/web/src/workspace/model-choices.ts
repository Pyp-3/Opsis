import {
  BOARD_MODEL_CHOICES,
  DEFAULT_BOARD_MODELS,
  limitStanding,
  modelSettingsProblem,
  type BoardModelSettings,
  type ProviderAgent,
  type ProviderLimits,
  type ProviderModel,
} from '@opsis/schema';

type Effort = BoardModelSettings['effort'];
const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/** Intersect the reported choices with what this connection can actually send. */
export function modelEfforts(
  agent: ProviderAgent,
  value: BoardModelSettings,
  reported?: ProviderModel,
) {
  if (
    (agent === 'claude' && value.model.includes('haiku')) ||
    agent === 'grok' ||
    agent === 'antigravity' ||
    (agent === 'kimi' && value.connection !== 'api')
  )
    return [];
  return EFFORTS.filter(
    (effort) =>
      (!reported?.efforts || reported.efforts.includes(effort)) &&
      !modelSettingsProblem(agent, { model: value.model, connection: value.connection, effort }),
  );
}

/** Suggestions are opt-in. Applying one must preserve the user's connection and budgets. */
export function suggestModel(
  agent: ProviderAgent,
  value: BoardModelSettings,
  task: string,
  models: readonly ProviderModel[],
  limits: ProviderLimits | null,
) {
  const detailed = task === 'branches' && (agent === 'claude' || agent === 'codex');
  const preferred = detailed && agent === 'claude' ? 'sonnet' : DEFAULT_BOARD_MODELS[agent].model;
  const effort = detailed ? 'medium' : 'low';
  const now = new Date();
  const available = (id: string) => limitStanding(limits, id, now).state !== 'limited';
  if (!models.length) return available(preferred) ? ({ model: preferred, effort } as const) : null;
  const candidates = models.filter((model) => available(model.id));
  const best = (list: readonly ProviderModel[]) =>
    list.find((m) => m.id === preferred) ?? list.find((m) => m.id === value.model) ?? list[0];
  const levels = (m: ProviderModel) => modelEfforts(agent, { ...value, model: m.id }, m);
  const choice = best(candidates.filter((m) => levels(m).includes(effort))) ?? best(candidates);
  if (!choice) return null;
  const allowed = levels(choice);
  return {
    model: choice.id,
    effort: allowed.includes(effort) ? effort : (allowed[0] ?? 'low'),
  } as const;
}

export function modelChoices(agent: ProviderAgent, models: readonly ProviderModel[]) {
  return models.length
    ? models.map(({ id, label }) => ({ id, label, group: 'Reported models' }))
    : BOARD_MODEL_CHOICES[agent];
}
