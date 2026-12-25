import { useEffect, useRef, useState } from 'react';
import {
  BOARD_PROVIDERS,
  PROVIDER_LABELS,
  ModelSceneSchema,
  ReportedUsageSchema,
  type BoardAgent,
  type ConversationMessage,
  type ModelScene,
  type ReportedUsage,
} from '@opsis/schema';
import { apiFetch } from '../../app-url';
import { agentResponse, STREAM_ACCEPT } from '../agentActivity';
import type { ModelPreferences } from '../model-settings';
import type { useProviderUsage } from '../provider-usage';
import { recordReportedUsage } from '../reported-usage';

export type ModelAgents = {
  boardId: string;
  preferences: ModelPreferences;
  provider: ReturnType<typeof useProviderUsage>;
};
type Proposal = { base: ModelScene; scene: ModelScene; prompt: string; reply: string };

export function ModelAssistant({
  agents,
  scene,
  selected,
  preview,
  apply,
}: {
  agents: ModelAgents;
  scene: ModelScene;
  selected: string | null;
  preview: (next: ModelScene | null) => void;
  apply: (next: ModelScene) => void;
}) {
  const [agent, setAgent] = useState<BoardAgent>('demo');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [proposal, review] = useState<Proposal | null>(null);
  const [error, report] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const { preferences, provider, boardId } = agents;
  const blocked = agent !== 'demo' && provider.statusOf(agent).blocked;
  async function generate() {
    if (!prompt.trim() || request.current || blocked) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    report('');
    const usages: ReportedUsage[] = [];
    try {
      const response = await apiFetch('/v1/boards/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: STREAM_ACCEPT },
        signal: controller.signal,
        body: JSON.stringify({
          agent,
          prompt,
          conversation: messages.slice(-12),
          modelEdit: { scene, selected: selected ?? undefined },
          settings: agent === 'demo' ? undefined : preferences[agent],
        }),
      });
      const result = await agentResponse(response, (progress) => {
        if (progress.type === 'usage') {
          const usage = ReportedUsageSchema.safeParse(progress.usage);
          if (usage.success) usages.push(usage.data);
        }
      });
      if (controller.signal.aborted) return;
      if (!result.ok) throw new Error(String(result.body.message ?? 'Generation failed.'));
      const next = ModelSceneSchema.parse(result.body.scene);
      if (agent !== 'demo') provider.record(agent);
      review({
        base: scene,
        scene: next,
        prompt,
        reply: String(result.body.reply ?? 'Model ready.').slice(0, 500),
      });
      preview(next);
    } catch (reason) {
      if (!controller.signal.aborted)
        report(reason instanceof Error ? reason.message : 'Generation failed.');
    } finally {
      if (agent !== 'demo' && usages.length)
        recordReportedUsage(agent, preferences[agent], usages, 'diagram', boardId);
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }
  const stale = proposal && proposal.base !== scene;
  return (
    <div className="model-assistant">
      {error && <p role="alert">{error}</p>}
      {proposal ? (
        <div role="region" aria-label="Model preview">
          <p>
            {stale ? 'The model changed during review. Discard and ask again.' : proposal.reply}
          </p>
          <div className="model-row">
            <button
              className="primary"
              disabled={!!stale}
              onClick={() => {
                if (proposal.base !== scene) return;
                apply(proposal.scene);
                setMessages(
                  [
                    ...messages,
                    { role: 'user' as const, text: proposal.prompt },
                    { role: 'assistant' as const, text: proposal.reply },
                  ].slice(-12),
                );
                preview(null);
                review(null);
                setPrompt('');
              }}
            >
              Apply model
            </button>
            <button
              onClick={() => {
                review(null);
                preview(null);
              }}
            >
              Discard preview
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void generate();
          }}
        >
          <select
            aria-label="Model assistant"
            disabled={pending}
            value={agent}
            onChange={(e) => {
              setAgent(e.target.value as BoardAgent);
              setMessages([]);
              report('');
            }}
          >
            <option value="demo">Demo · local</option>
            {BOARD_PROVIDERS.map((id) => (
              <option key={id} value={id}>
                {PROVIDER_LABELS[id]} · {preferences[id].model} ·{' '}
                {preferences[id].access === 'full' ? 'Full access' : 'Restricted'}
              </option>
            ))}
          </select>
          <input
            aria-label="Ask for a 3D model"
            placeholder={messages.length ? 'Describe your next edit…' : 'Try “Build a table”'}
            maxLength={4000}
            value={prompt}
            disabled={pending}
            onChange={(e) => setPrompt(e.target.value)}
          />
          {pending ? (
            <button type="button" onClick={() => request.current?.abort()}>
              Stop
            </button>
          ) : (
            <button className="primary" disabled={!prompt.trim() || blocked}>
              Preview model
            </button>
          )}
        </form>
      )}
      {blocked && <p role="status">This agent has reached its usage limit.</p>}
    </div>
  );
}
