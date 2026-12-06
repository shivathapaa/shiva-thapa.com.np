/**
 * The site's origin and its URL rules: absolute, https, no trailing slash (`trailingSlash:
 * 'never'` and `build.format: 'file'` in astro.config.ts, which reads SITE_URL from here).
 */
export const SITE_URL = 'https://shiva-thapa.com.np';

/** `/writing/foo/` → `https://shiva-thapa.com.np/writing/foo`; `/` → the origin itself. */
export function absoluteUrl(path: string): string {
  if (!path.startsWith('/')) throw new Error(`expected a root-relative path: ${path}`);
  const trimmed = path.replace(/\/+$/, '');
  return `${SITE_URL}${trimmed}`;
}

/** True for a link that leaves the site. */
export function isExternalUrl(href: string): boolean {
  try {
    return new URL(href, SITE_URL).origin !== SITE_URL;
  } catch {
    return false;
  }
}

/**
 * The route a page is served at, from its URL path: `/about.html` → `/about`, `/index.html` →
 * `/` (with `build.format: 'file'`, Astro's own path for a page may end in .html).
 */
export function routeOf(pathname: string): string {
  const route = pathname
    .replace(/\.html$/, '')
    .replace(/(?:^|\/)index$/, '')
    .replace(/\/+$/, '');
  return route === '' ? '/' : route;
}

/** Where a page's Open Graph image is built: `/` → `/og/index.png`, `/work/x` → `/og/work/x.png`. */
export function ogImagePath(route: string): string {
  return `/og${route === '/' ? '/index' : route}.png`;
}
