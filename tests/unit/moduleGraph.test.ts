import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ModuleGraph } from '../../src/content/schemas.ts';
import {
  categoryOf,
  labelOf,
  moduleGraphSpec,
  nodeOf,
  VIEWS,
  type GraphView,
} from '../../src/lib/module-graph.ts';
import { trimReport } from '../../scripts/local/aalekh-snapshot.ts';

const root = path.resolve(import.meta.dirname, '../..');
const graphFile = (id: string) =>
  ModuleGraph.parse(
    JSON.parse(readFileSync(path.join(root, `src/content/module-graphs/${id}.json`), 'utf8')),
  );
const nowInAndroid = graphFile('nowinandroid');
const tallyo = graphFile('tallyo');

describe('module graph helpers', () => {
  it('folds api and impl siblings into their feature', () => {
    expect(nodeOf(':feature:foryou:impl', ['api', 'impl'])).toBe(':feature:foryou');
    expect(nodeOf(':feature:foryou:api', ['api', 'impl'])).toBe(':feature:foryou');
    expect(nodeOf(':core:data', ['api', 'impl'])).toBe(':core:data');
    expect(nodeOf(':api', ['api', 'impl'])).toBe(':api');
  });

  it('shortens labels by the longest matching prefix', () => {
    const shorten = [':core:', ':feature:', ':'];
    expect(labelOf(':core:data', shorten)).toBe('data');
    expect(labelOf(':feature:foryou', shorten)).toBe('foryou');
    expect(labelOf(':sync:work', shorten)).toBe('sync:work');
    expect(labelOf(':app', shorten)).toBe('app');
  });

  it('bands a node by the first prefix it matches, data and platform otherwise', () => {
    const view = VIEWS['nowinandroid-main'];
    expect(categoryOf(':app', view)).toBe(1);
    expect(categoryOf(':feature:topic', view)).toBe(3);
    expect(categoryOf(':core:model', view)).toBe(2);
    expect(categoryOf(':core:network', view)).toBe(4);
  });
});

describe('the Now in Android figure', () => {
  const spec = moduleGraphSpec(nowInAndroid, VIEWS['nowinandroid-main']);
  const ids = spec.nodes.map((node) => node.id);

  it('shows main code only: no test, lint or catalog modules, no empty parents', () => {
    expect(ids).toHaveLength(21);
    expect(ids).not.toContain(':core:testing');
    expect(ids).not.toContain(':core:data-test');
    expect(ids).not.toContain(':lint');
    expect(ids).not.toContain(':app-nia-catalog');
    expect(ids).not.toContain(':core');
  });

  it('draws each dependency once, between shown nodes, never a node to itself', () => {
    const keys = spec.edges.map((edge) => `${edge.from} ${edge.to}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const edge of spec.edges) {
      expect(ids).toContain(edge.from);
      expect(ids).toContain(edge.to);
      expect(edge.from).not.toBe(edge.to);
    }
  });

  it('matches its description: nothing in the core depends on a feature', () => {
    const coreToFeature = spec.edges.filter(
      (edge) => edge.from.startsWith(':core') && edge.to.startsWith(':feature'),
    );
    expect(coreToFeature).toEqual([]);
    const features = spec.edges.filter(
      (edge) => edge.from === ':app' && edge.to.startsWith(':feature:'),
    );
    expect(features).toHaveLength(6);
  });
});

describe('grouped views', () => {
  const graph = ModuleGraph.parse({
    project: 'Demo',
    source: 'https://example.org/report.html',
    extractedOn: '2026-09-02',
    aalekhVersion: '0.7.0',
    modules: [
      { path: ':app', type: 'ANDROID_APP' },
      { path: ':feature', type: 'UNKNOWN' },
      { path: ':feature:a', type: 'UNKNOWN' },
      { path: ':feature:a:ui', type: 'KMP' },
      { path: ':feature:a:data', type: 'KMP' },
      { path: ':feature:b', type: 'KMP' },
      { path: ':core:ui', type: 'KMP' },
    ],
    dependencies: [
      { from: ':app', to: ':feature:a:ui', configuration: 'implementation' },
      { from: ':app', to: ':feature:b', configuration: 'implementation' },
      { from: ':feature:a:ui', to: ':feature:a:data', configuration: 'commonMainImplementation' },
      { from: ':feature:a:ui', to: ':core:ui', configuration: 'commonMainImplementation' },
      { from: ':feature:b', to: ':feature:a:data', configuration: 'commonMainImplementation' },
      { from: ':feature:b', to: ':core:ui', configuration: 'commonTestImplementation' },
    ],
  });
  const view: GraphView = {
    graph: 'demo',
    exclude: [],
    merge: [],
    categories: [{ prefix: ':app', category: 1 }],
    shorten: [':'],
    groups: [
      { id: 'a', label: 'a', name: ':feature:a', category: 3, modules: /^:feature:a(?::|$)/ },
      { id: 'b', label: 'b', category: 3, modules: /^:feature:b$/ },
    ],
    forbidden: [{ from: 3, to: 3 }],
    direction: 'right',
  };
  const spec = moduleGraphSpec(graph, view);

  it('draws a group as one node, and modules no group takes as their own', () => {
    expect(spec.nodes).toEqual([
      { id: ':app', name: ':app', label: 'app', category: 1 },
      { id: 'a', label: 'a', name: ':feature:a', category: 3 },
      { id: 'b', label: 'b', name: 'b', category: 3 },
      { id: ':core:ui', name: ':core:ui', label: 'core:ui', category: 4 },
    ]);
    expect(spec.direction).toBe('right');
  });

  it('drops the dependencies inside a group, and marks the ones the rules forbid', () => {
    expect(spec.edges).toEqual([
      { from: ':app', to: 'a' },
      { from: ':app', to: 'b' },
      { from: 'a', to: ':core:ui' },
      { from: 'b', to: 'a', violation: true },
    ]);
  });
});

describe('the Tallyo figure', () => {
  const view = VIEWS['tallyo-apps'];
  const spec = moduleGraphSpec(tallyo, view);
  const targets = (from: string) =>
    spec.edges
      .filter((edge) => edge.from === from)
      .map((edge) => edge.to)
      .sort();
  const features = spec.nodes.filter((node) => node.category === 3).map((node) => node.id);

  it('draws every module but the core as one of its groups: the apps and the features', () => {
    const groups = view.groups.map((group) => group.id);
    expect(spec.nodes.map((node) => node.id).sort()).toEqual([...groups].sort());
    expect(spec.nodes.filter((node) => node.category === 1)).toHaveLength(6);
    expect(features).toHaveLength(9);
    expect(spec.nodes.some((node) => node.id.startsWith(':core'))).toBe(false);
  });

  it('may leave the core out, as its caption says: every app and every feature depends on it', () => {
    const onCore = tallyo.dependencies
      .filter(({ to, configuration }) => to.startsWith(':core:') && !/test/i.test(configuration))
      .map((dependency) => dependency.from);
    for (const group of view.groups) {
      expect(
        onCore.some((path) => group.modules.test(path)),
        group.id,
      ).toBe(true);
    }
  });

  it('matches its description: Tallyo links every feature, each other app its own', () => {
    expect(targets('tallyo-app')).toEqual([...features].sort());
    const own = {
      'callbreak-app': 'callbreak',
      'chess-app': 'chesstimer',
      'counter-app': 'counter',
      'spinbottle-app': 'spinbottle',
      'truthordare-app': 'truthordare',
    };
    for (const [app, feature] of Object.entries(own)) {
      expect(targets(app)).toEqual(['extras', feature].sort());
    }
  });

  it('dashes the two dependencies between features in the September report, and nothing else', () => {
    const violations = spec.edges
      .filter((edge) => edge.violation)
      .map((edge) => `${edge.from} → ${edge.to}`);
    expect(violations.sort()).toEqual(['settings → scoreCalculator', 'tools → chesstimer']);
  });
});

describe('ModuleGraph and trimReport', () => {
  const report = (graph: object) =>
    `<html><script type="application/json" id="aalekh-graph-data">${JSON.stringify(graph)}</script></html>`;
  const reportGraph = {
    modules: [
      { path: ':app', type: 'ANDROID_APP', buildFilePath: '/home/someone/app/build.gradle.kts' },
      { path: ':core', type: 'UNKNOWN', buildFilePath: '/home/someone/core' },
    ],
    edges: [{ from: ':app', to: ':core', configuration: 'implementation', declarationLine: 3 }],
    externalDependencies: [{ module: ':app', group: 'g', name: 'n', version: '1.0.0' }],
    metadata: { extractedAt: '2026-09-02T15:16:12Z', aalekhVersion: '0.7.0' },
  };

  it('keeps module paths, kinds and dependencies, and nothing else', () => {
    const trimmed = trimReport(report(reportGraph), 'Demo', 'https://example.org/report.html');
    expect(trimmed).toEqual({
      project: 'Demo',
      source: 'https://example.org/report.html',
      extractedOn: '2026-09-02',
      aalekhVersion: '0.7.0',
      modules: [
        { path: ':app', type: 'ANDROID_APP' },
        { path: ':core', type: 'UNKNOWN' },
      ],
      dependencies: [{ from: ':app', to: ':core', configuration: 'implementation' }],
    });
    expect(JSON.stringify(trimmed)).not.toContain('/home/');
  });

  it('refuses a page that is not an Aalekh report', () => {
    expect(() => trimReport('<html></html>', 'Demo', 'https://example.org/r.html')).toThrow(
      'no aalekh-graph-data block',
    );
  });

  it('refuses a file path, or a dependency on a module it does not list', () => {
    const graph = {
      project: 'Demo',
      source: 'https://example.org/r.html',
      extractedOn: '2026-09-02',
      aalekhVersion: '0.7.0',
      modules: [{ path: ':app', type: 'ANDROID_APP' }],
      dependencies: [],
    };
    expect(ModuleGraph.safeParse(graph).success).toBe(true);
    expect(
      ModuleGraph.safeParse({
        ...graph,
        modules: [{ path: ':app', type: 'ANDROID_APP', buildFilePath: '/x' }],
      }).success,
    ).toBe(false);
    expect(
      ModuleGraph.safeParse({
        ...graph,
        dependencies: [{ from: ':app', to: ':gone', configuration: 'implementation' }],
      }).error?.issues[0]?.message,
    ).toBe('no module :gone');
  });
});
