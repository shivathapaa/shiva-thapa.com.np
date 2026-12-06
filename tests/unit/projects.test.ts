import { describe, expect, it } from 'vitest';
import type { Library, Product, Project } from '../../src/content/schemas.ts';
import {
  byRecency,
  hasPage,
  inOrder,
  isFieldTechnology,
  pageOf,
  period,
  projectId,
  projectPath,
  rowOf,
  type ProjectEntry,
} from '../../src/lib/projects.ts';

const common = { summary: 'S', platforms: [], stack: [], facts: [], draft: false };
const work: Project = {
  kind: 'work',
  title: 'GeoKrishi Farm',
  ...common,
  start: '2024-07',
  organization: 'Pathway',
  role: 'Lead',
  claim: 'verified',
  status: 'live',
  fieldTechnology: true,
  availability: [],
};
const library: Project = {
  kind: 'library',
  title: 'Aalekh',
  ...common,
  start: '2026-03',
  library: 'aalekh',
};
const product: Project = {
  kind: 'product',
  title: 'Nadira',
  ...common,
  start: '2026-04',
  product: 'nadira',
};
const archive: Project = {
  kind: 'archive',
  title: 'Android Music Player',
  ...common,
  start: '2021-11',
  end: '2023-10',
  status: 'superseded',
  repository: 'https://github.com/shivathapaa/Android-Music-Player',
};

const entry = (id: string, data: Project, body = ''): ProjectEntry => ({ id, data, body });

const context = {
  products: new Map<string, Product>([
    [
      'nadira',
      {
        name: 'Nadira',
        availability: [{ platform: 'android', store: 'google-play', status: 'coming-soon' }],
        apps: [],
      },
    ],
  ]),
  libraries: new Map<string, Library>([
    [
      'aalekh',
      {
        name: 'Aalekh',
        repository: 'https://github.com/shivathapaa/Aalekh',
        license: 'Apache-2.0',
        requires: [],
        latest: { version: '0.7.0', releasedOn: '2026-09-02', verifiedOn: '2026-12-04' },
        channels: [{ type: 'gradle-plugin-portal', pluginId: 'io.github.shivathapaa.aalekh' }],
      },
    ],
  ]),
};

describe('projectId and projectPath', () => {
  it('names an entry by its file or its folder', () => {
    expect(projectId('work/geokrishi-farm/index.mdx')).toBe('geokrishi-farm');
    expect(projectId('archive/android-music-player.mdx')).toBe('android-music-player');
  });

  it('puts each kind under its section, and Nadira at its own address', () => {
    expect(projectPath('geokrishi-farm', work)).toBe('/work/geokrishi-farm');
    expect(projectPath('aalekh', library)).toBe('/open-source/aalekh');
    expect(projectPath('nadira', product)).toBe('/nadira');
    expect(projectPath('tallyo', { ...product, product: 'tallyo' })).toBe('/products/tallyo');
    expect(projectPath('android-music-player', archive)).toBeUndefined();
  });

  it('puts work on a shared page in a section of it', () => {
    const shared = { ...work, sharedPage: 'field-apps' as const };
    expect(projectPath('lrp-data-collection', shared)).toBe('/work/field-apps#lrp-data-collection');
    expect(pageOf(entry('lrp-data-collection', shared, 'The survey.'))).toBe(
      '/work/field-apps#lrp-data-collection',
    );
    expect(pageOf(entry('lrp-data-collection', shared))).toBeUndefined();
  });
});

describe('hasPage', () => {
  it('gives an entry a page once its body has words, unless it is a draft', () => {
    expect(hasPage(entry('geokrishi-farm', work))).toBe(false);
    expect(hasPage(entry('geokrishi-farm', work, '\n  \n'))).toBe(false);
    expect(hasPage(entry('geokrishi-farm', work, 'The rebuild.'))).toBe(true);
    expect(hasPage(entry('geokrishi-farm', { ...work, draft: true }, 'The rebuild.'))).toBe(false);
    expect(pageOf(entry('geokrishi-farm', work, 'The rebuild.'))).toBe('/work/geokrishi-farm');
  });

  it('never gives an archive entry a page', () => {
    expect(hasPage(entry('android-music-player', archive, 'Notes.'))).toBe(false);
  });
});

describe('isFieldTechnology', () => {
  it('keeps work marked as made for the field, and nothing else', () => {
    expect(isFieldTechnology(work)).toBe(true);
    expect(isFieldTechnology({ ...work, fieldTechnology: false })).toBe(false);
    expect(isFieldTechnology(library)).toBe(false);
  });
});

describe('period', () => {
  it('writes the years a project ran', () => {
    expect(period({ start: '2021-11', end: '2023-10' })).toBe('2021 – 2023');
    expect(period({ start: '2023-09', end: '2023-10' })).toBe('2023');
    expect(period({ start: '2026-04' })).toBe('2026');
    expect(period({ start: '2026-04' }, true)).toBe('2026 – now');
  });
});

describe('ordering', () => {
  const entries = [
    entry('a', { ...work, title: 'A', start: '2024-07' }),
    entry('b', { ...work, title: 'B', start: '2026-02' }),
  ];

  it('keeps a fixed order of ids, and fails on a missing one', () => {
    expect(inOrder(entries, ['b', 'a']).map(({ id }) => id)).toEqual(['b', 'a']);
    expect(() => inOrder(entries, ['c'])).toThrow('no project "c"');
  });

  it('lists the newest first', () => {
    expect(byRecency(entries).map(({ id }) => id)).toEqual(['b', 'a']);
  });
});

describe('rowOf', () => {
  it('shows who work was for, and links it only once it has a page', () => {
    expect(rowOf(entry('geokrishi-farm', work), context)).toEqual({
      id: 'geokrishi-farm',
      title: 'GeoKrishi Farm',
      summary: 'S',
      kind: 'Pathway',
      status: 'live',
    });
    expect(rowOf(entry('geokrishi-farm', work, 'Body.'), context).href).toBe(
      '/work/geokrishi-farm',
    );
  });

  it('says whether a product can be had yet, from its availability', () => {
    expect(rowOf(entry('nadira', product), context)).toMatchObject({
      kind: 'product',
      status: 'coming soon',
    });
  });

  it('gives a library its version, and its repository until it has a page', () => {
    expect(rowOf(entry('aalekh', library), context)).toMatchObject({
      href: 'https://github.com/shivathapaa/Aalekh',
      status: '0.7.0',
    });
    expect(rowOf(entry('aalekh', library, 'Body.'), context).href).toBe('/open-source/aalekh');
  });

  it('gives the archive its years and its repository', () => {
    expect(rowOf(entry('android-music-player', archive), context)).toMatchObject({
      href: 'https://github.com/shivathapaa/Android-Music-Player',
      kind: '2021 – 2023',
      status: 'superseded',
    });
  });

  it('fails on a product or library with no content entry', () => {
    expect(() => rowOf(entry('x', { ...library, library: 'missing' }), context)).toThrow(
      'no src/content/libraries/missing.yaml',
    );
  });
});
