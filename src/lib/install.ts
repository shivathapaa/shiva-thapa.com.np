/**
 * Install snippets for a library, one per tool, written from its content entry. The version comes
 * from `latest.version`, so a refreshed entry updates every snippet and no prose types a version.
 * Each form follows the library's own README.
 */
import type { Library, LibraryChannel } from '../content/schemas.ts';
import { REGISTRY_NAMES } from './facts.ts';

/** Where a library can be installed from, by channel type, in the order lists name them. */
export const CHANNEL_NAMES: Readonly<Record<LibraryChannel['type'], string>> = {
  'maven-central': REGISTRY_NAMES['maven-central'],
  'gradle-plugin-portal': REGISTRY_NAMES['gradle-plugin-portal'],
  spm: 'Swift Package Manager',
  npm: REGISTRY_NAMES.npm,
  'pub-dev': REGISTRY_NAMES['pub-dev'],
  pypi: REGISTRY_NAMES.pypi,
};

/** The places a set of libraries is published, each once, in the order of CHANNEL_NAMES. */
export function publishedOn(libraries: readonly Pick<Library, 'channels'>[]): string[] {
  const types = new Set(libraries.flatMap((library) => library.channels.map(({ type }) => type)));
  return Object.entries(CHANNEL_NAMES)
    .filter(([type]) => types.has(type as LibraryChannel['type']))
    .map(([, name]) => name);
}

export interface InstallTab {
  readonly label: string;
  readonly lang: string;
  readonly code: string;
  readonly title?: string;
}

type ChannelOf<T extends LibraryChannel['type']> = Extract<LibraryChannel, { type: T }>;

/** Lines with each note written once, as a comment above the lines it covers. */
function annotated<T extends { note?: string | undefined }>(
  channels: readonly T[],
  comment: string,
  line: (channel: T) => string,
): string {
  const lines: string[] = [];
  let lastNote: string | undefined;
  for (const channel of channels) {
    if (channel.note !== undefined && channel.note !== lastNote) {
      lines.push(`${comment} ${channel.note}`);
    }
    lastNote = channel.note;
    lines.push(line(channel));
  }
  return lines.join('\n');
}

/** The SPM package name: the repository's last path segment, without `.git`. */
function spmPackage(repository: string): string {
  return (
    new URL(repository).pathname
      .split('/')
      .filter(Boolean)
      .at(-1)
      ?.replace(/\.git$/, '') ?? ''
  );
}

/** One tab per kind of channel, in the order the library lists them. */
export function installTabs(library: Library): InstallTab[] {
  const version = library.latest.version;
  const byType = new Map<LibraryChannel['type'], LibraryChannel[]>();
  for (const channel of library.channels) {
    byType.set(channel.type, [...(byType.get(channel.type) ?? []), channel]);
  }

  const tabs: InstallTab[] = [];
  for (const [type, channels] of byType) {
    switch (type) {
      case 'gradle-plugin-portal': {
        const plugins = channels as ChannelOf<'gradle-plugin-portal'>[];
        tabs.push({
          label: 'Gradle plugin',
          lang: 'kotlin',
          title: 'settings.gradle.kts',
          code: `plugins {\n${annotated(plugins, '    //', (plugin) => `    id("${plugin.pluginId}") version "${version}"`)}\n}`,
        });
        break;
      }
      case 'maven-central': {
        const artifacts = channels as ChannelOf<'maven-central'>[];
        tabs.push({
          label: 'Gradle',
          lang: 'kotlin',
          title: 'build.gradle.kts',
          code: annotated(
            artifacts,
            '//',
            (artifact) => `${artifact.configuration}("${artifact.coordinates}:${version}")`,
          ),
        });
        break;
      }
      case 'spm': {
        const products = channels as ChannelOf<'spm'>[];
        const repository = products[0]?.repository ?? '';
        tabs.push({
          label: 'Swift Package Manager',
          lang: 'swift',
          title: 'Package.swift',
          code: [
            `.package(url: "${repository}", from: "${version}")`,
            '',
            annotated(
              products,
              '//',
              (product) =>
                `.product(name: "${product.product}", package: "${spmPackage(product.repository)}")`,
            ),
          ].join('\n'),
        });
        break;
      }
      case 'npm': {
        const packages = channels as ChannelOf<'npm'>[];
        tabs.push({
          label: 'npm',
          lang: 'sh',
          code: annotated(packages, '#', (entry) => `npm install ${entry.package}@${version}`),
        });
        break;
      }
      case 'pypi': {
        const projects = channels as ChannelOf<'pypi'>[];
        tabs.push({
          label: 'pip',
          lang: 'sh',
          code: annotated(projects, '#', (project) => `pip install ${project.project}==${version}`),
        });
        break;
      }
      case 'pub-dev': {
        const packages = channels as ChannelOf<'pub-dev'>[];
        tabs.push({
          label: 'pub.dev',
          lang: 'yaml',
          title: 'pubspec.yaml',
          code: `dependencies:\n${annotated(packages, '  #', (entry) => `  ${entry.package}: ^${version}`)}`,
        });
        break;
      }
    }
  }
  return tabs;
}
