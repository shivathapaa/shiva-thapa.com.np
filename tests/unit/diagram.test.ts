import { describe, expect, it } from 'vitest';
import { layoutDiagram, pathData, type DiagramSpec } from '../../src/lib/diagram.ts';

const spec: DiagramSpec = {
  nodes: [
    { id: 'app', label: ':app', category: 1 },
    { id: 'feature', label: ':feature', category: 3 },
    { id: 'core', label: ':core', category: 2 },
  ],
  edges: [
    { from: 'app', to: 'feature' },
    { from: 'feature', to: 'core' },
    { from: 'core', to: 'feature', violation: true },
  ],
};

describe('layoutDiagram', () => {
  it('places every node inside the drawing, layer by layer', async () => {
    const layout = await layoutDiagram(spec);
    for (const node of layout.nodes) {
      expect(node.x + node.width).toBeLessThanOrEqual(layout.width);
      expect(node.y + node.height).toBeLessThanOrEqual(layout.height);
    }
    const y = Object.fromEntries(layout.nodes.map((node) => [node.id, node.y]));
    expect(y['app']).toBeLessThan(y['feature'] ?? 0);
  });

  it('routes every edge and keeps its violation flag', async () => {
    const layout = await layoutDiagram(spec);
    expect(layout.edges.map((edge) => [edge.from, edge.to, edge.violation])).toEqual([
      ['app', 'feature', false],
      ['feature', 'core', false],
      ['core', 'feature', true],
    ]);
    expect(layout.edges.every((edge) => edge.points.length >= 2)).toBe(true);
  });

  it('is deterministic, so builds do not churn', async () => {
    expect(await layoutDiagram(spec)).toEqual(await layoutDiagram(spec));
  });

  it('refuses an edge to a missing node and a repeated id', async () => {
    await expect(
      layoutDiagram({ ...spec, edges: [{ from: 'app', to: 'nowhere' }] }),
    ).rejects.toThrow('no node "nowhere"');
    await expect(
      layoutDiagram({ ...spec, nodes: [...spec.nodes, spec.nodes[0]!] }),
    ).rejects.toThrow('defined twice');
  });
});

describe('pathData', () => {
  it('draws a polyline', () => {
    expect(
      pathData([
        { x: 0, y: 0 },
        { x: 0, y: 10 },
        { x: 5, y: 10 },
      ]),
    ).toBe('M0 0 L0 10 L5 10');
  });
});
