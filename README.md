# shiva-thapa.com.np

Source of [shiva-thapa.com.np](https://shiva-thapa.com.np), the personal site of Shiva Thapa,
Android and Kotlin Multiplatform engineer.

## Stack

- [Astro](https://astro.build) with static output, plain CSS and no client framework.
- Served as static assets by a Cloudflare Worker (`wrangler.jsonc`), with no server code.
- Content is typed YAML validated by Zod schemas (`src/content/schemas.ts`). Every number on
  the site is a fact in `src/content/facts.yaml` with a source and an as-of date.
- Site guards (`guards/`) check the built HTML before anything ships: facts, numbers without a
  source, store links, private material, alt text, headings, outbound links, spelling, motion,
  search metadata, stale numbers, published URLs, the content security policy, page weight and
  valid HTML.
- After the build, `src/integrations/site-files.ts` draws each page's Open Graph card from the
  page itself, writes the sitemap, and writes the content security policy into `_headers` with
  the hash of every inline script and style; they exist in `pnpm build` output, not in
  `pnpm dev`.
- `/_design` is the design-system specimen: type, colour (both themes, every product room),
  space, components and motion. Fonts are self-hosted subsets; see
  [src/assets/fonts/README.md](src/assets/fonts/README.md).

## Requirements

Versions are pinned in one place each and never repeated in docs:

- Node: the version in `.nvmrc`, which CI uses; `engines` in `package.json` sets the minimum
  for local work.
- pnpm: the `packageManager` version in `package.json`. Without a global install, run
  `npx pnpm@<that version> install`.
- Optional: [gitleaks](https://github.com/gitleaks/gitleaks) and
  [actionlint](https://github.com/rhysd/actionlint) (`brew install gitleaks actionlint`); the
  pre-commit hook uses them when they are installed. [lychee](https://lychee.cli.rs) for
  `pnpm links` (`brew install lychee`). CI runs all three.
- For the Linux visual baselines: Docker (Colima or Docker Desktop).
- Only to rebuild the fonts: [uv](https://docs.astral.sh/uv/). The build script pins its own
  Python dependencies.

## Commands

| Command         | What it does                                                        |
| --------------- | ------------------------------------------------------------------- |
| `pnpm install`  | Installs dependencies and the git hooks (lefthook).                 |
| `pnpm dev`      | Starts the dev server.                                              |
| `pnpm build`    | Builds the static site into `dist/`.                                |
| `pnpm preview`  | Serves `dist/` locally through the Worker runtime (`wrangler dev`). |
| `pnpm check`    | Type-checks the project (`astro check`).                            |
| `pnpm lint`     | Runs Stylelint and checks formatting with Prettier.                 |
| `pnpm test`     | Runs the unit tests (Vitest).                                       |
| `pnpm guard`    | Runs the site guards against `dist/`.                               |
| `pnpm test:e2e` | Runs the browser tests (Playwright) against `pnpm preview`.         |
| `pnpm verify`   | All of the above, in order. Run it before every commit you push.    |
| `pnpm links`    | Checks the links inside the site, offline (needs lychee).           |

`pnpm test:e2e` runs four Playwright projects: `chromium` (everything), `reduced-motion` and
`no-javascript` (every page with that setting), and `visual`. Every e2e test fails if the
browser refuses anything under the content security policy.

Visual baselines live in `tests/visual/__screenshots__/<platform>/`, since fonts render
differently on each. After a deliberate design change, update both sets: the macOS one with
`pnpm exec playwright test --project=visual --update-snapshots`, and the Linux one, which CI
checks, with `pnpm test:visual:docker --update-snapshots` (Playwright's own Docker image).

## Privacy and publishing

- Nothing in this repository deploys by itself. `deploy.yml` deploys only once the repository
  variable `DEPLOY_ENABLED` is `true` and the Cloudflare secrets are set.
- Before every commit, the pre-commit hook:
  - refuses secret-bearing files (keystores, signing keys, Firebase configs, `.env` files);
  - scans staged changes with secretlint, and with gitleaks when it is installed;
  - checks staged files and their paths against a private denylist kept outside the
    repository at `~/.config/shiva-site/denylist.txt`, matching phrases the way the CI check
    does: whole words, in any case, with any punctuation or line break between them.
- In CI, the `forbiddenContent` guard checks the built pages against HMAC digests of the same
  denylist (`guards/denylist.hmac.json`), keyed by the `DENYLIST_PEPPER` repository secret, so
  the public repository never holds the names. To add or remove a name, edit the plaintext
  list, then run `node scripts/local/denylist-add.ts --rebuild`: it recomputes every digest
  from the list (also after a new pepper) and prints counts only. The script never takes names
  as arguments.
- Every number on the site comes from a verified fact with a source and an as-of date.
  `node scripts/local/facts-refresh.ts` re-counts the facts that come from private
  repositories, using a map kept at `~/.config/shiva-site/repos.json`; it prints a diff and
  writes nothing.
- Astro collects anonymous usage data unless told not to. Run `pnpm astro telemetry disable`
  once to turn it off. Wrangler's metrics are already off in `wrangler.jsonc`.

## Licence

The code is MIT-licensed ([LICENSE](LICENSE)). The content (writing, images, case studies) is
copyright Shiva Thapa, all rights reserved ([LICENSE-CONTENT](LICENSE-CONTENT)).
