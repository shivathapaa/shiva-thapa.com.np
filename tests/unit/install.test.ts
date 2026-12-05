import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from '../../guards/lib/content.ts';
import { installTabs, publishedOn } from '../../src/lib/install.ts';

const libraries = loadContent(path.resolve(import.meta.dirname, '../..')).libraries;
const tabsOf = (id: string) => {
  const library = libraries.get(id);
  if (!library) throw new Error(`no library ${id}`);
  return installTabs(library);
};

describe('installTabs', () => {
  it('writes the settings plugin with the version from content', () => {
    const version = libraries.get('aalekh')?.latest.version;
    expect(tabsOf('aalekh')).toEqual([
      {
        label: 'Gradle plugin',
        lang: 'kotlin',
        title: 'settings.gradle.kts',
        code: `plugins {\n    id("io.github.shivathapaa.aalekh") version "${version}"\n}`,
      },
    ]);
  });

  it('writes one tab per tool, each note once above its lines', () => {
    const tabs = tabsOf('nepali-date-picker');
    expect(tabs.map((tab) => tab.label)).toEqual([
      'Gradle',
      'Swift Package Manager',
      'npm',
      'pub.dev',
    ]);
    const version = libraries.get('nepali-date-picker')?.latest.version ?? '';
    expect(tabs[1]?.code).toBe(
      [
        `.package(url: "https://github.com/shivathapaa/Nepali-Date-Picker-SPM.git", from: "${version}")`,
        '',
        '// Pickers and the engine (iOS)',
        '.product(name: "nepali-date-picker", package: "Nepali-Date-Picker-SPM")',
        '// The engine alone (iOS and macOS)',
        '.product(name: "nepali-date-picker-core", package: "Nepali-Date-Picker-SPM")',
      ].join('\n'),
    );
    expect(tabs[3]?.code).toBe(`dependencies:\n  nepali_date_picker_kmp: ^${version}`);
  });

  it('keeps api where the README asks for it and groups lines under one note', () => {
    const code = tabsOf('kmp-ads')[0]?.code ?? '';
    expect(code.split('\n').slice(0, 3)).toEqual([
      '// commonMain',
      expect.stringMatching(/^implementation\("io\.github\.shivathapaa\.kmpads:ads-core:/),
      expect.stringMatching(/^implementation\("io\.github\.shivathapaa\.kmpads:ads-compose:/),
    ]);
    expect(code).toMatch(/\napi\("io\.github\.shivathapaa\.kmpads:ads-bridge-ios:/);
  });

  it('pins pip to the exact version', () => {
    expect(tabsOf('nepali-calendar-utils')[0]?.code).toMatch(
      /^pip install nepali-calendar-utils==\d+\.\d+\.\d+$/,
    );
  });
});

describe('publishedOn', () => {
  it('names each registry once, in a fixed order', () => {
    const content = loadContent(path.resolve(import.meta.dirname, '../..'));
    expect(publishedOn([...content.libraries.values()])).toEqual([
      'Maven Central',
      'Gradle Plugin Portal',
      'Swift Package Manager',
      'npm',
      'pub.dev',
      'PyPI',
    ]);
  });
});
