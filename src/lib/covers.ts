/**
 * Covers: the one picture that stands for a project on its tile and opens its page. A cover is a
 * diagram that explains the work (laid out at build time by src/lib/diagram.ts), the GeoKrishi
 * Farm before-and-after figure, or a product's own store art. Projects name theirs by key
 * (`cover` in their frontmatter); tests/unit/covers.test.ts checks every key exists.
 *
 * The diagrams carry words only: a number on the site needs a fact and <Metric>, which an SVG
 * cannot hold, so figures that need numbers show them in an HTML legend.
 */
import type { ImageMetadata } from 'astro';
import type { DiagramSpec } from './diagram.ts';

export type Cover = (
  | {
      readonly kind: 'diagram';
      readonly spec: DiagramSpec;
      readonly title: string;
      readonly description: string;
      /** How the text version reads an edge ("leads to" in a flow). */
      readonly relation?: string;
      /** What the text version says of a dashed edge. */
      readonly dashedNote?: string;
    }
  | { readonly kind: 'split' }
  | { readonly kind: 'image'; readonly image: ImageMetadata; readonly alt: string }
) & {
  /** The caption when the cover is a page's Fig. 1. */
  readonly caption?: string;
};

const screens = import.meta.glob<{ default: ImageMetadata }>('../assets/screens/**/*.webp', {
  eager: true,
});

/** A committed screen by its path under src/assets/screens/. */
export function screen(path: string): ImageMetadata {
  const found = screens[`../assets/screens/${path}`];
  if (!found) throw new Error(`no src/assets/screens/${path}`);
  return found.default;
}

/** The shape the field apps share: the phone keeps the record, the server catches up. */
const FIELD_RECORD: DiagramSpec = {
  direction: 'right',
  nodes: [
    { id: 'draft', label: 'Draft', category: 1 },
    { id: 'complete', label: 'Complete', category: 1 },
    { id: 'queued', label: 'Queued', category: 2 },
    { id: 'sending', label: 'Sending', category: 2 },
    { id: 'accepted', label: 'Accepted: read-only', category: 3 },
    { id: 'retry', label: 'No signal: tried again', category: 2 },
    { id: 'refused', label: 'Refused: kept, with why', category: 4 },
  ],
  edges: [
    { from: 'draft', to: 'complete' },
    { from: 'complete', to: 'queued' },
    { from: 'queued', to: 'sending' },
    { from: 'sending', to: 'accepted' },
    { from: 'sending', to: 'retry', violation: true },
    { from: 'sending', to: 'refused', violation: true },
  ],
};

/** Playback in Nadira, from its module rules and engine port (also Fig. 1 of its deep dive). */
export const NADIRA_PLAYBACK: DiagramSpec = {
  direction: 'right',
  nodes: [
    { id: 'screen', label: 'Feature screen', category: 3 },
    { id: 'api', label: 'Playback API', category: 2 },
    { id: 'controller', label: 'PlayerController', category: 2 },
    { id: 'port', label: 'NadiraPlayer', name: 'NadiraPlayer, the engine port', category: 2 },
    { id: 'android', label: 'Media3 · Android', name: 'Android engine, on Media3', category: 4 },
    {
      id: 'apple',
      label: 'AVAudioEngine · Apple',
      name: 'Apple engine, on AVAudioEngine',
      category: 4,
    },
    {
      id: 'desktop',
      label: 'FFmpeg · desktop',
      name: 'Windows and Linux engine, on FFmpeg',
      category: 4,
    },
  ],
  edges: [
    { from: 'screen', to: 'api' },
    { from: 'screen', to: 'controller', violation: true },
    { from: 'controller', to: 'api' },
    { from: 'controller', to: 'port' },
    { from: 'android', to: 'port' },
    { from: 'apple', to: 'port' },
    { from: 'desktop', to: 'port' },
  ],
};

/** What Aalekh does, as an illustration (generic modules, not any real project's). */
const AALEKH_LAYERS: DiagramSpec = {
  direction: 'down',
  nodes: [
    { id: 'app', label: ':app', category: 1 },
    { id: 'feature-a', label: ':feature:a', category: 3 },
    { id: 'feature-b', label: ':feature:b', category: 3 },
    { id: 'domain', label: ':core:domain', category: 2 },
    { id: 'data', label: ':core:data', category: 4 },
  ],
  edges: [
    { from: 'app', to: 'feature-a' },
    { from: 'app', to: 'feature-b' },
    { from: 'feature-a', to: 'domain' },
    { from: 'feature-b', to: 'domain' },
    { from: 'domain', to: 'data' },
    { from: 'data', to: 'feature-a', violation: true },
  ],
};

/** KMP-Logger: a log is an event; a formatter writes it, sinks send it on. */
const LOG_EVENT: DiagramSpec = {
  direction: 'right',
  nodes: [
    { id: 'event', label: 'Log event', category: 1 },
    { id: 'formatter', label: 'Formatter', category: 2 },
    { id: 'logcat', label: 'Logcat · Android', category: 4 },
    { id: 'nslog', label: 'NSLog · Apple', category: 4 },
    { id: 'console', label: 'Console · JavaScript', category: 4 },
    { id: 'custom', label: 'A sink of your own', category: 5 },
  ],
  edges: [
    { from: 'event', to: 'formatter' },
    { from: 'formatter', to: 'logcat' },
    { from: 'formatter', to: 'nslog' },
    { from: 'formatter', to: 'console' },
    { from: 'formatter', to: 'custom' },
  ],
};

/** Nepali Date Picker: one engine, shipped the way each ecosystem expects. */
const ONE_ENGINE: DiagramSpec = {
  direction: 'right',
  nodes: [
    { id: 'engine', label: 'Bikram Sambat engine', category: 2 },
    { id: 'maven', label: 'Maven Central · Kotlin', category: 5 },
    { id: 'spm', label: 'Swift Package Manager', category: 5 },
    { id: 'npm', label: 'npm · JavaScript', category: 5 },
    { id: 'pub', label: 'pub.dev · Flutter', category: 5 },
    { id: 'pypi', label: 'PyPI · a Python port', category: 5 },
  ],
  edges: [
    { from: 'engine', to: 'maven' },
    { from: 'engine', to: 'spm' },
    { from: 'engine', to: 'npm' },
    { from: 'engine', to: 'pub' },
    { from: 'engine', to: 'pypi' },
  ],
};

/** KMP-Ads: every placement goes through the rules in a fixed order; any can say no, with why. */
const AD_RULES: DiagramSpec = {
  direction: 'right',
  nodes: [
    { id: 'placement', label: 'A placement asks', category: 1 },
    { id: 'rules', label: 'Rules, in order', category: 2 },
    { id: 'allow', label: 'Allow', category: 3 },
    { id: 'suppress', label: 'Suppress, with why', category: 4 },
  ],
  edges: [
    { from: 'placement', to: 'rules' },
    { from: 'rules', to: 'allow' },
    { from: 'rules', to: 'suppress', violation: true },
  ],
};

export const COVERS = {
  'geokrishi-split': {
    kind: 'split',
    caption:
      'The app before and after its rebuild. Version 7’s bar is to scale; version 6’s is a sketch, since only its shared Kotlin and its Swift were counted.',
  },
  'field-record': {
    kind: 'diagram',
    spec: FIELD_RECORD,
    title: 'A field record, from draft to accepted',
    description:
      'A record is a draft until it is complete, then waits in a queue and is sent. The server accepts it, and it becomes read-only. With no signal, it is tried again later; a refusal keeps it on the phone, with the reason.',
    relation: 'leads to',
    dashedNote: 'when the network or the server says no',
    caption:
      'The shape the field apps share: the phone keeps the record, and the server catches up. Each app’s own rules are in its section.',
  },
  'nadira-playback': {
    kind: 'diagram',
    spec: NADIRA_PLAYBACK,
    title: 'Playback in Nadira',
    description:
      'A feature screen depends on the playback API, and so does PlayerController, which also depends on NadiraPlayer, the engine port. The Android engine on Media3, the Apple engine on AVAudioEngine, and the Windows and Linux engine on FFmpeg each depend on that port. A dependency from a feature screen to PlayerController breaks a module rule.',
  },
  'nadira-art': {
    kind: 'image',
    image: screen('nadira/android-albums.webp'),
    alt: 'Nadira on two Android phones, its album grid in a light and a dark theme, under the headline "Every album. Day or night."',
  },
  'tallyo-art': {
    kind: 'image',
    image: screen('tallyo/tallyo.webp'),
    alt: 'Tallyo on an Android phone, keeping score for a card game, under the headline "Tap who won. We do the math."',
  },
  'aalekh-layers': {
    kind: 'diagram',
    spec: AALEKH_LAYERS,
    title: 'Layers, and a dependency that breaks them',
    description:
      'An app depends on two features, the features on a domain module, the domain on data. A dashed edge from data back to a feature breaks the layering: the kind of change Aalekh fails the build on.',
    dashedNote: 'breaks the layering',
  },
  'log-event': {
    kind: 'diagram',
    spec: LOG_EVENT,
    title: 'A log event, formatted and sent on',
    description:
      'A log event goes to a formatter, which writes it for each sink: Logcat on Android, NSLog on Apple platforms, the console in JavaScript, or a sink of your own.',
    relation: 'goes to',
  },
  'one-engine': {
    kind: 'diagram',
    spec: ONE_ENGINE,
    title: 'One engine, shipped to each ecosystem',
    description:
      'The Bikram Sambat engine ships to Maven Central for Kotlin, Swift Package Manager, npm for JavaScript, and pub.dev for Flutter, and has a Python port on PyPI.',
    relation: 'ships to',
  },
  'ad-rules': {
    kind: 'diagram',
    spec: AD_RULES,
    title: 'Every ad through the same rules, in the same order',
    description:
      'A placement asks to show an ad, and the rules run in a fixed order. If every rule passes, the ad is allowed; any rule can suppress it, and says why.',
    relation: 'leads to',
    dashedNote: 'when a rule says no',
  },
} as const satisfies Record<string, Cover>;

export type CoverKey = keyof typeof COVERS;

/** The cover with this key; a key no cover has fails the build. */
export function coverOf(key: string): Cover {
  const cover = (COVERS as Record<string, Cover>)[key];
  if (!cover) throw new Error(`no cover "${key}" in src/lib/covers.ts`);
  return cover;
}
