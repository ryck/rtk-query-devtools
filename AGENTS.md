# Agents guidelines

RTK Query panel for TanStack Devtools, published to npm as `rtk-query-devtools`, with its site
at https://rtk-query-devtools.ryck.dev.

- pnpm + turbo monorepo:
  - `packages/core` is the published package.
  - `packages/demo-api` is the in-memory fake backend.
  - `apps/demo` is the Vite app Playwright drives, on port 5173.
  - `apps/web` is the site and playground: TanStack Start, prerendered.
- Before committing: `pnpm lint && pnpm format && pnpm typecheck && pnpm test:ci && pnpm build && pnpm test:e2e`. Lefthook runs lint, format and typecheck on pre-commit.
- `pnpm test:e2e` runs against the **built** `packages/core`: run `pnpm build` after changing the panel, or e2e tests the old one.
- `pnpm dev:web` serves https://rtk-query-devtools.localhost through portless, not a port. If it says the name is already registered, the owner's server is running: use it, don't force a second one.
- The panel depends on RTK Query internals: action types, the `executeQuery` thunk, `meta.seq`, `pendingRequestIds`. The couplings are written up at the top of `packages/core/src/simulation.ts` and `registry.ts`. Test against a real `configureStore` + `createApi` store, never hand-written state.
- User-facing changes need a changeset (`pnpm changeset`), and the docs:
  - `packages/core/README.md`, which npm shows: "What's in the panel" and the comparison table, which the root README repeats.
  - The `/features` page, `apps/web/src/routes/features.tsx`.
  - `TODO.md` for roadmap status.
- Use [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`, `chore:`).
- Commits and PRs are authored by the owner alone: no `Co-Authored-By` trailers and no "Generated with" lines, whatever tool defaults say.

## Site media

Everything on the site that shows the panel is captured from the real demo, never mocked up.
Regenerate it after a visible change to the panel, in this order. Start the demo first with
`pnpm dev:demo`, and build first with `pnpm build`.

1. `pnpm --filter web run feature-shots`: the `/features` stills, light and dark, into
   `apps/web/public/features/{light,dark}/*.png`.
2. `pnpm --filter web run feature-clips [name…]`: the `/features` clips (`*-clip.mp4`, each
   with a `.png` poster).
   - Clips marked `ogOnly` are recorded dark only, into `apps/web/node_modules/.cache/og-clips`, for the OG card.
   - Playwright records at 1x: a 2x page only fills a corner of a 2x recording.
   - The recordings have no mouse, so the script draws a cursor, and each click glides to its target.
3. `pnpm --filter web run build && pnpm --filter web run og-image`: one OG card per page, from
   `apps/web/scripts/og-image.html`, as a GIF (`og:image`) and an MP4 (`og:video`). The
   home card also gets a 2x PNG.
   - Every card opens on a finished still, because X shows only a GIF's first frame.
   - The `/features` card plays the clips, so record them first.
   - The fonts come from the site's build output.
   - Pages pick their card with `ogCard()` from `apps/web/src/lib/og-card.ts`.

The scripts need ffmpeg (Homebrew's has no WebP encoder, so posters are PNG). Look at a few
frames before committing.

## Releasing

1. Merging to `main` with a changeset opens a "Version Packages" PR; changesets/action
   keeps it up to date.
2. Merging that PR runs `scripts/publish.sh`. It doesn't use `changeset publish`, whose
   `pnpm publish` reported success for 0.6.0 without uploading anything. The script:
   - publishes with npm, through npm trusted publishing (GitHub OIDC, no token);
   - checks the registry until the version shows up, which can take minutes;
   - tags the release and reports the tag in `$CHANGESETS_OUTPUT`, so the action pushes it
     and creates the GitHub release.
3. Confirm the new version is on npm with provenance (`npm view rtk-query-devtools`).
   Versions are never edited by hand.

## Base UI

This project uses Base UI. Its documentation can be found at https://base-ui.com/llms.txt.
Base UI components do not have the same API as Radix UI; this includes props, data attributes, or components.
There is no asChild prop on any component; instead, the render prop is used. Read Base UI's composition guide for details on how to use render: https://base-ui.com/react/handbook/composition.md.
Always consult the Base UI llms.txt doc before building components with Base UI to ensure the correct patterns are being used.

## Style

oxlint and oxfmt at the repo root, one pass over everything. No ESLint, no Prettier, no
`prettier-plugin-tailwindcss` — oxfmt sorts Tailwind classes natively.

Formatting is **no semicolons, double quotes, 2-space indent, 80 columns, ES5 trailing
commas**. Run `pnpm lint:fix` and `pnpm format`.

When a lint rule is switched off, say why in a comment above it.

## Sibling project

`shadcn-familytree` shares this project's palette, fonts, header/footer patterns, lint and
format configs, and Base UI + TanStack Start stack. Changes to shared conventions —
`apps/web/src/styles.css` tokens, `.oxfmtrc.json`, `.oxlintrc.json`, `site-header.tsx` /
`site-footer.tsx` / `lib/link.ts` — should land in both so they keep reading as one family.

Note the palettes are intentionally identical: the brand tokens in `@theme` here and in
`packages/ui/src/styles/globals.css` there are the same values.

## Shell environment

The owner's interactive zsh, which agents often run in, is not a stock shell. Expect these:

- `noclobber` is on (the dotfiles `home/.zshrc`): `>` refuses to overwrite an existing file, and `>>` refuses to create a missing one. Use `>|` to overwrite on purpose, and `>>|` to append to a file that may not exist yet.
- `rm`, `cp` and `mv` are aliased to `-i` (oh-my-zsh `common-aliases`): they ask before deleting or overwriting, and without a TTY they skip the file. Use `command rm`, `command cp`, `command mv` (or `-f`) when you mean it.
- `ls` is `eza` (icons, header, git column), `cat` is `bat` (`BAT_STYLE=full`), `top` is `btop` and `grep` adds `--color` (the dotfiles `lib/tools.zsh`). Use `command ls` / `command cat` when output is parsed or must be plain.
- `cd` is zoxide's `z`: an unknown path can jump to a frecent match instead of failing. Use `builtin cd` when the exact path matters.
- Global aliases from `common-aliases` expand anywhere in a line: bare `H`, `T`, `G`, `L`, `NE`, `NUL` become `| head`, `| tail`, `| grep`, `| less`, `2> /dev/null`, `> /dev/null 2>&1`. Avoid them as bare arguments.
- `MANPAGER` is `bat` and git's pager is `delta`: pass `git --no-pager` (or `GIT_PAGER=cat`) for plain output. `git pull` rebases and `git push` sets the upstream.
