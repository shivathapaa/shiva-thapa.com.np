import type { SiteContent } from './lib/content.ts';

/** How serious a finding is. Errors fail the run; warnings are only reported. */
export type Level = 'error' | 'warning';

export interface Finding {
  /** The offending file: relative to the dist directory, or to the project for source files. */
  readonly file: string;
  readonly level: Level;
  readonly message: string;
  /** Where `file` lives. Defaults to `dist`. */
  readonly origin?: 'dist' | 'source';
}

/** One built HTML page. */
export interface Page {
  /** Path relative to the dist directory, for example `writing/foo.html`. */
  readonly file: string;
  /** The URL path the page is served at, for example `/writing/foo`. */
  readonly route: string;
  readonly html: string;
}

export interface GuardContext {
  readonly distDir: string;
  readonly pages: readonly Page[];
  /** The validated YAML content (guards/lib/content.ts). */
  readonly content: SiteContent;
}

export interface Guard {
  /** Printed as `> Guard :<name>`, camelCase like a Gradle task. */
  readonly name: string;
  readonly description: string;
  run(context: GuardContext): readonly Finding[] | Promise<readonly Finding[]>;
}
