import { HarnessError } from './errors.js';
import type { HarnessProvider } from './types.js';

const CODEX_SERIES = [156, 157, 159, 162, 180];

export class UnsupportedCodexVersion extends HarnessError {
  readonly detail: string;
  constructor(version: string) {
    super('harness_config');
    this.detail = `Unsupported Codex CLI ${version}. Supported versions are ${CODEX_SERIES.map((minor) => `0.${minor}.x`).join(', ')}.`;
  }
}

const VERSION_PATTERNS: Record<HarnessProvider, RegExp> = {
  claude: /(?:^|\s)2\.1\.\d+(?:\s|$)/u,
  codex: new RegExp(String.raw`(?:^|\s)0\.(?:${CODEX_SERIES.join('|')})\.\d+(?:\s|$)`, 'u'),
  agy: /(?:^|\s)1\.3\.0(?:\s|$)/u,
  kimi: /(?:^|\s)1\.52\.\d+(?:\s|$)/u,
  grok: /(?:^|\s)1\.0\.46(?:\s|$)/u,
};

export function parseVersion(provider: HarnessProvider, output: string): string {
  const match = VERSION_PATTERNS[provider].exec(output);
  if (!match && provider === 'codex') {
    // Never include arbitrary command output, file paths or environment in a response.
    const version = /(?:^|\s)(\d{1,9}\.\d{1,9}\.\d{1,9})(?:\s|$)/u.exec(output)?.[1];
    if (version) throw new UnsupportedCodexVersion(version);
  }
  if (!match) throw new HarnessError('harness_config');
  return match[0].trim();
}
