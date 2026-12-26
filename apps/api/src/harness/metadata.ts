import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProviderAgent } from '@opsis/schema';
import type { LimitCheck } from './limits';
import type { ProcessRunner } from './types';
import { checkGrokConfig, childEnvironment, validateExecutable, versionRunRequest } from './client';
import { parseVersion } from './version';
import { resolveAgentExecutable } from '../cli-executable';

function checkComplete(check: LimitCheck) {
  const waiting = new Set([check.untilResponseId, check.alsoWaitForId].filter((id) => id != null));
  if (!waiting.size && !check.untilControlId) return undefined;
  return (line: string) => {
    try {
      const message = JSON.parse(line) as {
        id?: number;
        type?: string;
        response?: { request_id?: string };
      };
      if (check.untilControlId)
        return (
          message.type === 'control_response' &&
          message.response?.request_id === check.untilControlId
        );
      if (message.id !== undefined) waiting.delete(message.id);
      return waiting.size === 0;
    } catch {
      return false;
    }
  };
}

/** Host-selected, version-checked executable, without any user-supplied arguments. */
export async function runMetadataCheck(
  provider: ProviderAgent,
  check: LimitCheck,
  runner: ProcessRunner,
  env: NodeJS.ProcessEnv,
) {
  const path = await resolveAgentExecutable(provider, { env });
  const executable = await validateExecutable(path, {
    allowedPaths: [path],
  });
  const directory = await mkdtemp(join(tmpdir(), 'opsis-limits-'));
  try {
    await chmod(directory, 0o700);
    const probe = versionRunRequest(executable, directory, env);
    if (provider === 'grok') {
      await checkGrokConfig(env);
      probe.args = ['version'];
    }
    const version = await runner.run(probe);
    parseVersion(provider === 'antigravity' ? 'agy' : provider, version.stdout);
    const untilLine = checkComplete(check);
    const environment = Object.fromEntries(
      Object.entries(check.environment).map(([key, value]) => [
        key,
        value === '.' ? directory : value,
      ]),
    );

    const result = await runner.run({
      executable,
      args: check.args,
      stdin: check.stdin,
      cwd: directory,
      env: { ...childEnvironment(env), ...environment },
      timeoutMs: check.timeoutMs,
      maxStdinBytes: 4096,
      maxStdoutBytes: 2_000_000,
      maxStderrBytes: 2_000_000,
      ...(untilLine ? { untilLine } : {}),
    });
    return result.stdout;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
