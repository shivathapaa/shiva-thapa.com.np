/** The site's sections, in the order the header, the menu and the footer list them. */
export interface NavigationItem {
  readonly href: string;
  readonly label: string;
  /** One line under the label in the menu sheet. */
  readonly description: string;
  /** Other path prefixes that belong to this section, e.g. /nadira under Products. */
  readonly includes?: readonly string[];
}

export const SECTIONS: readonly NavigationItem[] = [
  { href: '/work', label: 'Work', description: 'Production apps at Pathway Technologies' },
  {
    href: '/products',
    label: 'Products',
    description: 'Nadira and the Tallyo apps',
    includes: ['/nadira'],
  },
  { href: '/open-source', label: 'Open Source', description: 'Libraries and Gradle tools' },
  { href: '/writing', label: 'Writing', description: 'Notes from production' },
  { href: '/about', label: 'About', description: 'My story, how I work, what I use' },
];

export const CONTACT: NavigationItem = {
  href: '/contact',
  label: 'Contact',
  description: 'Email, profiles, and my CV',
};

/** Whether a page path sits in an item's section; with `build.format: 'file'` paths may end in .html. */
export function isCurrent(item: NavigationItem, pathname: string): boolean {
  const path = pathname.replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  return [item.href, ...(item.includes ?? [])].some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}
