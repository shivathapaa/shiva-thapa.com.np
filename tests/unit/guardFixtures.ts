import type { Page } from '../../guards/types.ts';

/** A built page with `body` inside a full document, served at `route`. */
export function page(body: string, route = '/writing', head = ''): Page {
  return {
    file: route === '/' ? 'index.html' : `${route.slice(1)}.html`,
    route,
    html: `<!doctype html><html lang="en"><head><title>T</title>${head}</head><body>${body}</body></html>`,
  };
}

export const messages = (findings: readonly { message: string }[]) =>
  findings.map((finding) => finding.message);
