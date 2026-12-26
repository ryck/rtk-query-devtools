import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"

/**
 * When each version of the package was published, for the changelog's dates.
 * Changesets doesn't record them; npm does, to the millisecond. A build fails
 * without them, so production never quietly loses its dates. Dev only warns,
 * to keep working offline.
 */
async function releaseDates(command: string): Promise<Record<string, string>> {
  try {
    const response = await fetch(
      "https://registry.npmjs.org/rtk-query-devtools",
      { signal: AbortSignal.timeout(15_000) }
    )
    if (!response.ok) throw new Error(`npm answered ${response.status}`)
    const { time } = (await response.json()) as {
      time: Record<string, string>
    }
    return time
  } catch (error) {
    if (command === "build") throw error
    console.warn(`The changelog will have no dates: ${String(error)}`)
    return {}
  }
}

export default defineConfig(async ({ command }) => ({
  define: {
    "import.meta.env.RELEASE_DATES": JSON.stringify(
      await releaseDates(command)
    ),
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    // Prerendered to static HTML rather than server-rendered. Every piece of
    // live content here is already behind <ClientOnly> (the store is a browser
    // singleton and the "API" is an in-memory fake), so there is nothing for a
    // server to render. This keeps the deploy a pure static upload with no
    // serverless runtime.
    tanstackStart({ prerender: { enabled: true, crawlLinks: true } }),
    viteReact(),
    tailwindcss(),
  ],
}))
