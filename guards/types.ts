/** How serious a finding is. Errors fail the run; warnings are only reported. */
export type Level = 'error' | 'warning';

export interface Finding {
  /** The offending file, relative to the dist directory. */
  readonly file: string;
  readonly level: Level;
  readonly message: string;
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
}

export interface Guard {
  /** Printed as `> Guard :<name>`, camelCase like a Gradle task. */
  readonly name: string;
  readonly description: string;
  run(context: GuardContext): readonly Finding[] | Promise<readonly Finding[]>;
}
