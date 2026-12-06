// Runs the visual tests inside Playwright's own Docker image, so screenshots render the same on
// a Mac and in CI: the Linux baselines in tests/visual/__screenshots__/linux are made
// and checked here. Build first (`pnpm build`); the image serves that dist/ with wrangler.
//
// Usage: node scripts/visual-docker.ts [playwright options]   e.g. --update-snapshots
//
// The image's tag is the installed @playwright/test version, so it always matches the test
// runner. On a Linux host (CI) the container uses the checkout's node_modules; elsewhere it
// installs Linux ones into a Docker volume of its own, running only the install scripts wrangler
// needs (never lefthook's, which would rewrite the checkout's Git hooks).

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const json = (file: string) =>
  JSON.parse(readFileSync(path.join(root, file), 'utf8')) as Record<string, unknown>;

const playwright = json('node_modules/@playwright/test/package.json')['version'];
const packageManager = json('package.json')['packageManager'];
if (typeof playwright !== 'string' || typeof packageManager !== 'string') {
  throw new Error('run `pnpm install` first: @playwright/test or packageManager is missing');
}

const image = `mcr.microsoft.com/playwright:v${playwright}-noble`;
const test = ['pnpm', 'exec', 'playwright', 'test', '--project=visual', ...process.argv.slice(2)];
const linux = process.platform === 'linux';
const pnpm = `npx --yes ${packageManager}`;
// The command runs through bash -c: each argument is quoted, so `-g "specimen part: index"`
// stays one pattern instead of three words.
const quoted = (argument: string) => `'${argument.replaceAll("'", `'\\''`)}'`;
const run = `${pnpm} ${test.slice(1).map(quoted).join(' ')}`;

const script = linux
  ? run
  : [
      `${pnpm} install --frozen-lockfile --ignore-scripts --store-dir /pnpm-store`,
      `${pnpm} rebuild esbuild workerd`,
      run,
    ].join(' && ');

const args = [
  'run',
  '--rm',
  '--init',
  '--ipc=host',
  '--volume',
  `${root}:/work`,
  // Wrangler's scratch files stay in the container, apart from a preview running on the host.
  '--tmpfs',
  '/work/.wrangler',
  ...(linux
    ? []
    : [
        '--volume',
        'shiva-site-linux-node-modules:/work/node_modules',
        '--volume',
        'shiva-site-pnpm-store:/pnpm-store',
      ]),
  '--workdir',
  '/work',
  '--env',
  'ASTRO_TELEMETRY_DISABLED=1',
  '--env',
  'CI',
  image,
  'bash',
  '-c',
  script,
];

console.log(`> ${image}: ${test.join(' ')}`);
const result = spawnSync('docker', args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
