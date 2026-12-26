import type { ProviderAgent } from '@opsis/schema';
import type { LimitCheck } from './limits';
import { providerEnvironment } from './provider-workspace';

// No prompt, conversation or attachment is sent by these metadata checks.
export function modelListCheck(agent: ProviderAgent): LimitCheck | null {
  const base = { timeoutMs: 20_000, environment: {}, stdin: '', untilResponseId: null };
  switch (agent) {
    case 'codex':
      return {
        ...base,
        args: ['app-server'],
        untilResponseId: 3,
        alsoWaitForId: 4,
        stdin: [
          { id: 1, method: 'initialize', params: { clientInfo: { name: 'opsis', version: '1' } } },
          { method: 'initialized' },
          { id: 3, method: 'model/list', params: { includeHidden: false, limit: 250 } },
          { id: 4, method: 'account/read', params: { refreshToken: false } },
        ]
          .map((m) => JSON.stringify(m) + '\n')
          .join(''),
      };
    case 'claude':
      return {
        ...base,
        args: [
          '--print',
          '--verbose',
          '--input-format',
          'stream-json',
          '--output-format',
          'stream-json',
          '--safe-mode',
          '--restricted',
          '--tools',
          '',
          '--strict-mcp-config',
          '--permission-prompts',
          'none',
          '--no-session-persistence',
        ],
        untilControlId: 'opsis-models',
        stdin:
          JSON.stringify({
            type: 'control_request',
            request_id: 'opsis-models',
            request: { subtype: 'initialize' },
          }) + '\n',
      };
    case 'antigravity':
    case 'grok':
      return {
        ...base,
        args: ['models'],
        environment: providerEnvironment(agent === 'antigravity' ? 'agy' : 'grok'),
      };
    case 'kimi':
      return null;
  }
}
