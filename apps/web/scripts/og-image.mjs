/**
 * Renders `public/og-image.png` from `og-image.html`, and `og-image.gif` and
 * `og-image.mp4`, where the install command types itself out and the board's
 * rows appear. The MP4 is for apps that only animate `og:video`, like
 * Telegram. Needs ffmpeg on PATH.
 *
 * Run after changing the template or the site's brand:
 *   pnpm --filter web run og-image
 *
 * The template's @font-face rules are rewritten to point at the real woff2
 * files the site ships, so the card uses the actual brand typefaces rather
 * than a system fallback. That means the site must be built first. The
 * script fails loudly if the fonts aren't there, rather than silently
 * rendering in Helvetica.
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
const OUT = resolve(HERE, "../public/og-image.png")
const GIF = resolve(HERE, "../public/og-image.gif")
const MP4 = resolve(HERE, "../public/og-image.mp4")
const TEMPLATE = resolve(HERE, "og-image.html")
const RESOLVED = resolve(HERE, "og-image.resolved.html")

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

const html = readFileSync(TEMPLATE, "utf8")
  .replace("FONT_INTER", findFont("inter-latin-wght-normal"))
  .replace("FONT_MONO", findFont("jetbrains-mono-latin-wght-normal"))
writeFileSync(RESOLVED, html)

/**
 * Records the card as GIF and MP4 frames: the finished card first, as X and
 * some other sites show only the first frame, then the command typed out and
 * the rows appearing one by one, each frame held for some seconds.
 */
async function record(page) {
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

  const dir = mkdtempSync(join(tmpdir(), "og-gif-"))
  try {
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
          for (const [i, row] of document.querySelectorAll(".row").entries()) {
            row.style.visibility = i < state.shown ? "" : "hidden"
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
    const concat = [
      "-v",
      "error",
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      input,
    ]
    execFileSync("ffmpeg", [
      ...concat,
      "-vf",
      "split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5",
      "-loop",
      "0",
      GIF,
    ])
    execFileSync("ffmpeg", [
      ...concat,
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
      MP4,
    ])
  } finally {
    rmSync(dir, { recursive: true })
  }
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    // Rendered at 2x so the card stays crisp where platforms upscale it.
    deviceScaleFactor: 2,
  })
  await page.goto(`file://${RESOLVED}`, { waitUntil: "networkidle" })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: OUT,
    clip: { x: 0, y: 0, width: 1200, height: 630 },
  })
  console.log(`Wrote ${OUT}`)

  // At 1x: GIFs get heavy fast, and the 2x PNG is still there for X
  const frames = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  })
  await frames.goto(`file://${RESOLVED}`, { waitUntil: "networkidle" })
  await frames.evaluate(() => document.fonts.ready)
  await record(frames)
  console.log(`Wrote ${GIF} and ${MP4}`)
} finally {
  await browser.close()
  unlinkSync(RESOLVED)
}
