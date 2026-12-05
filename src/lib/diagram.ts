/**
 * Diagram layout at build time: a spec of labelled nodes and edges goes through elkjs's layered
 * algorithm and comes out as coordinates for an inline SVG. Nothing is laid out in the browser,
 * so a diagram costs no script and never moves on its own.
 */
import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js';

/** The diagram palette slots: entry/app, domain, feature, data/platform, external. */
export type DiagramCategory = 1 | 2 | 3 | 4 | 5;

export interface DiagramSpec {
  readonly nodes: readonly {
    readonly id: string;
    readonly label: string;
    /** The full name, where the label shortens it (`:core:data` for `data`): the text version uses it. */
    readonly name?: string;
    readonly category: DiagramCategory;
  }[];
  readonly edges: readonly {
    readonly from: string;
    readonly to: string;
    /** A dependency an architecture rule forbids, drawn dashed in crimson. */
    readonly violation?: boolean;
  }[];
  /** Which way dependencies point. */
  readonly direction?: 'down' | 'right';
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface DiagramLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly {
    readonly id: string;
    readonly label: string;
    readonly category: DiagramCategory;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[];
  readonly edges: readonly {
    readonly from: string;
    readonly to: string;
    readonly violation: boolean;
    readonly points: readonly Point[];
  }[];
}

/** Label metrics, in SVG units: JetBrains Mono advances 0.6 em per character. */
export const LABEL_SIZE = 13;
const CHARACTER_WIDTH = LABEL_SIZE * 0.6;
const PADDING_INLINE = 12;
/** The category band on each node's leading edge. */
export const BAND_WIDTH = 6;
const NODE_HEIGHT = 32;
const MARGIN = 2;

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Lays out a spec. Throws on an edge to an unknown node or a repeated node id. */
export async function layoutDiagram(spec: DiagramSpec): Promise<DiagramLayout> {
  const ids = new Set<string>();
  for (const node of spec.nodes) {
    if (ids.has(node.id)) throw new Error(`diagram node "${node.id}" is defined twice`);
    ids.add(node.id);
  }
  for (const edge of spec.edges) {
    for (const end of [edge.from, edge.to]) {
      if (!ids.has(end))
        throw new Error(`diagram edge ${edge.from} → ${edge.to}: no node "${end}"`);
    }
  }

  const input: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': spec.direction === 'right' ? 'RIGHT' : 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': '24',
      'elk.layered.spacing.nodeNodeBetweenLayers': '40',
      'elk.padding': `[top=${MARGIN},left=${MARGIN},bottom=${MARGIN},right=${MARGIN}]`,
    },
    children: spec.nodes.map((node) => ({
      id: node.id,
      width: Math.ceil(BAND_WIDTH + 2 * PADDING_INLINE + node.label.length * CHARACTER_WIDTH),
      height: NODE_HEIGHT,
    })),
    edges: spec.edges.map((edge, index) => ({
      id: `edge-${index}`,
      sources: [edge.from],
      targets: [edge.to],
    })),
  };
  const graph = await new ELK().layout(input);

  const placed = new Map((graph.children ?? []).map((child) => [child.id, child]));
  return {
    width: Math.ceil(graph.width ?? 0),
    height: Math.ceil(graph.height ?? 0),
    nodes: spec.nodes.map((node) => {
      const child = placed.get(node.id);
      return {
        ...node,
        x: round(child?.x ?? 0),
        y: round(child?.y ?? 0),
        width: child?.width ?? 0,
        height: child?.height ?? 0,
      };
    }),
    edges: spec.edges.map((edge, index) => {
      const section = graph.edges?.[index]?.sections?.[0];
      const points = section
        ? [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]
        : [];
      return {
        from: edge.from,
        to: edge.to,
        violation: edge.violation ?? false,
        points: points.map((point) => ({ x: round(point.x), y: round(point.y) })),
      };
    }),
  };
}

/** An SVG path through the points: `M x y L x y …`. */
export function pathData(points: readonly Point[]): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`).join(' ');
}
