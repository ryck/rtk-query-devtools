import { expect, test } from "@playwright/test"
import {
  entryRow,
  entryStatus,
  gotoApp,
  openDevtoolsShell,
  switchTab,
} from "./helpers"

const PANEL = "#plugin-container-rtk-query-devtools"

test("a query can be shown as failed, then restored", async ({ page }) => {
  await gotoApp(page)
  await openDevtoolsShell(page)
  const panel = page.locator(PANEL)
  await switchTab(page, "Queries")

  await entryRow(page, "listPosts").first().click()
  await panel.getByRole("button", { name: "Simulate error" }).click()

  await expect(entryStatus(page, "listPosts", "Error").first()).toBeVisible()
  await expect(
    entryRow(page, "listPosts")
      .first()
      .getByLabel(/^Simulated error/)
  ).toBeVisible()

  await panel.getByRole("button", { name: "Restore", exact: true }).click()

  await expect(entryStatus(page, "listPosts", "Fresh").first()).toBeVisible()
  await expect(
    entryRow(page, "listPosts")
      .first()
      .getByLabel(/^Simulated/)
  ).toBeHidden()
})

test("a query can be held in loading, then restored", async ({ page }) => {
  await gotoApp(page)
  await openDevtoolsShell(page)
  const panel = page.locator(PANEL)
  await switchTab(page, "Queries")

  await entryRow(page, "listPosts").first().click()
  await panel.getByRole("button", { name: "Simulate loading" }).click()
  await expect(entryStatus(page, "listPosts", "Fetching").first()).toBeVisible()

  // Held, not just slow: it's still loading a moment later.
  await page.waitForTimeout(1000)
  await expect(entryStatus(page, "listPosts", "Fetching").first()).toBeVisible()

  await panel.getByRole("button", { name: "Restore", exact: true }).click()
  await expect(entryStatus(page, "listPosts", "Fresh").first()).toBeVisible()
})

test("a refetch that fails says so", async ({ page }) => {
  await gotoApp(page)
  // The flaky endpoint fails twice, then succeeds, so the first refetch after
  // its initial load fails too.
  await page.getByRole("tab", { name: "Flaky", exact: true }).click()
  await openDevtoolsShell(page)
  const panel = page.locator(PANEL)
  await switchTab(page, "Queries")
  await expect(
    entryStatus(page, "listPostsFlaky", "Error").first()
  ).toBeVisible()

  await entryRow(page, "listPostsFlaky").first().click()
  await panel.getByRole("button", { name: "Refetch" }).click()

  const notice = panel.getByRole("alert")
  await expect(notice).toContainText("Refetch of listPostsFlaky failed")
  await expect(notice).toContainText("HTTP 503")
})

test("a timeline request can be replayed, and opens its query", async ({
  page,
}) => {
  await gotoApp(page)
  await openDevtoolsShell(page)
  const panel = page.locator(PANEL)
  await switchTab(page, "Timeline")

  const rows = page.locator('div[role="button"]').filter({
    hasText: "listPosts",
  })
  const before = await rows.count()
  await rows.first().click()
  await panel.getByRole("button", { name: "Replay" }).click()
  await expect.poll(() => rows.count()).toBeGreaterThan(before)

  await panel.getByRole("button", { name: "Query", exact: true }).click()
  await expect(page.getByRole("tab", { name: /^Queries/ })).toHaveAttribute(
    "aria-selected",
    "true"
  )
  await expect(entryRow(page, "listPosts").first()).toHaveAttribute(
    "aria-expanded",
    "true"
  )
})

test("a tag lists exactly what invalidating it would hit", async ({ page }) => {
  await gotoApp(page)
  await openDevtoolsShell(page)
  const panel = page.locator(PANEL)
  await switchTab(page, "Tags")

  await panel
    .getByRole("button", { name: /\bPost \d+ ids/ })
    .first()
    .click()
  await expect(panel.getByText("id: LIST")).toBeVisible()

  const listRow = panel.getByRole("group", { name: "Post:LIST" })
  await expect(listRow.getByRole("button")).toHaveCount(2)
  await listRow.getByRole("button", { name: "listPosts(undefined)" }).click()

  await expect(page.getByRole("tab", { name: /^Queries/ })).toHaveAttribute(
    "aria-selected",
    "true"
  )
})
