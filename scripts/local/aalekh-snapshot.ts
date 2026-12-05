// Trims an Aalekh HTML report to the module graph this site draws: module paths, their kinds and
// the declared dependencies. Everything else in the report stays behind: build file paths, code
// owners, external dependencies and their versions. Local only: it refuses to run in CI.
//
// Usage: node scripts/local/aalekh-snapshot.ts <report.html> --project <name> --source <https URL>
//          > src/content/module-graphs/<id>.json
//
// The report is read as text and its JSON block parsed; nothing in it runs. Read the module
// names in the output before committing it: a private project's module names can say what is
// not released yet.

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ModuleGraph } from '../../src/content/schemas.ts';

interface ReportGraph {
  modules: { path: string; type: string }[];
  edges: { from: string; to: string; configuration: string }[];
  metadata?: { extractedAt?: string; aalekhVersion?: string };
}

/** The graph a report embeds, trimmed and validated. Throws when the report has none. */
export function trimReport(html: string, project: string, source: string): ModuleGraph {
  const block = /<script type="application\/json" id="aalekh-graph-data">([\s\S]*?)<\/script>/.exec(
    html,
  )?.[1];
  if (block === undefined) throw new Error('no aalekh-graph-data block: is this an Aalekh report?');
  const graph = JSON.parse(block) as ReportGraph;
  return ModuleGraph.parse({
    project,
    source,
    extractedOn: graph.metadata?.extractedAt?.slice(0, 10),
    aalekhVersion: graph.metadata?.aalekhVersion,
    modules: graph.modules.map(({ path, type }) => ({ path, type })),
    dependencies: graph.edges.map(({ from, to, configuration }) => ({ from, to, configuration })),
  });
}

function main(): void {
  if (process.env['CI']) {
    console.error('aalekh-snapshot runs locally only, never in CI.');
    process.exit(1);
  }
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { project: { type: 'string' }, source: { type: 'string' } },
  });
  const [report] = positionals;
  if (report === undefined || values.project === undefined || values.source === undefined) {
    console.error('usage: aalekh-snapshot <report.html> --project <name> --source <https URL>');
    process.exit(1);
  }
  const graph = trimReport(readFileSync(report, 'utf8'), values.project, values.source);
  process.stdout.write(`${JSON.stringify(graph, null, 2)}\n`);
}

if (import.meta.main) main();
