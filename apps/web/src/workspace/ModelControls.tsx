import {
  type ProviderCatalogue,
  FULL_ACCESS_AGENTS,
  limitStanding,
  type BoardModelSettings,
  type ProviderAgent,
  type ProviderLimits,
} from '@opsis/schema';
import { RefreshCw, ShieldCheck, Zap } from 'lucide-react';
import { useInstance } from '../instance';

import { modelChoices, modelEfforts } from './model-choices';
import type { ModelCatalogue } from './useModelCatalogue';

const DISCOVERY_MESSAGES: Record<NonNullable<ProviderCatalogue['problem']>, string> = {
  off: 'Model checks are off on this host.',
  login: 'Check the provider login or API key.',
  missing: 'CLI missing or unsupported.',
  unsupported: 'No model list for this connection.',
  unavailable: 'Could not load provider models.',
};
const EFFORT_LABELS: Record<BoardModelSettings['effort'], string> = {
  low: 'Low · economical',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Maximum',
};

export function ModelControls({
  agent,
  value,
  disabled,
  onChange,
  limits = null,
  catalogue,
}: {
  agent: ProviderAgent;
  value: BoardModelSettings;
  disabled: boolean;
  onChange(value: BoardModelSettings): void;
  /** The provider's reported limits on this host; marks models whose window is used up. */
  limits?: ProviderLimits | null;
  catalogue?: ModelCatalogue;
}) {
  // Windows every model shares are shown beside the composer; here, only a model's own.
  const limitNote = (model: string) => {
    const standing = limitStanding(limits, model, new Date());
    if (standing.window?.models == null) return '';
    return standing.state === 'limited'
      ? ' · limit reached'
      : standing.state === 'warning' && standing.window?.usedPercent != null
        ? ` · ${Math.round(standing.window.usedPercent)}% used`
        : '';
  };
  const report = catalogue?.report;
  const models = report?.models ?? [];
  const choices = modelChoices(agent, models);
  const selected = models.find((m) => m.id === value.model);
  const isCustom = !choices.some((choice) => choice.id === value.model);
  const isAlias = agent === 'claude' && ['haiku', 'sonnet', 'opus', 'fable'].includes(value.model);
  const efforts = modelEfforts(agent, value, selected);
  const noEffort = efforts.length === 0;
  const plan = report?.plan ?? limits?.plan;
  const hasMeter = !catalogue?.custom && (agent === 'claude' || agent === 'codex');
  const groups = [...new Set(choices.map((choice) => choice.group))];
  return (
    <div className="model-controls">
      {catalogue && (
        <div className="model-catalogue">
          <span aria-live="polite">
            {catalogue.custom
              ? 'Custom executable. Using built-in choices.'
              : catalogue.loading
                ? 'Checking provider models…'
                : models.length
                  ? `${models.length} reported model${models.length === 1 ? '' : 's'}${report?.partial ? ' (partial list)' : ''}`
                  : DISCOVERY_MESSAGES[report?.problem ?? 'unavailable'] +
                    ' Using built-in choices.'}
            {hasMeter && !catalogue.loading && (
              <strong>{plan ? plan + ' plan' : 'Plan not reported'}</strong>
            )}
          </span>
          {!catalogue.custom && report?.problem !== 'unsupported' && report?.problem !== 'off' && (
            <button
              type="button"
              title="The host checks at most once per minute"
              disabled={disabled || catalogue.loading}
              onClick={catalogue.refresh}
            >
              <RefreshCw size={12} aria-hidden /> Refresh models
            </button>
          )}
        </div>
      )}
      <label>
        Model
        <select
          aria-label="Model"
          value={isCustom ? 'custom' : value.model}
          disabled={disabled}
          onChange={(event) => {
            const model = event.target.value === 'custom' ? '' : event.target.value;
            const allowed = modelEfforts(
              agent,
              { ...value, model },
              models.find((m) => m.id === model),
            );
            onChange({
              ...value,
              model,
              effort: allowed.includes(value.effort) ? value.effort : (allowed[0] ?? 'low'),
            });
          }}
        >
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {choices
                .filter((choice) => choice.group === group)
                .map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                    {limitNote(choice.id)}
                  </option>
                ))}
            </optgroup>
          ))}
          <option value="custom">Custom model ID…</option>
        </select>
      </label>
      {isCustom && (
        <label className="custom-model">
          Model ID
          <input
            aria-label="Custom model ID"
            value={value.model}
            placeholder={agent === 'claude' ? 'claude-sonnet-…' : 'gpt-…'}
            maxLength={80}
            disabled={disabled}
            onChange={(event) => onChange({ ...value, model: event.target.value })}
          />
        </label>
      )}
      <label>
        Effort
        <select
          aria-label="Reasoning effort"
          value={noEffort ? 'unsupported' : value.effort}
          disabled={disabled || noEffort}
          onChange={(event) =>
            onChange({ ...value, effort: event.target.value as BoardModelSettings['effort'] })
          }
        >
          {noEffort ? (
            <option value="unsupported">
              {agent === 'claude' && value.model.includes('haiku')
                ? 'Not supported by Haiku'
                : 'Built-in reasoning'}
            </option>
          ) : (
            <>
              {!efforts.includes(value.effort) && (
                <option disabled value={value.effort}>
                  {value.effort} (not listed)
                </option>
              )}
              {efforts.map((level) => (
                <option key={level} value={level}>
                  {EFFORT_LABELS[level]}
                </option>
              ))}
            </>
          )}
        </select>
      </label>
      {isCustom && !!value.model && models.length > 0 && (
        <p className="model-usage-note">
          This ID is missing from the provider’s list. Your selection is unchanged.
        </p>
      )}
      {(selected?.contextTokens || selected?.outputTokens) && (
        <span className="model-usage-note">
          {[
            selected.contextTokens && selected.contextTokens.toLocaleString() + ' context tokens',
            selected.outputTokens && selected.outputTokens.toLocaleString() + ' output tokens',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
      {((!value.model.includes('haiku') && !value.model.includes('luna')) ||
        ['high', 'xhigh', 'max'].includes(value.effort)) && (
        <p className="model-cost-warning">
          This model or effort may use substantially more tokens or cost more than the economical
          default. Check your provider’s current pricing and account allowance before generating.
        </p>
      )}
      <p className="model-identity">
        <span>Model ID</span> <code>{value.model || 'Enter a model ID'}</code>
        {isAlias && (
          <span className="model-alias-note">
            CLI alias · version depends on your CLI configuration. Choose a versioned model to pin
            it.
          </span>
        )}
      </p>
      <span className="model-usage-note">
        {noEffort
          ? 'This connection uses built-in reasoning. '
          : 'Higher effort can use more tokens. '}
        No automatic model upgrades.
      </span>
      <span className="model-usage-note">
        {hasMeter
          ? 'Model access depends on your agent account.'
          : 'Subscription and usage limits are not reported for this connection.'}
      </span>
      {FULL_ACCESS_AGENTS.includes(agent) && value.connection !== 'api' && (
        <AgentAccessControls value={value} disabled={disabled} onChange={onChange} />
      )}
    </div>
  );
}

/**
 * How much Claude's or Codex's CLI may do: restricted (no tools, skills or user settings) or
 * full access, and its fast mode. The instance decides whether full access is allowed.
 */
function AgentAccessControls({
  value,
  disabled,
  onChange,
}: {
  value: BoardModelSettings;
  disabled: boolean;
  onChange(value: BoardModelSettings): void;
}) {
  const instance = useInstance();
  const allowed = instance?.agentFullAccess === true;
  const full = value.access === 'full';
  const set = (patch: Partial<BoardModelSettings>) => {
    const next = { ...value, ...patch };
    if (next.access !== 'full') delete next.access;
    if (!next.fast) delete next.fast;
    onChange(next);
  };
  return (
    <fieldset className="agent-access">
      <legend>
        <ShieldCheck size={13} aria-hidden /> Agent access
      </legend>
      <div className="agent-access-choices" role="radiogroup" aria-label="Agent access">
        <label className={full ? '' : 'is-chosen'}>
          <input
            type="radio"
            name="agent-access"
            checked={!full}
            disabled={disabled}
            onChange={() => set({ access: 'restricted' })}
          />
          <span>
            <strong>Restricted</strong>
            <small>No tools, skills or personal settings; reads only your uploads.</small>
          </span>
        </label>
        <label className={full ? 'is-chosen is-full' : ''}>
          <input
            type="radio"
            name="agent-access"
            checked={full}
            disabled={disabled || (!allowed && !full)}
            onChange={() => set({ access: 'full' })}
          />
          <span>
            <strong>Full access</strong>
            <small>
              Its own tools, skills, plugins and MCP servers, with no permission prompts. It can run
              commands and change files as the user running Opsis.
            </small>
          </span>
        </label>
      </div>
      {!allowed && instance && (
        <p className={`agent-access-note ${full ? 'is-warning' : ''}`}>
          {full
            ? 'This server does not allow full access, so requests will be refused. Choose Restricted, or ask its operator to set OPSIS_AGENT_FULL_ACCESS=1.'
            : 'Turned off on this server by its operator.'}
        </p>
      )}
      {full && allowed && (
        <p className="agent-access-note is-warning">
          Full access trusts the agent with this computer. Board text, imports and uploads can carry
          instructions written by someone else, so use it on boards you trust. Requests may run for
          up to ten minutes.
        </p>
      )}
      <label className="agent-access-fast">
        <input
          type="checkbox"
          checked={!!value.fast}
          disabled={disabled}
          onChange={(event) => set({ fast: event.target.checked })}
        />
        <Zap size={13} aria-hidden /> Fast mode
        <small>Quicker replies where your account has it; usually billed at a higher rate.</small>
      </label>
    </fieldset>
  );
}
