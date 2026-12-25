import { describe, it, expect } from 'vitest';
import { BoardDocumentSchema, EMAIL_DEMO, compareBoards } from './index';

describe('board comparison', () => {
  it('compares layout, notes and groups without mutating either board', () => {
    const before = BoardDocumentSchema.parse({
      ...EMAIL_DEMO,
      version: 2,
      agent: 'demo',
      positions: {},
      groups: [
        {
          id: 'delivery',
          label: 'Delivery',
          nodeIds: ['sender'],
          collapsed: true,
          boundary: false,
        },
      ],
    });
    const after = structuredClone(before);
    after.nodes[0]!.notes = 'A local note';
    after.positions.sender = { x: 12, y: 34 };
    after.groups![0]!.collapsed = false;
    after.info = {
      text: 'Written for the page',
      footnotes: [{ id: 'n', target: { kind: 'concept', id: 'sender' }, text: 'A footnote' }],
    };
    const result = compareBoards(before, after);
    expect(result.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        'Concept sender',
        'Position sender',
        'groups',
        'Info text',
        'Footnotes',
      ]),
    );
    expect(result.find((item) => item.label === 'Info text')).toMatchObject({
      before: '(absent)',
      after: 'Written for the page',
    });
    expect(before.nodes[0]!.notes).toBeUndefined();
    expect(compareBoards(before, before)).toEqual([]);
  });
});

it('shows drawing-only changes, playback order and narration during recovery', () => {
  const before = BoardDocumentSchema.parse({
    ...EMAIL_DEMO,
    version: 2,
    agent: 'demo',
    positions: {},
  });
  const after = structuredClone(before);
  after.nodes.reverse();
  after.narration = 'Revised introduction';
  after.drawings = [
    {
      id: 'caption',
      shape: 'text',
      text: 'Trial',
      x: 5,
      y: 8,
      ink: 'gold',
      line: 'solid',
      strokeWidth: 2,
    },
  ];
  expect(compareBoards(before, after).map((item) => item.label)).toEqual(
    expect.arrayContaining(['Drawing caption', 'Concept order', 'narration']),
  );
});
