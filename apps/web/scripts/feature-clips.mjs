/**
 * Records the short clips used on /features, by driving the real demo app,
 * as feature-shots.mjs does for the stills.
 *
 *   pnpm --filter demo run dev          # in one terminal
 *   pnpm --filter web run feature-clips # in another
 *
 * Each clip is recorded in its own browser context, cropped to the panel and
 * encoded as an MP4 with a PNG poster, into `public/features/{dark,light}/`.
 * Clips marked `ogOnly` are only for the /features OG card (og-image.mjs), so
 * they're recorded dark only, into node_modules/.cache/og-clips. Needs ffmpeg
 * on PATH.
 *
 * Playwright's recordings don't show the mouse, so a cursor is drawn into the
 * page, and every click glides to its target first: otherwise a clip is just
 * things changing for no visible reason.
 */
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, "../public/features")
const OG_OUT = resolve(HERE, "../node_modules/.cache/og-clips")
const APP = process.env.DEMO_URL ?? "http://localhost:5173/"
const PANEL = "#plugin-container-rtk-query-devtools"
const VIEWPORT = { width: 1280, height: 900 }
/** Rounds down to even, as H.264 needs even dimensions. */
const even = (n) => Math.floor(n / 2) * 2

/** Draws a cursor that follows the mouse, and a ring where it clicks. */
function drawCursor() {
  // Playwright sends this function's source into the page, so everything it
  // uses has to be inside it.
  // oxlint-disable-next-line unicorn/consistent-function-scoping
  const install = () => {
    const cursor = document.createElement("div")
    cursor.style.cssText =
      "position:fixed;z-index:2147483647;pointer-events:none;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:rgba(245,158,11,.9);box-shadow:0 0 0 2px rgba(255,255,255,.9),0 1px 6px rgba(0,0,0,.4);left:-20px;top:-20px"
    document.body.append(cursor)
    addEventListener(
      "mousemove",
      (e) => {
        cursor.style.left = `${e.clientX}px`
        cursor.style.top = `${e.clientY}px`
      },
      true
    )
    addEventListener(
      "mousedown",
      (e) => {
        const ring = document.createElement("div")
        ring.style.cssText = `position:fixed;z-index:2147483646;pointer-events:none;left:${e.clientX}px;top:${e.clientY}px;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid rgba(245,158,11,.9);transition:transform .45s ease-out,opacity .45s ease-out`
        document.body.append(ring)
        requestAnimationFrame(() => {
          ring.style.transform = "scale(1.6)"
          ring.style.opacity = "0"
        })
        setTimeout(() => ring.remove(), 500)
      },
      true
    )
  }
  if (document.body) install()
  else addEventListener("DOMContentLoaded", install)
}

/** Opens the panel tall on load, as feature-shots.mjs does. */
function seedShell(mode) {
  localStorage.setItem(
    "tanstack_devtools_state",
    JSON.stringify({
      activeTab: "plugins",
      height: 560,
      layout: {
        kind: "group",
        id: "g0",
        tabs: ["rtk-query-devtools"],
        active: 0,
      },
      persistOpen: true,
    })
  )
  localStorage.setItem(
    "tanstack_devtools_settings",
    JSON.stringify({
      defaultOpen: true,
      hideUntilHover: false,
      position: "bottom-right",
      triggerMode: "fixed",
      panelLocation: "bottom",
      openHotkey: ["Control", "~"],
      inspectHotkey: ["Shift", "Alt", "CtrlOrMeta"],
      requireUrlFlag: false,
      urlFlag: "tanstack-devtools",
      theme: mode,
      sourceAction: "ide-warp",
      triggerHidden: true,
      plugins: [
        { name: "RTK Query", id: "rtk-query-devtools", defaultOpen: true },
      ],
    })
  )
}

const browser = await chromium.launch()

/**
 * Records one clip: `setup` runs off camera (it's trimmed away), `act` is
 * what the clip shows.
 */
async function record(theme, name, { setup, act, ogOnly }) {
  const videoDir = mkdtempSync(join(tmpdir(), "rtkq-clip-"))
  const context = await browser.newContext({
    viewport: VIEWPORT,
    colorScheme: theme,
    // At 1x: Playwright records CSS pixels, so a 2x page only fills a
    // corner of a 2x recording.
    recordVideo: { dir: videoDir, size: VIEWPORT },
  })
  await context.addInitScript(seedShell, theme)
  await context.addInitScript(drawCursor)
  const page = await context.newPage()
  const startedAt = Date.now()
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e)))

  const panel = page.locator(PANEL)
  // When the poster is taken, in seconds into the recording. By default the
  // clip's end; a clip whose end isn't its point marks a moment instead.
  let posterAt
  /** Glides to the element's centre, pauses, clicks. */
  const click = async (locator) => {
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    if (!box) throw new Error(`${name}: nothing to click`)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: 25,
    })
    await page.waitForTimeout(250)
    await page.mouse.down()
    await page.mouse.up()
  }
  const helpers = {
    page,
    panel,
    click,
    tab: (label) =>
      page.getByRole("tab", { name: new RegExp(`^${label}`) }).first(),
    demoTab: (label) => page.getByRole("tab", { name: label, exact: true }),
    /** Visits demo tabs off camera, so the cache has a mix of entries. */
    seed: async (...labels) => {
      for (const label of labels) {
        // Sequential on purpose: each tab's queries settle before the next.
        // eslint-disable-next-line no-await-in-loop
        await page.getByRole("tab", { name: label, exact: true }).click()
        // eslint-disable-next-line no-await-in-loop
        await page.waitForTimeout(700)
      }
    },
    row: (text) =>
      panel.locator('div[role="button"]').filter({ hasText: text }).first(),
    wait: (ms) => page.waitForTimeout(ms),
    poster: () => {
      posterAt = (Date.now() - startedAt) / 1000
    },
  }

  await page.goto(APP, { waitUntil: "networkidle" })
  await page.waitForTimeout(800)
  await setup(helpers)
  // Park the cursor mid-panel, so the first move doesn't start off screen.
  const box = await panel.boundingBox()
  if (!box) throw new Error(`${name}: panel not found`)
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6)
  await page.waitForTimeout(400)

  const from = (Date.now() - startedAt) / 1000
  await act(helpers)
  await page.waitForTimeout(900)
  const to = (Date.now() - startedAt) / 1000

  const video = page.video()
  await context.close()
  const raw = await video.path()

  const outDir = ogOnly ? OG_OUT : `${OUT}/${theme}`
  mkdirSync(outDir, { recursive: true })
  const crop = `crop=${even(box.width)}:${even(box.height)}:${even(box.x)}:${even(box.y)}`
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-ss",
      String(from),
      "-to",
      String(to),
      "-i",
      raw,
      "-vf",
      `${crop},fps=30`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "24",
      "-preset",
      "slow",
      "-movflags",
      "+faststart",
      "-an",
      `${outDir}/${name}.mp4`,
    ],
    { stdio: "inherit" }
  )
  // The poster stands in for the clip until it plays, and is all a
  // reduced-motion reader sees until they play it, so it should read as a
  // screenshot of the feature.
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      ...(posterAt === undefined
        ? ["-sseof", "-0.2"]
        : ["-ss", String(Math.max(0, posterAt - from))]),
      "-i",
      `${outDir}/${name}.mp4`,
      "-frames:v",
      "1",
      "-update",
      "1",
      `${outDir}/${name}.png`,
    ],
    { stdio: "inherit" }
  )
  rmSync(videoDir, { recursive: true, force: true })
  console.log(
    `  ✓ ${theme}/${name} (${(to - from).toFixed(1)}s, ${even(box.width)}×${even(box.height)})${errors.length ? ` PAGE ERRORS: ${errors}` : ""}`
  )
}

const CLIPS = {
  // Filters by status, then finds entries by what their data holds.
  "queries-clip": {
    ogOnly: true,
    setup: async ({ click, seed, tab }) => {
      await seed("Flaky", "Polling", "Users", "Posts")
      await click(tab("Queries"))
    },
    act: async ({ click, page, panel, wait }) => {
      await click(panel.getByRole("button", { name: /^Error \d+$/ }))
      await wait(1200)
      await click(panel.getByRole("button", { name: /^Error \d+$/ }))
      await wait(500)
      await click(panel.getByRole("button", { name: "Search scope: Key" }))
      await click(panel.getByPlaceholder("Search data or error…"))
      await page.keyboard.type("post #2", { delay: 110 })
      await wait(1400)
    },
  },
  // Fails a query, then brings it back.
  "simulate-clip": {
    setup: async ({ click, tab }) => {
      await click(tab("Queries"))
    },
    act: async ({ click, panel, row, wait, poster }) => {
      await click(row("listPosts()"))
      await wait(700)
      await click(panel.getByRole("button", { name: "Simulate error" }))
      await wait(1300)
      poster()
      await wait(300)
      await click(panel.getByRole("button", { name: "Restore", exact: true }))
      await wait(1200)
    },
  },
  // A refetch of the flaky endpoint fails, and the notice says why.
  "notice-clip": {
    setup: async ({ click, demoTab, tab, wait }) => {
      await click(demoTab("Flaky"))
      await wait(900)
      await click(tab("Queries"))
    },
    act: async ({ click, panel, row, wait, poster }) => {
      await click(row("listPostsFlaky"))
      await wait(700)
      await click(panel.getByRole("button", { name: "Refetch" }))
      await wait(1200)
      // Before the cursor wanders off the notice.
      poster()
      await wait(1000)
    },
  },
  // Replays a request, then jumps to the query it filled.
  "timeline-clip": {
    setup: async ({ click, tab }) => {
      await click(tab("Timeline"))
    },
    act: async ({ click, panel, row, wait, poster }) => {
      await click(row("listPosts"))
      await wait(700)
      poster()
      await click(panel.getByRole("button", { name: "Replay" }))
      await wait(1300)
      await click(panel.getByRole("button", { name: "Query", exact: true }))
      await wait(1300)
    },
  },
  // Expands a tag type, and follows a tag to the query it invalidates.
  "tags-clip": {
    setup: async ({ click, tab }) => {
      await click(tab("Tags"))
    },
    act: async ({ click, panel, wait, poster }) => {
      await click(panel.getByRole("button", { name: /\bPost \d+ ids/ }))
      await wait(1100)
      poster()
      await click(
        panel
          .getByRole("group", { name: "Post:LIST" })
          .getByRole("button")
          .first()
      )
      await wait(1300)
    },
  },
  // Per-endpoint timings, from the timeline.
  "timings-clip": {
    ogOnly: true,
    setup: async ({ click, seed, tab }) => {
      await seed("Flaky", "Users", "Posts")
      await click(tab("Timeline"))
    },
    act: async ({ click, panel, wait }) => {
      await click(panel.getByRole("button", { name: /Timings/ }))
      await wait(2000)
    },
  },
  // Offline, then back online, which refetches: RTK Query's own actions.
  "environment-clip": {
    ogOnly: true,
    setup: async ({ click, tab }) => {
      await click(tab("Queries"))
    },
    act: async ({ click, panel, wait }) => {
      await click(panel.getByRole("button", { name: "Online", exact: true }))
      await wait(1200)
      await click(panel.getByRole("button", { name: "Offline", exact: true }))
      await wait(1400)
    },
  },
}

const only = process.argv.slice(2)
for (const theme of ["dark", "light"]) {
  console.log(`\n=== ${theme} ===`)
  for (const [name, clip] of Object.entries(CLIPS)) {
    if (only.length && !only.includes(name)) continue
    if (clip.ogOnly && theme !== "dark") continue
    // Sequential on purpose: every clip drives the same demo server.
    // eslint-disable-next-line no-await-in-loop
    await record(theme, name, clip)
  }
}
await browser.close()
