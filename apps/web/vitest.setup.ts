// Vitest 3 keeps pre-existing Node globals, including Node's process-wide Web Storage.
// Use the isolated document's storage in jsdom tests on every supported Node release.
declare const jsdom: { window: Window };
if (typeof jsdom !== 'undefined') {
  for (const key of ['localStorage', 'sessionStorage'] as const)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      get: () => jsdom.window[key],
    });
}
export {};
