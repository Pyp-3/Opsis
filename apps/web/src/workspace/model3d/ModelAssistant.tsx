import { Paperclip } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BOARD_PROVIDERS,
  PROVIDER_LABELS,
  MAX_MESH_FACES,
  MAX_MODEL_PARTS,
  ModelProposalSchema,
  setModelPart,
  type ModelPart,
  ReportedUsageSchema,
  type BoardAgent,
  type ConversationMessage,
  type ModelScene,
  type ReportedUsage,
} from '@opsis/schema';
import { ModelReview, type Review } from './ModelReview';
import { readMeshFile } from './model-files';
import type { Solid } from './geometry';
import { apiFetch } from '../../app-url';
import { agentResponse, STREAM_ACCEPT } from '../agentActivity';
import type { ModelPreferences } from '../model-settings';
import type { useProviderUsage } from '../provider-usage';
import { recordReportedUsage } from '../reported-usage';

const stages = {
  starting: 'Preparing 3D preview',
  thinking: 'Planning model changes',
  writing: 'Writing model changes',
  drafting: 'Drafting model changes',
};
function PreviewStatus({ stage }: { stage: keyof typeof stages }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((performance.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <p>
      <span role="status">{stages[stage]}</span> · <span role="timer">{seconds} s</span>
    </p>
  );
}

export type ModelAgents = {
  boardId: string;
  preferences: ModelPreferences;
  provider: ReturnType<typeof useProviderUsage>;
};

export function ModelAssistant({
  agents,
  scene,
  selected,
  proposal,
  review,
  solids,
  apply,
}: {
  agents: ModelAgents;
  scene: ModelScene;
  selected: string | null;
  proposal: Review | null;
  review: (next: Review | null) => void;
  solids: Solid[];
  apply: (next: ModelScene, attached?: string) => void;
}) {
  const [agent, setAgent] = useState<BoardAgent>('demo');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [stage, setStage] = useState<keyof typeof stages | null>(null);
  const pending = stage !== null;
  const [attachment, attach] = useState<ModelPart | null>(null);
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const remaining =
    MAX_MESH_FACES - scene.parts.reduce((n, p) => n + (p.mesh?.faces.length ?? 0), 0);
  const [error, report] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const { preferences, provider, boardId } = agents;
  const blocked = agent !== 'demo' && provider.statusOf(agent).blocked;
  async function stageMesh(file: File) {
    setReading(true);
    report('');
    attach(null);
    try {
      attach(await readMeshFile(file, remaining));
    } catch (reason) {
      report(reason instanceof Error ? reason.message : 'Unable to open mesh.');
    } finally {
      setReading(false);
    }
  }
  async function generate() {
    if (!prompt.trim() || request.current || reading || blocked) return;
    const controller = new AbortController();
    request.current = controller;
    setStage('starting');
    report('');
    const usages: ReportedUsage[] = [];
    try {
      if (
        attachment &&
        (scene.parts.length >= MAX_MODEL_PARTS || (attachment.mesh?.faces.length ?? 0) > remaining)
      )
        throw new Error('This attachment exceeds the remaining parts or triangles on the page.');
      const response = await apiFetch('/v1/boards/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: STREAM_ACCEPT },
        signal: controller.signal,
        body: JSON.stringify({
          agent,
          prompt,
          conversation: messages.slice(-12),
          modelEdit: attachment
            ? {
                scene: setModelPart(scene, attachment),
                selected: attachment.id,
                attached: attachment.id,
              }
            : { scene, selected: selected ?? undefined },
          settings: agent === 'demo' ? undefined : preferences[agent],
        }),
      });
      const result = await agentResponse(response, (progress) => {
        if (progress.type === 'phase' && !controller.signal.aborted) setStage(progress.phase);
        if (progress.type === 'usage') {
          const usage = ReportedUsageSchema.safeParse(progress.usage);
          if (usage.success) usages.push(usage.data);
        }
      });
      if (controller.signal.aborted) return;
      if (!result.ok) throw new Error(String(result.body.message ?? 'Generation failed.'));
      const next = ModelProposalSchema.parse(result.body);
      if (agent !== 'demo') provider.record(agent);
      review({ base: scene, prompt, ...next });
    } catch (reason) {
      if (!controller.signal.aborted)
        report(reason instanceof Error ? reason.message : 'Generation failed.');
    } finally {
      if (agent !== 'demo' && usages.length)
        recordReportedUsage(agent, preferences[agent], usages, 'diagram', boardId);
      if (request.current === controller) {
        request.current = null;
        setStage(null);
      }
    }
  }
  function accept(changed: boolean) {
    if (!proposal || proposal.base !== scene) return;
    if (changed) apply(proposal.scene, attachment?.id);
    setMessages(
      [
        ...messages,
        { role: 'user' as const, text: proposal.prompt },
        { role: 'assistant' as const, text: proposal.reply },
      ].slice(-12),
    );
    review(null);
    setPrompt('');
    attach(null);
  }
  return (
    <div className="model-assistant">
      {stage && <PreviewStatus stage={stage} />}
      {error && <p role="alert">{error}</p>}
      {proposal ? (
        <ModelReview
          proposal={proposal}
          solids={solids}
          stale={proposal.base !== scene}
          accept={accept}
          discard={() => review(null)}
        />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void generate();
          }}
        >
          {attachment && (
            <div className="model-row model-attached">
              <span>
                {attachment.name} · {attachment.mesh?.faces.length} triangles ·{' '}
                {attachment.size.map((n) => Number(n.toPrecision(6))).join(' × ')} mm
              </span>
              <button type="button" disabled={pending} onClick={() => attach(null)}>
                Remove attachment
              </button>
            </div>
          )}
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
            hidden
            ref={fileInput}
            type="file"
            aria-label="Attach STL or DXF"
            accept=".stl,.dxf"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void stageMesh(file);
            }}
          />
          <button
            type="button"
            aria-label="Choose STL or DXF"
            title="Attach STL or 3DFACE DXF · mm"
            disabled={pending || reading || !remaining || scene.parts.length >= MAX_MODEL_PARTS}
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip size={15} />
          </button>
          <input
            aria-label="Ask for a 3D model"
            placeholder={
              attachment
                ? 'Try “Set steel and show mass”'
                : messages.length
                  ? 'Describe your next edit…'
                  : 'Try “Build a hinged bracket”'
            }
            maxLength={4000}
            value={prompt}
            disabled={pending}
            onChange={(e) => setPrompt(e.target.value)}
          />
          {pending ? (
            <button
              type="button"
              onClick={(event) => {
                // Aborting can turn this same DOM button back into a submit
                // button before the click's default action runs.
                event.preventDefault();
                request.current?.abort();
              }}
            >
              Stop
            </button>
          ) : (
            <button className="primary" disabled={!prompt.trim() || reading || blocked}>
              Preview model
            </button>
          )}
        </form>
      )}
      {blocked && <p role="status">This agent has reached its usage limit.</p>}
    </div>
  );
}
