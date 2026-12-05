// Keeps the private denylist's digests in step with its plaintext list. The pre-commit hook reads
// the plaintext list; in CI, the forbiddenContent guard checks pages against the HMAC-SHA256
// digest of each phrase, kept in guards/denylist.hmac.json. Local only: it refuses to run
// in CI, and it prints counts and line numbers, never a phrase.
//
// Usage: node scripts/local/denylist-add.ts --rebuild
//          after editing the plaintext list, or after a new pepper: replaces every digest with
//          one computed from the list as it stands.
//        node scripts/local/denylist-add.ts
//          appends phrases from standard input (typed, ending with Ctrl-D, or piped) to the list
//          and adds their digests.
// Phrases never come from arguments, so they stay out of shell history. A phrase is one to four
// words, one per line; it matches whatever its case, spacing and punctuation.
//
// A new pepper: replace the Keychain item (the command below, with -U), run --rebuild, commit
// guards/denylist.hmac.json, and set the DENYLIST_PEPPER repository secret to the new pepper.
//
// The plaintext list: ~/.config/shiva-site/denylist.txt, or the file named by SHIVA_SITE_DENYLIST.
// The pepper (the HMAC key, the same as the DENYLIST_PEPPER repository secret): the
// DENYLIST_PEPPER environment variable, or the macOS Keychain item named below.

import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import {
  digest,
  MAX_WORDS,
  normalisePhrase,
  readDenylist,
  splitLines,
  type DenylistFile,
} from '../../guards/lib/denylist.ts';

/**
 * Created once, with a random pepper that is never shown:
 * `security add-generic-password -s shiva-site-denylist-pepper -a "$USER" -w "$(openssl rand -hex 32)"`
 */
export const KEYCHAIN_SERVICE = 'shiva-site-denylist-pepper';

export interface Addition {
  readonly added: readonly string[];
  readonly skipped: readonly { readonly line: number; readonly reason: string }[];
  readonly denylist: DenylistFile;
  /** The plaintext lines to append. */
  readonly plaintext: readonly string[];
}

/**
 * Works out what to add: each new phrase once, its digest in sorted order. Pure, so the tests
 * can check it without a pepper on disk.
 */
export function planAddition(
  input: string,
  pepper: string,
  current: DenylistFile,
  existingPlaintext: string,
): Addition {
  const known = new Set(
    splitLines(existingPlaintext)
      .map((line) => normalisePhrase(line.replace(/#.*/, '')))
      .filter(Boolean),
  );
  const digests = new Set(current.digests);
  const added: string[] = [];
  const plaintext: string[] = [];
  const skipped: { line: number; reason: string }[] = [];

  splitLines(input).forEach((raw, index) => {
    const phrase = raw.replace(/#.*/, '').trim();
    if (phrase === '') return;
    const normalised = normalisePhrase(phrase);
    const words = normalised.split(' ').filter(Boolean).length;
    if (words === 0) {
      skipped.push({ line: index + 1, reason: 'no letters or digits' });
    } else if (words > MAX_WORDS) {
      skipped.push({
        line: index + 1,
        reason: `${words} words, more than ${MAX_WORDS}: one phrase per line`,
      });
    } else if (known.has(normalised)) {
      skipped.push({ line: index + 1, reason: 'already listed' });
    } else {
      known.add(normalised);
      digests.add(digest(pepper, normalised));
      added.push(normalised);
      plaintext.push(phrase);
    }
  });

  return {
    added,
    skipped,
    plaintext,
    denylist: { algorithm: 'HMAC-SHA256', digests: [...digests].sort() },
  };
}

/**
 * Recomputes the digest file from the whole plaintext list, for a deleted line or a new pepper:
 * digests of phrases no longer listed are dropped, and nothing is appended to the list.
 */
export function planRebuild(listed: string, pepper: string): Addition {
  const plan = planAddition(listed, pepper, { algorithm: 'HMAC-SHA256', digests: [] }, '');
  return { ...plan, plaintext: [] };
}

function pepper(): string {
  const fromEnvironment = process.env['DENYLIST_PEPPER'];
  if (fromEnvironment) return fromEnvironment;
  try {
    return execFileSync(
      'security',
      ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', process.env['USER'] ?? '', '-w'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
  } catch {
    throw new Error(
      `no pepper: set DENYLIST_PEPPER, or add the Keychain item "${KEYCHAIN_SERVICE}" (see this file)`,
    );
  }
}

function main(): void {
  if (process.env['CI']) {
    console.error('denylist-add runs locally only, never in CI.');
    process.exit(1);
  }
  const options = process.argv.slice(2);
  const rebuild = options.length === 1 && options[0] === '--rebuild';
  if (options.length > 0 && !rebuild) {
    // Never echo the argument: it may be a name typed in by mistake.
    console.error(
      'usage: denylist-add [--rebuild]. Phrases go on standard input, never as arguments.',
    );
    process.exit(1);
  }
  const listFile =
    process.env['SHIVA_SITE_DENYLIST'] ??
    path.join(homedir(), '.config', 'shiva-site', 'denylist.txt');
  if (!existsSync(listFile)) {
    console.error('no plaintext denylist: create ~/.config/shiva-site/denylist.txt first.');
    process.exit(1);
  }
  // SHIVA_SITE_DENYLIST_DIGESTS points the tests at a scratch copy.
  const digestFile =
    process.env['SHIVA_SITE_DENYLIST_DIGESTS'] ??
    path.resolve(import.meta.dirname, '../../guards/denylist.hmac.json');

  const listed = readFileSync(listFile, 'utf8');

  if (rebuild) {
    const before = readDenylist(digestFile).digests.length;
    const plan = planRebuild(listed, pepper());
    if (plan.added.length === 0 && before > 0) {
      console.error(
        `denylist-add --rebuild: the plaintext list has no phrases; refusing to drop ${before} digests.`,
      );
      process.exit(1);
    }
    writeFileSync(digestFile, `${JSON.stringify(plan.denylist, null, 2)}\n`);
    console.log(
      `> denylist-add --rebuild: ${plan.added.length} digests (was ${before}), ${plan.skipped.length} skipped`,
    );
    for (const { line, reason } of plan.skipped) console.log(`  line ${line}: ${reason}`);
    return;
  }

  const plan = planAddition(readFileSync(0, 'utf8'), pepper(), readDenylist(digestFile), listed);
  if (plan.plaintext.length > 0) {
    const separator = listed === '' || listed.endsWith('\n') ? '' : '\n';
    appendFileSync(listFile, `${separator}${plan.plaintext.join('\n')}\n`);
    writeFileSync(digestFile, `${JSON.stringify(plan.denylist, null, 2)}\n`);
  }
  // Counts only: the phrases stay off the screen and out of any terminal log.
  console.log(`> denylist-add: ${plan.added.length} added, ${plan.skipped.length} skipped`);
  for (const { line, reason } of plan.skipped) console.log(`  line ${line}: ${reason}`);
}

if (import.meta.main) main();
