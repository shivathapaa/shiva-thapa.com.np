/** The site's sections, in the order the header, the menu and the footer list them. */
export interface NavigationItem {
  readonly href: string;
  readonly label: string;
  /** Other path prefixes that belong to this section, e.g. /nadira under Products. */
  readonly includes?: readonly string[];
}

export const SECTIONS: readonly NavigationItem[] = [
  { href: '/work', label: 'Work' },
  { href: '/products', label: 'Products', includes: ['/nadira'] },
  { href: '/open-source', label: 'Open Source' },
  { href: '/writing', label: 'Writing' },
  { href: '/about', label: 'About' },
];

export const CONTACT: NavigationItem = { href: '/contact', label: 'Contact' };

/** Whether a page path sits in an item's section; with `build.format: 'file'` paths may end in .html. */
export function isCurrent(item: NavigationItem, pathname: string): boolean {
  const path = pathname.replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  return [item.href, ...(item.includes ?? [])].some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}
