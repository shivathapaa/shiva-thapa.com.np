import { execFileSync } from 'node:child_process';

function git(...args: string[]): string | undefined {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return undefined;
  }
}

/**
 * The commit a build came from, shown in the footer. A "+" marks a build of uncommitted changes,
 * which only happens locally.
 */
function buildCommit(): string {
  const commit = process.env['GITHUB_SHA']?.slice(0, 7) ?? git('rev-parse', '--short=7', 'HEAD');
  if (!commit) {
    return 'unknown';
  }
  return git('status', '--porcelain') ? `${commit}+` : commit;
}

export const BUILD_COMMIT = buildCommit();
/** When the build ran: the footer's year, the Atom feed's date while it has no entries, and the
 * start of security.txt's validity. */
export const BUILD_TIME = new Date();
export const BUILD_YEAR = BUILD_TIME.getUTCFullYear();
