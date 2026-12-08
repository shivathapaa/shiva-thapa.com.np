// Local pre-commit privacy scan, run by lefthook before every commit. It runs on
// this machine only and sends nothing anywhere.
//
// 1. Refuses files that are secret by nature: keystores, signing keys, Firebase
//    configs, env files, secret *.properties files and the like.
// 2. Refuses staged text and paths that contain a phrase from the private denylist at
//    ~/.config/shiva-site/denylist.txt (or the file named by SHIVA_SITE_DENYLIST):
//    one phrase per line, `#` starts a comment. A phrase matches the way the CI digest
//    check matches it (guards/lib/denylist.ts): whole words, any case, any punctuation or
//    line break between them. The output masks every match. The list itself never enters
//    this repository; CI checks HMAC digests of it instead.
//
// Usage: node scripts/local/privacy-scan.ts         # staged files
//        node scripts/local/privacy-scan.ts --all   # every tracked or unignored file

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { normalisePhrase, phraseMatcher, splitLines } from '../../guards/lib/denylist.ts';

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
  // With --all, a tracked file already deleted from the working tree has nothing left to scan.
  .filter((file) => file.length > 0 && (!scanAll || existsSync(file)));

/** The staged version of a file, or the working copy with --all. */
const contentOf = (file: string): Buffer =>
  scanAll ? readFileSync(file) : git(['show', `:${file}`]);

/** Shows enough of a phrase to recognise it without printing it whole. */
const mask = (phrase: string): string => `"${phrase.slice(0, 2)}…" (${phrase.length} chars)`;

const denylistPath =
  process.env.SHIVA_SITE_DENYLIST ?? path.join(homedir(), '.config', 'shiva-site', 'denylist.txt');

const matchers = existsSync(denylistPath)
  ? splitLines(readFileSync(denylistPath, 'utf8')).flatMap((line) => {
      const phrase = normalisePhrase(line.replace(/#.*/, ''));
      const pattern = phraseMatcher(phrase);
      return pattern ? [{ phrase, pattern }] : [];
    })
  : undefined;
if (!matchers) {
  console.warn(`privacy-scan: no denylist at ${denylistPath}; checked file types only.`);
}

/** A path as it may be printed: every denylisted phrase in it masked. */
const shown = (file: string): string =>
  (matchers ?? []).reduce(
    (name, { pattern }) => name.replace(pattern, '…'),
    file.normalize('NFKC'),
  );

const problems: string[] = [];

for (const file of files) {
  if (FORBIDDEN_FILE_NAMES.some((pattern) => pattern.test(path.posix.basename(file)))) {
    problems.push(`${shown(file)}: this kind of file holds secrets; never commit it`);
  }
  if (!matchers) continue;
  const name = file.normalize('NFKC');
  for (const { phrase, pattern } of matchers) {
    if (name.search(pattern) !== -1) {
      problems.push(`${shown(file)}: the path contains denylisted phrase ${mask(phrase)}`);
    }
  }
  const content = contentOf(file);
  if (content.subarray(0, 8000).includes(0)) continue; // binary file
  // The whole file at once, so a name wrapped across two lines is found too.
  const text = content.toString('utf8').normalize('NFKC');
  for (const { phrase, pattern } of matchers) {
    for (const match of text.matchAll(pattern)) {
      const line = text.slice(0, match.index).split('\n').length;
      problems.push(`${shown(file)}:${line}: denylisted phrase ${mask(phrase)}`);
    }
  }
}

if (problems.length > 0) {
  console.error('privacy-scan: blocked');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`privacy-scan: ${files.length} file${files.length === 1 ? '' : 's'} clean`);
