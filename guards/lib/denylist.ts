// The hashed denylist: names that must never appear on the site (clients, sponsors, colleagues),
// stored as HMAC-SHA256 digests so the public repository does not publish the names it guards.
// The secret key ("pepper") lives in the DENYLIST_PEPPER secret in CI and in the local
// Keychain; the plaintext list lives only at ~/.config/shiva-site/denylist.txt.

import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Phrases are 1–4 words: the guard hashes every run of up to this many words on a page. */
export const MAX_WORDS = 4;

export interface DenylistFile {
  readonly algorithm: 'HMAC-SHA256';
  /** Hex digests of normalised phrases, sorted. */
  readonly digests: readonly string[];
}

/** The lines of a phrase list, split at any line break, including the ones some editors save. */
export function splitLines(text: string): string[] {
  return text.split(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/);
}

/** Lowercase letters, marks and digits, single-spaced: "Acme  Corp." → "acme corp". */
export function normalisePhrase(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Finds a phrase in raw text the way the digest check finds it on a page: whole words in any
 * case, with any run of spaces, punctuation or line breaks between them, so "Acme Corp." finds
 * "acme-corp" and a name wrapped across two lines. Match NFKC-normalised text. The pattern is
 * global: use it with matchAll, search or replace, never test or exec. Undefined for a phrase
 * with no letters or digits.
 */
export function phraseMatcher(phrase: string): RegExp | undefined {
  // normalisePhrase leaves only letters, marks, digits and single spaces: nothing to escape.
  const words = normalisePhrase(phrase).split(' ').filter(Boolean);
  if (words.length === 0) return undefined;
  const wordCharacter = '[\\p{L}\\p{M}\\p{N}]';
  const separator = '[^\\p{L}\\p{M}\\p{N}]+';
  return new RegExp(`(?<!${wordCharacter})${words.join(separator)}(?!${wordCharacter})`, 'giu');
}

/** Every run of 1 to MAX_WORDS words in `text`, normalised. */
export function wordRuns(text: string): Set<string> {
  const words = normalisePhrase(text).split(' ').filter(Boolean);
  const runs = new Set<string>();
  for (let start = 0; start < words.length; start += 1) {
    for (let length = 1; length <= MAX_WORDS && start + length <= words.length; length += 1) {
      runs.add(words.slice(start, start + length).join(' '));
    }
  }
  return runs;
}

export function digest(pepper: string, phrase: string): string {
  return createHmac('sha256', pepper).update(phrase).digest('hex');
}

export function readDenylist(file: string): DenylistFile {
  const data = JSON.parse(readFileSync(file, 'utf8')) as DenylistFile;
  if (data.algorithm !== 'HMAC-SHA256' || !Array.isArray(data.digests)) {
    throw new Error(`${file}: expected { "algorithm": "HMAC-SHA256", "digests": [...] }`);
  }
  return data;
}
