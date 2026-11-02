import { describe, expect, it } from 'vitest';
import { agentCompletionTimeoutMs, agentDeadlineMs } from './model-settings';

describe('agent request time budgets', () => {
  it.each([
    [undefined, 180_000],
    [{ effort: 'low' }, 180_000],
    [{ effort: 'medium' }, 240_000],
    [{ effort: 'high' }, 360_000],
    [{ effort: 'xhigh' }, 600_000],
    [{ effort: 'max' }, 600_000],
    [{ effort: 'low', access: 'full' }, 600_000],
    [{ effort: 'invalid' }, 180_000],
  ])('bounds %j at %i ms', (settings, budget) => {
    expect(agentDeadlineMs(settings)).toBe(budget);
    expect(agentCompletionTimeoutMs(settings)).toBe(budget - 15_000);
  });
});
