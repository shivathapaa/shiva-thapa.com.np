/**
 * A module graph (src/content/module-graphs/) as a diagram: the modules a figure shows, grouped,
 * labeled and banded by role. Pure, so the tests can check what each figure leaves out.
 */
import type { ModuleGraph } from '../content/schemas.ts';
import type { DiagramCategory, DiagramSpec } from './diagram.ts';

/** Modules drawn as one node, such as an app shell's modules or a feature's. */
export interface GraphGroup {
  /** The node's id: never a module path, so it cannot meet one. */
  readonly id: string;
  readonly label: string;
  /** The node's name in the text version, where the label does not say what it holds. */
  readonly name?: string;
  readonly category: DiagramCategory;
  /** The module paths the node stands for. */
  readonly modules: RegExp;
}

export interface GraphView {
  /** The graph in src/content/module-graphs/, by id. */
  readonly graph: string;
  /** Module paths to leave out (test support, lint, catalogs). */
  readonly exclude: readonly RegExp[];
  /** Sibling modules drawn as one node: `:feature:foryou:api` and `…:impl` → `:feature:foryou`. */
  readonly merge: readonly string[];
  /** The band of a node: the first prefix it starts with wins; anything else is data and platform. */
  readonly categories: readonly { readonly prefix: string; readonly category: DiagramCategory }[];
  /** Prefixes dropped from labels, longest first: `:core:data` → `data`. */
  readonly shorten: readonly string[];
  /** Modules drawn as one node, by the first group that matches; the rest are nodes of their own. */
  readonly groups?: readonly GraphGroup[];
  /**
   * Dependencies from one band to another that the project's rules forbid, drawn dashed in
   * crimson. Dependencies inside a node are folded away first, so a feature-to-feature rule
   * catches only those between different features.
   */
  readonly forbidden?: readonly { readonly from: DiagramCategory; readonly to: DiagramCategory }[];
  /** Which way dependencies point; down unless the figure is too wide for that. */
  readonly direction?: 'down' | 'right';
}

/** One of Tallyo's standalone apps: its shell's modules, under `:apps:<id>`. */
function standalone(id: string, label: string): GraphGroup {
  return {
    id: `${id}-app`,
    label,
    name: `the ${label} app (:apps:${id})`,
    category: 1,
    modules: new RegExp(`^:apps:${id}:`),
  };
}

/** A feature's modules, under `:feature:<id>`, drawn as one node named after it. */
function feature(id: string): GraphGroup {
  return { id, label: id, name: `:feature:${id}`, category: 3, modules: featureRoot(id) };
}

function featureRoot(...ids: readonly string[]): RegExp {
  return new RegExp(`^:feature:(?:${ids.join('|')})(?::|$)`);
}

/** Tallyo's single-screen tools, drawn as one node. */
const TALLYO_TOOLS = [
  'diceroller',
  'stopwatch',
  'flipacoin',
  'magic8ball',
  'spinnerwheel',
  'pickfromlist',
  'randomnumberpicker',
  'carddraw',
  'lotterynumbers',
  'randomletter',
  'rockpaperscissors',
];

/** Rewards, the donation screen and the developer-message card, which every Tallyo app links. */
const TALLYO_EXTRAS = ['rewards', 'donate', 'devmessage'];

/**
 * The figures the site draws.
 * - Now in Android: the app, its features and the core, as main code; each feature's api and impl
 *   are one node.
 * - Tallyo: each app shell and each feature as one node, so the figure shows which apps are built
 *   from which features. The core is left out: every app and every feature depends on it, and its
 *   edges would hide the rest. Features may depend only on the core, so an edge between two
 *   features is dashed.
 */
export const VIEWS = {
  'nowinandroid-main': {
    graph: 'nowinandroid',
    exclude: [
      /-test$/,
      /^:core:(?:testing|screenshot-testing)$/,
      /^:ui-test-hilt-manifest$/,
      /^:lint$/,
      /^:app-nia-catalog$/,
    ],
    merge: ['api', 'impl'],
    categories: [
      { prefix: ':app', category: 1 },
      { prefix: ':feature:', category: 3 },
      { prefix: ':core:domain', category: 2 },
      { prefix: ':core:model', category: 2 },
    ],
    shorten: [':core:', ':feature:', ':'],
  },
  'tallyo-apps': {
    graph: 'tallyo',
    exclude: [/^:core:/],
    merge: [],
    categories: [],
    shorten: [],
    groups: [
      {
        id: 'tallyo-app',
        label: 'Tallyo',
        name: 'the Tallyo app (:composeApp and :androidApp)',
        category: 1,
        modules: /^:(?:composeApp|androidApp)$/,
      },
      standalone('callbreak', 'Call Break Scorer'),
      standalone('chess', 'Chess Clock'),
      standalone('counter', 'Tallyo Counter'),
      standalone('spinbottle', 'Spin the Bottle'),
      standalone('truthordare', 'Truth or Dare'),
      feature('scoreCalculator'),
      feature('callbreak'),
      feature('chesstimer'),
      feature('counter'),
      feature('spinbottle'),
      feature('truthordare'),
      feature('settings'),
      {
        id: 'tools',
        label: 'small tools',
        name: `small tools: ${TALLYO_TOOLS.join(', ')}`,
        category: 3,
        modules: featureRoot(...TALLYO_TOOLS),
      },
      {
        id: 'extras',
        label: 'shared extras',
        name: `shared extras: ${TALLYO_EXTRAS.join(', ')}`,
        category: 3,
        modules: featureRoot(...TALLYO_EXTRAS),
      },
    ],
    forbidden: [{ from: 3, to: 3 }],
    direction: 'right',
  },
} as const satisfies Record<string, GraphView>;

/** Test configurations (testImplementation, androidTestImplementation…) are not main code. */
const TEST_CONFIGURATION = /test/i;

/** A module's node: siblings named in `merge` fold into their parent path. */
export function nodeOf(path: string, merge: readonly string[]): string {
  const segments = path.split(':');
  const last = segments.at(-1) ?? '';
  return merge.includes(last) && segments.length > 2 ? segments.slice(0, -1).join(':') : path;
}

export function labelOf(path: string, shorten: readonly string[]): string {
  const prefix = [...shorten]
    .sort((a, b) => b.length - a.length)
    .find((candidate) => path.startsWith(candidate) && path.length > candidate.length);
  return prefix === undefined ? path : path.slice(prefix.length);
}

export function categoryOf(path: string, view: Pick<GraphView, 'categories'>): DiagramCategory {
  return view.categories.find(({ prefix }) => path.startsWith(prefix))?.category ?? 4;
}

type DiagramNode = DiagramSpec['nodes'][number];
type DiagramEdge = DiagramSpec['edges'][number];

/**
 * The diagram of a view: modules with a build of their own (not the empty parents of nested
 * paths), less the excluded ones, each drawn as its group's node or its own; main-code
 * dependencies between what is left, once each, marked where the view's rules forbid them.
 */
export function moduleGraphSpec(graph: ModuleGraph, view: GraphView): DiagramSpec {
  const groupOf = (path: string) => view.groups?.find((group) => group.modules.test(path));
  const nodeFor = (path: string) => groupOf(path)?.id ?? nodeOf(path, view.merge);
  const kept = graph.modules
    .filter(({ path, type }) => type !== 'UNKNOWN' && !view.exclude.some((rule) => rule.test(path)))
    .map(({ path }) => path);
  const shown = new Set(kept);
  const nodes = new Map<string, DiagramNode>();
  for (const path of kept) {
    const group = groupOf(path);
    const id = group?.id ?? nodeOf(path, view.merge);
    if (nodes.has(id)) continue;
    nodes.set(
      id,
      group
        ? { id, label: group.label, name: group.name ?? group.label, category: group.category }
        : { id, name: id, label: labelOf(id, view.shorten), category: categoryOf(id, view) },
    );
  }
  const forbidden = (from: string, to: string) =>
    (view.forbidden ?? []).some(
      (rule) => rule.from === nodes.get(from)?.category && rule.to === nodes.get(to)?.category,
    );
  const edges = new Map<string, DiagramEdge>();
  for (const { from, to, configuration } of graph.dependencies) {
    if (TEST_CONFIGURATION.test(configuration) || !shown.has(from) || !shown.has(to)) continue;
    const edge = { from: nodeFor(from), to: nodeFor(to) };
    if (edge.from === edge.to) continue;
    edges.set(
      `${edge.from} ${edge.to}`,
      forbidden(edge.from, edge.to) ? { ...edge, violation: true } : edge,
    );
  }
  return {
    direction: view.direction ?? 'down',
    nodes: [...nodes.values()],
    edges: [...edges.values()],
  };
}
