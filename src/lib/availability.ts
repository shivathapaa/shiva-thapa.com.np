/**
 * What a product's availability says a visitor can do: install it now (live, beta) or wait for it
 * (coming soon). Only live and beta channels have URLs (src/content/schemas.ts), so nothing here
 * can produce a link to something unreleased.
 */
import type { Availability, Platform, Store } from '../content/schemas.ts';

export const STORE_NAMES: Readonly<Record<Store, string>> = {
  'google-play': 'Google Play',
  'app-store': 'App Store',
  'mac-app-store': 'Mac App Store',
  'galaxy-store': 'Galaxy Store',
  direct: 'Direct download',
};

export const PLATFORM_NAMES: Readonly<Record<Platform, string>> = {
  android: 'Android',
  'wear-os': 'Wear OS',
  'android-auto': 'Android Auto',
  ios: 'iPhone',
  ipados: 'iPad',
  macos: 'Mac',
  windows: 'Windows',
  linux: 'Linux',
};

/** How a channel's state reads on the page. */
export const STATUS_LABELS: Readonly<Record<Availability['status'], string>> = {
  live: 'available',
  beta: 'beta',
  'coming-soon': 'coming soon',
};

export type InstallableChannel = Extract<Availability, { status: 'live' | 'beta' }>;

/** The most available state among channels: live, then beta, then coming soon. */
export function bestStatus(channels: readonly Availability[]): Availability['status'] {
  if (channels.some((channel) => channel.status === 'live')) return 'live';
  if (channels.some((channel) => channel.status === 'beta')) return 'beta';
  return 'coming-soon';
}

/** Every channel of a product: its own and its apps'. */
export function productChannels(product: {
  readonly availability: readonly Availability[];
  readonly apps: readonly { readonly availability: readonly Availability[] }[];
}): Availability[] {
  return [...product.availability, ...product.apps.flatMap((app) => app.availability)];
}

/** A store and the platforms it serves in one state: one row of <StoreLinks>. */
export interface StoreRow {
  readonly store: Store;
  readonly status: Availability['status'];
  /** Present only for live and beta rows. */
  readonly url?: string;
  readonly platforms: readonly Platform[];
}

export function isInstallable(channel: Availability): channel is InstallableChannel {
  return channel.status === 'live' || channel.status === 'beta';
}

/**
 * Groups channels into rows: one per store, status and URL, in the order the stores first appear,
 * so "Google Play: Android, Wear OS, Android Auto" reads as one row.
 */
export function storeRows(channels: readonly Availability[]): StoreRow[] {
  const rows = new Map<
    string,
    { store: Store; status: Availability['status']; url?: string; platforms: Platform[] }
  >();
  for (const channel of channels) {
    const url = isInstallable(channel) ? channel.url : undefined;
    const key = `${channel.store} ${channel.status} ${url ?? ''}`;
    const row = rows.get(key);
    if (row) row.platforms.push(channel.platform);
    else {
      rows.set(key, {
        store: channel.store,
        status: channel.status,
        ...(url === undefined ? {} : { url }),
        platforms: [channel.platform],
      });
    }
  }
  return [...rows.values()];
}

/**
 * A stable key for a store listing, so the same listing matches however its URL is written
 * (query order, `hl=` and `gl=` parameters, the App Store's country and slug). Other URLs are
 * compared without their fragment and trailing slash.
 */
export function listingKey(href: string): string {
  const url = new URL(href);
  if (url.hostname === 'play.google.com') {
    const kind = url.pathname.replace(/\/$/, '');
    const id = url.searchParams.get('id');
    if (id && kind === '/store/apps/details') return `google-play:${id}`;
    if (id && (kind === '/store/apps/dev' || kind === '/store/apps/developer')) {
      return `google-play-developer:${id}`;
    }
  }
  if (url.hostname === 'apps.apple.com') {
    const id = /\/id(\d+)$/.exec(url.pathname.replace(/\/$/, ''))?.[1];
    if (id) return `app-store:${id}`;
  }
  url.hash = '';
  return url.toString().replace(/\/$/, '');
}

/** True for a link into a store: an app listing or a developer page. */
export function isStoreListing(href: string): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return (
    (url.hostname === 'play.google.com' && url.pathname.startsWith('/store/apps/')) ||
    url.hostname === 'apps.apple.com' ||
    url.hostname === 'galaxy.store' ||
    url.hostname === 'galaxystore.samsung.com'
  );
}
