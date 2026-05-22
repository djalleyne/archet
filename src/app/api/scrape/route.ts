import { NextRequest, NextResponse } from "next/server"

// Only available in development — production uses Browserless (Option 1)
export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not available in production" }, { status: 403 })
  }

  const { url } = await request.json() as { url: string }
  if (!url) return NextResponse.json({ error: "url required" }, { status: 400 })

  try {
    const { scrapeWithPuppeteer } = await import("@/lib/scraper/headless")
    const result = await scrapeWithPuppeteer(url)
    return NextResponse.json(result)
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Scrape failed" },
      { status: 500 }
    )
  }
}
