import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { minifyInlineScript } from '../../src/lib/inline-script.ts';

const source = readFileSync(
  new URL('../../src/components/layout/boot.js', import.meta.url),
  'utf8',
);
const script = minifyInlineScript(source);

interface FakeButton {
  dataset: { pref: string };
  value: string;
  ariaPressed: unknown;
  closest: () => FakeButton;
}

function button(pref: string, value: string): FakeButton {
  const fake: FakeButton = { dataset: { pref }, value, ariaPressed: 'false', closest: () => fake };
  return fake;
}

interface Options {
  stored?: Record<string, string>;
  session?: Record<string, string>;
  saveData?: boolean;
  storageThrows?: boolean;
  buttons?: FakeButton[];
  plateOnPage?: boolean;
}

/** Runs the shipped (minified) boot script against a fake document and storage. */
function boot({
  stored = {},
  session = {},
  saveData = false,
  storageThrows = false,
  buttons = [],
  plateOnPage = false,
}: Options = {}) {
  const root = { dataset: {} as Record<string, string> };
  const listeners: Record<string, (event?: unknown) => void> = {};
  const local: Record<string, string> = { ...stored };
  const sessionStore: Record<string, unknown> = { ...session };
  const context: Record<string, unknown> = {
    document: {
      documentElement: root,
      querySelectorAll: (selector: string) =>
        buttons.filter((candidate) => selector === `[data-pref=${candidate.dataset.pref}]`),
      querySelector: (selector: string) => (selector === '[data-plate]' && plateOnPage ? {} : null),
    },
    navigator: { connection: saveData ? { saveData: true } : undefined },
    addEventListener: (type: string, listener: (event?: unknown) => void) => {
      listeners[type] = listener;
    },
  };
  for (const [name, value] of [
    ['localStorage', local],
    ['sessionStorage', sessionStore],
  ] as const) {
    Object.defineProperty(context, name, {
      get() {
        if (storageThrows) {
          throw new Error('SecurityError: storage is disabled');
        }
        return value;
      },
    });
  }
  runInNewContext(script, context);
  return { root, listeners, local, sessionStore };
}

describe('boot script', () => {
  it('ships under 1 KB once minified', () => {
    expect(new TextEncoder().encode(script).length).toBeLessThanOrEqual(1024);
  });

  it('restores stored choices and falls back to the defaults', () => {
    expect(boot({ stored: { theme: 'dark', dates: 'bs' } }).root.dataset).toMatchObject({
      theme: 'dark',
      dates: 'bs',
    });
    expect(boot({ stored: { theme: 'sepia' } }).root.dataset).toMatchObject({
      theme: 'auto',
      dates: 'ad',
    });
  });

  it('marks JavaScript, Save-Data and a plate already played this session', () => {
    expect(boot().root.dataset).toEqual({ theme: 'auto', dates: 'ad', js: '' });
    expect(boot({ saveData: true, session: { plate: '1' } }).root.dataset).toMatchObject({
      saveData: '',
      plate: '',
    });
  });

  it('stores a pressed choice and keeps every switch in step', () => {
    const auto = button('theme', 'auto');
    const dark = button('theme', 'dark');
    const { root, listeners, local } = boot({ buttons: [auto, dark] });
    listeners['DOMContentLoaded']?.();
    expect([String(auto.ariaPressed), String(dark.ariaPressed)]).toEqual(['true', 'false']);

    listeners['click']?.({ target: dark });
    expect(root.dataset['theme']).toBe('dark');
    expect(local['theme']).toBe('dark');
    expect([String(auto.ariaPressed), String(dark.ariaPressed)]).toEqual(['false', 'true']);
  });

  it('remembers that a page showed the plate', () => {
    const { listeners, sessionStore } = boot({ plateOnPage: true });
    listeners['DOMContentLoaded']?.();
    expect(sessionStore['plate']).toBe(1);
  });

  it('still applies defaults and listens when storage throws', () => {
    const dark = button('theme', 'dark');
    const { root, listeners } = boot({ storageThrows: true, buttons: [dark] });
    expect(root.dataset).toMatchObject({ theme: 'auto', js: '' });
    expect(() => listeners['click']?.({ target: dark })).not.toThrow();
    expect(root.dataset['theme']).toBe('dark');
  });
});
