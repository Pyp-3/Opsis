// @vitest-environment jsdom
import { expect, it } from 'vitest';

it('uses the document storage areas even when Node provides Web Storage', () => {
  for (const storage of [localStorage, sessionStorage]) {
    expect(storage).toBeInstanceOf(Storage);
    storage.setItem('test', 'opsis');
    expect(storage.getItem('test')).toBe('opsis');
    storage.removeItem('test');
  }
});
