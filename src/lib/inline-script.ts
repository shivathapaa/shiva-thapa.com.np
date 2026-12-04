import { transformSync } from 'esbuild';

/**
 * Minifies a hand-written script for inlining into HTML. Its source stays readable; what ships is
 * what this returns, so size budgets and CSP hashes are taken from this output.
 */
export function minifyInlineScript(source: string): string {
  return transformSync(source, {
    loader: 'js',
    minify: true,
    target: 'es2022',
    legalComments: 'none',
  }).code.trim();
}
