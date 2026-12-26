/**
 * Renders the site's OG cards into `public/`, one per page, from
 * `og-image.html`:
 *
 * - Each card is a GIF (og:image) and the same frames as an MP4 (og:video),
 *   for apps that only animate `og:video`, like Telegram. The home card also
 *   gets a still `og-image.png`, at 2x.
 * - Most cards type their command out, then show their rows.
 * - The /features card plays the feature clips one after another in the
 *   board, each named on the command line. Record the clips first, with
 *   `pnpm --filter web run feature-clips`.
 *
 * Run after changing the template, the site's brand or the clips:
 *   pnpm --filter web run build && pnpm --filter web run og-image
 *
 * The template's @font-face rules are rewritten to point at the real woff2
 * files the site ships, so the card uses the actual brand typefaces rather
 * than a system fallback. That means the site must be built first. The
 * script fails loudly if the fonts aren't there, rather than silently
 * rendering in Helvetica. Needs ffmpeg on PATH.
 */
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const HERE = dirname(fileURLToPath(import.meta.url))
const ASSETS = resolve(HERE, "../dist/client/assets")
const PUBLIC = resolve(HERE, "../public")
const TEMPLATE = resolve(HERE, "og-image.html")
const RESOLVED = resolve(HERE, "og-image.resolved.html")
const CHANGELOG = resolve(HERE, "../../../packages/core/CHANGELOG.md")
const PAGE_CLIPS = resolve(PUBLIC, "features/dark")
const OG_CLIPS = resolve(HERE, "../node_modules/.cache/og-clips")
const SIZE = { width: 1200, height: 630 }

function findFont(prefix) {
  if (!existsSync(ASSETS)) {
    throw new Error(
      `No build output at ${ASSETS}. Run \`pnpm --filter web run build\` first.`
    )
  }
  // Filenames carry a content hash, so match on the stable prefix.
  const match = readdirSync(ASSETS).find(
    (f) => f.startsWith(prefix) && f.endsWith(".woff2")
  )
  if (!match)
    throw new Error(
      `Could not find a font matching "${prefix}*.woff2" in ${ASSETS}`
    )
  return `file://${ASSETS}/${match}`
}

const template = readFileSync(TEMPLATE, "utf8")
  .replace("FONT_INTER", findFont("inter-latin-wght-normal"))
  .replace("FONT_MONO", findFont("jetbrains-mono-latin-wght-normal"))

/** A board row: a name (HTML), a badge, and a note on the right. */
const row = (name, badge, badgeClass, note) =>
  `<div class="row"><span class="endpoint">${name}</span><span class="badge ${badgeClass}">${badge}</span><span class="subs">${note}</span></div>`

/** The three latest releases, with their kind and npm publish date. */
async function releaseRows() {
  const versions = [
    ...readFileSync(CHANGELOG, "utf8").matchAll(
      /^## (\S+)\n+### (Major|Minor|Patch) Changes/gm
    ),
  ].slice(0, 3)
  const response = await fetch("https://registry.npmjs.org/rtk-query-devtools")
  if (!response.ok) throw new Error(`npm registry: HTTP ${response.status}`)
  const { time } = await response.json()
  return versions
    .map(([, version, kind], index) => {
      const day = time[version]
        ? new Date(time[version]).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
          })
        : "—"
      const latest = index === 0 ? ` <span class="args">latest</span>` : ""
      return row(
        `${version}${latest}`,
        kind.toUpperCase(),
        kind === "Patch" ? "fresh" : "tag",
        day
      )
    })
    .join("\n")
}

/**
 * The /features card's clips, in order, each named on the board's command
 * line while it plays. Clips the page shows come from public/features;
 * the others are recorded only for this card.
 */
const FEATURE_CLIPS = [
  ["queries-clip", "filter by status, search inside data", OG_CLIPS],
  ["simulate-clip", "simulate an error, then restore it", PAGE_CLIPS],
  ["notice-clip", "hear when a refetch fails, and why", PAGE_CLIPS],
  ["timeline-clip", "replay a request, open its query", PAGE_CLIPS],
  ["tags-clip", "see exactly what a tag invalidates", PAGE_CLIPS],
  ["timings-clip", "per-endpoint timings", OG_CLIPS],
  ["environment-clip", "go offline and back, refetch on reconnect", OG_CLIPS],
]
/** The clips' recorded size, from feature-clips.mjs. */
const CLIP_ASPECT = 1264 / 432
/** Played a little faster than recorded, to keep the card short. */
const SPEED = 1.25

const CARDS = [
  {
    file: "og-image",
    still: true,
    title: "RTK Query has a cache.",
    dim: "Now you can actually see it.",
    command: "pnpm add -D rtk-query-devtools",
    rows: [
      row(`getPost<span class="args">(1)</span>`, "FRESH", "fresh", "1 sub"),
      row(`listPosts<span class="args">()</span>`, "FRESH", "fresh", "2 subs"),
      row(
        `listPostsFlaky<span class="args">()</span>`,
        "ERROR",
        "error",
        "1 sub"
      ),
    ].join("\n"),
    url: "rtk-query-devtools.ryck.dev",
  },
  {
    file: "og-features",
    clips: FEATURE_CLIPS,
    // Held first, for sites that show only a GIF's first frame: the poster
    // of the clip that says most at a glance.
    cover: ["simulate-clip", "simulate an error, then restore it", PAGE_CLIPS],
    title: "Every feature, one at a time.",
    dim: "",
    url: "rtk-query-devtools.ryck.dev/features",
  },
  {
    file: "og-changelog",
    title: "What changed, and when.",
    dim: "Every release, and how to upgrade.",
    command: "npm view rtk-query-devtools version",
    rows: await releaseRows(),
    url: "rtk-query-devtools.ryck.dev/changelog",
  },
  {
    file: "og-playground",
    title: "Try it without installing.",
    dim: "RTK and TanStack Query, side by side.",
    command: "open /playground",
    rows: [
      row(`listPosts<span class="args">()</span>`, "FRESH", "fresh", "RTK"),
      row(
        `<span class="args">["</span>posts<span class="args">"]</span>`,
        "FRESH",
        "fresh",
        "TanStack"
      ),
      row(
        `listPostsFlaky<span class="args">()</span>`,
        "ERROR",
        "error",
        "RTK"
      ),
    ].join("\n"),
    url: "rtk-query-devtools.ryck.dev/playground",
  },
]

/** Loads the card into `page`, with `command` on its command line. */
async function load(page, card, command = card.command) {
  writeFileSync(
    RESOLVED,
    template
      .replace("CARD_CLASS", card.clips ? "clipcard" : "")
      .replace("CARD_TITLE", card.title)
      .replace("CARD_DIM", card.dim)
      .replace("CARD_COMMAND", command)
      .replace(
        "CARD_ROWS",
        card.clips ? `<div class="screen" id="screen"></div>` : card.rows
      )
      .replace("CARD_URL", card.url)
  )
  await page.goto(`file://${RESOLVED}`, { waitUntil: "networkidle" })
  await page.evaluate(() => document.fonts.ready)
}

/**
 * The MP4 and GIF encodings, from any ffmpeg input. A clip card's GIF is
 * made from its finished MP4, at `gifFps`: made straight from the joined
 * segments, it dropped the first one.
 */
function encode(input, file, gifFps) {
  const quiet = ["-v", "error", "-y"]
  const mp4 = resolve(PUBLIC, `${file}.mp4`)
  execFileSync("ffmpeg", [
    ...quiet,
    ...input,
    "-fps_mode",
    "cfr",
    "-r",
    "30",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-an",
    mp4,
  ])
  execFileSync("ffmpeg", [
    ...quiet,
    ...(gifFps ? ["-i", mp4] : input),
    "-vf",
    `${gifFps ? `fps=${gifFps},` : ""}split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5`,
    "-loop",
    "0",
    resolve(PUBLIC, `${file}.gif`),
  ])
}

/**
 * Records a typed card: the finished card first, as X and some other sites
 * show only the first frame, then the command typed out and the rows
 * appearing one by one, each frame held for some seconds.
 */
async function recordTyped(page, card, dir) {
  await load(page, card)
  const { command, rows } = await page.evaluate(() => ({
    command: document.getElementById("cmd").textContent,
    rows: document.querySelectorAll(".row").length,
  }))
  const plan = [
    [command.length, rows, 2.5],
    [0, 0, 0.6],
  ]
  for (let typed = 1; typed <= command.length; typed++) {
    plan.push([typed, 0, typed === command.length ? 0.5 : 0.06])
  }
  for (let shown = 1; shown <= rows; shown++) {
    plan.push([command.length, shown, shown === rows ? 0.6 : 0.3])
  }

  const list = []
  // One page draws every frame, so each is set and captured in turn
  /* oxlint-disable no-await-in-loop */
  for (const [index, [typed, shown, seconds]] of plan.entries()) {
    await page.evaluate(
      (state) => {
        document.getElementById("cmd").textContent = state.command.slice(
          0,
          state.typed
        )
        // The cursor waits after the command until the rows start
        document.getElementById("cursor").hidden = state.shown > 0
        // Hidden, not removed, so the board keeps its height
        for (const [i, el] of document.querySelectorAll(".row").entries()) {
          el.style.visibility = i < state.shown ? "" : "hidden"
        }
      },
      { command, typed, shown }
    )
    const file = join(dir, `${index}.png`)
    await page.screenshot({ path: file })
    list.push(`file '${file}'`, `duration ${seconds}`)
  }
  /* oxlint-enable no-await-in-loop */
  // The concat demuxer ignores the last duration unless the file repeats
  list.push(list.at(-2))
  const input = join(dir, "frames.txt")
  writeFileSync(input, list.join("\n"))
  encode(["-f", "concat", "-safe", "0", "-i", input], card.file)
}

/**
 * Records the clip card: each clip played in the board, over the card drawn
 * with that clip's name on the command line, then all of them joined.
 */
async function recordClips(page, card, dir) {
  const segments = []
  const parts = [
    ...(card.cover ? [[...card.cover, true]] : []),
    ...card.clips.map((clip) => [...clip, false]),
  ]
  /* oxlint-disable no-await-in-loop */
  for (const [index, [clip, caption, from, cover]] of parts.entries()) {
    const source = join(from, `${clip}.${cover ? "png" : "mp4"}`)
    if (!existsSync(source)) {
      throw new Error(`No ${source}. Run feature-clips first.`)
    }
    await load(page, card, caption)
    // The screen takes the board's height; its width follows the clips'
    // shape, so they fill it without bars.
    const box = await page.evaluate((aspect) => {
      const screen = document.getElementById("screen")
      const board = screen.parentElement
      const width = Math.round(screen.getBoundingClientRect().height * aspect)
      board.style.width = `${width + 24 + 2}px`
      const r = screen.getBoundingClientRect()
      // Runs in the page, so it can't be shared with the script's scope.
      // oxlint-disable-next-line unicorn/consistent-function-scoping
      const even = (n) => Math.round(n / 2) * 2
      return {
        x: even(r.x),
        y: even(r.y),
        width: even(r.width),
        height: even(r.height),
      }
    }, CLIP_ASPECT)
    const background = join(dir, `bg-${index}.png`)
    await page.screenshot({ path: background })
    const segment = join(dir, `segment-${index}.mp4`)
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-loop",
      "1",
      "-i",
      background,
      ...(cover ? ["-loop", "1", "-t", "2.5"] : []),
      "-i",
      source,
      "-filter_complex",
      `[1:v]setpts=PTS/${SPEED},scale=${box.width}:${box.height}[clip];[0:v][clip]overlay=${box.x}:${box.y}:shortest=1,fps=30,format=yuv420p`,
      "-c:v",
      "libx264",
      "-an",
      segment,
    ])
    segments.push(`file '${segment}'`)
  }
  /* oxlint-enable no-await-in-loop */
  const input = join(dir, "segments.txt")
  writeFileSync(input, segments.join("\n"))
  // At 12fps: the GIF holds every clip, and gets heavy fast. The MP4 keeps 30.
  encode(["-f", "concat", "-safe", "0", "-i", input], card.file, 12)
}

const browser = await chromium.launch()
try {
  // At 1x: GIFs get heavy fast, and the 2x PNG is there for the home card
  const page = await browser.newPage({ viewport: SIZE })
  for (const card of CARDS) {
    const dir = mkdtempSync(join(tmpdir(), "og-card-"))
    try {
      // Sequential on purpose: one page draws every card.
      // eslint-disable-next-line no-await-in-loop
      await (card.clips
        ? recordClips(page, card, dir)
        : recordTyped(page, card, dir))
    } finally {
      rmSync(dir, { recursive: true })
    }
    console.log(`Wrote ${card.file}.gif and ${card.file}.mp4`)
  }

  const still = await browser.newPage({
    viewport: SIZE,
    // Rendered at 2x so the card stays crisp where platforms upscale it.
    deviceScaleFactor: 2,
  })
  for (const card of CARDS.filter((c) => c.still)) {
    // eslint-disable-next-line no-await-in-loop
    await load(still, card)
    // eslint-disable-next-line no-await-in-loop
    await still.screenshot({ path: resolve(PUBLIC, `${card.file}.png`) })
    console.log(`Wrote ${card.file}.png`)
  }
} finally {
  await browser.close()
  if (existsSync(RESOLVED)) unlinkSync(RESOLVED)
}
