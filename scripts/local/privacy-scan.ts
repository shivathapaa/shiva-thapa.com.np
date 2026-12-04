// Local pre-commit privacy scan, run by lefthook before every commit. It runs on
// this machine only and sends nothing anywhere.
//
// 1. Refuses files that are secret by nature: keystores, signing keys, Firebase
//    configs, env files, secret *.properties files and the like.
// 2. Refuses staged text that contains a term from the private denylist at
//    ~/.config/shiva-site/denylist.txt (or the file named by SHIVA_SITE_DENYLIST):
//    one term per line, `#` starts a comment. The list itself never enters this
//    repository; CI checks HMAC digests of it instead.
//
// Usage: node scripts/local/privacy-scan.ts         # staged files
//        node scripts/local/privacy-scan.ts --all   # every tracked or unignored file

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** File names that must never be committed, whatever they contain. */
const FORBIDDEN_FILE_NAMES: readonly RegExp[] = [
  /\.(jks|keystore|p12|pfx|p8|pem|key|der|gpg|asc|mobileprovision|provisionprofile)$/i,
  /^google-services\.json$/i,
  /^googleservice-info\.plist$/i,
  /^\.env(\.(?!example$).+)?$/,
  /^\.dev\.vars/,
  /^(secrets|local|keystore|signing)\.properties$/i,
  /^id_(rsa|ecdsa|ed25519|dsa)$/,
];

const scanAll = process.argv.includes('--all');

const git = (args: readonly string[]): Buffer =>
  execFileSync('git', args, { maxBuffer: 512 * 1024 * 1024 });

const files = git(
  scanAll
    ? ['ls-files', '-z', '--cached', '--others', '--exclude-standard']
    : ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
)
  .toString('utf8')
  .split('\0')
  .filter(Boolean);

/** The staged version of a file, or the working copy with --all. */
const contentOf = (file: string): Buffer =>
  scanAll ? readFileSync(file) : git(['show', `:${file}`]);

const problems: string[] = [];

for (const file of files) {
  if (FORBIDDEN_FILE_NAMES.some((pattern) => pattern.test(path.posix.basename(file)))) {
    problems.push(`${file}: this kind of file holds secrets; never commit it`);
  }
}

/** Shows enough of a term to recognise it without printing it whole. */
const mask = (term: string): string => `"${term.slice(0, 2)}…" (${term.length} chars)`;

function matcherFor(term: string): RegExp {
  const pattern = term
    .split(' ')
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  const start = /^[\p{L}\p{N}_]/u.test(term) ? '(?<![\\p{L}\\p{N}_])' : '';
  const end = /[\p{L}\p{N}_]$/u.test(term) ? '(?![\\p{L}\\p{N}_])' : '';
  return new RegExp(`${start}${pattern}${end}`, 'iu');
}

const denylistPath =
  process.env.SHIVA_SITE_DENYLIST ?? path.join(homedir(), '.config', 'shiva-site', 'denylist.txt');

if (!existsSync(denylistPath)) {
  console.warn(`privacy-scan: no denylist at ${denylistPath}; checked file types only.`);
} else {
  const terms = readFileSync(denylistPath, 'utf8')
    .split('\n')
    .map((line) => line.replace(/#.*/, '').trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean);
  const matchers = terms.map((term) => ({ term, regex: matcherFor(term) }));

  for (const file of files) {
    for (const { term, regex } of matchers) {
      if (regex.test(file))
        problems.push(`${file}: the path contains denylisted term ${mask(term)}`);
    }
    const content = contentOf(file);
    if (content.subarray(0, 8000).includes(0)) continue; // binary file
    content
      .toString('utf8')
      .split('\n')
      .forEach((line, index) => {
        for (const { term, regex } of matchers) {
          if (regex.test(line))
            problems.push(`${file}:${index + 1}: denylisted term ${mask(term)}`);
        }
      });
  }
}

if (problems.length > 0) {
  console.error('privacy-scan: blocked');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`privacy-scan: ${files.length} file${files.length === 1 ? '' : 's'} clean`);
