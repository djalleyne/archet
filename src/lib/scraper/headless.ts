import puppeteer from "puppeteer"
import type { ScrapedProduct } from "@/types"

// Launches a headless browser, fully renders the page (executes JS),
// then extracts product data from the rendered DOM.
// This handles SPAs like Zara, SSENSE, Farfetch etc.

export interface HeadlessScrapeResult {
  name?: string
  brand?: string | null
  price?: number | null
  currency?: string
  description?: string | null
  primaryImageUrl?: string
  imageUrls?: string[]
}

export async function scrapeWithPuppeteer(url: string): Promise<HeadlessScrapeResult> {
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-accelerated-2d-canvas",
      "--no-first-run",
      "--no-zygote",
      "--disable-gpu",
    ],
  })

  try {
    const page = await browser.newPage()

    // Realistic viewport + user agent
    await page.setViewport({ width: 1280, height: 900 })
    await page.setUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    )

    // Block images/fonts/media to speed up load — we only need the DOM + JS
    await page.setRequestInterception(true)
    page.on("request", (req) => {
      const type = req.resourceType()
      if (["font", "media", "stylesheet"].includes(type)) {
        req.abort()
      } else {
        req.continue()
      }
    })

    // Navigate and wait for network to settle
    await page.goto(url, { waitUntil: "networkidle2", timeout: 30000 })

    // Give any deferred JS a moment to render content
    await new Promise(r => setTimeout(r, 2000))

    // Extract everything we need from the rendered DOM
    const result = await page.evaluate(() => {
      // ── 1. JSON-LD structured data (best source) ──────────────────────────
      const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
      for (const script of scripts) {
        try {
          const data = JSON.parse(script.textContent ?? "") as Record<string, unknown>
          if (data["@type"] === "Product") {
            const offers = data["offers"] as Record<string, unknown> | undefined
            const image = data["image"]
            const imageUrls = Array.isArray(image) ? image.map(String) : image ? [String(image)] : []
            return {
              name: data["name"] as string | undefined,
              brand: (data["brand"] as Record<string, string> | undefined)?.name ?? null,
              price: offers?.price ? parseFloat(String(offers.price)) : null,
              currency: (offers?.priceCurrency as string) ?? "GBP",
              description: data["description"] as string | undefined,
              primaryImageUrl: imageUrls[0],
              imageUrls,
            }
          }
        } catch { continue }
      }

      // ── 2. Open Graph tags ────────────────────────────────────────────────
      function og(property: string): string | undefined {
        return (document.querySelector(`meta[property="${property}"]`) as HTMLMetaElement)?.content
      }

      const ogTitle = og("og:title")
      const ogImage = og("og:image")
      const ogDescription = og("og:description")

      // ── 3. Zara-specific selectors ────────────────────────────────────────
      // These match Zara's rendered DOM structure
      const zaraName = document.querySelector(".product-detail-info__header-name")?.textContent?.trim()
      const zaraBrand = "Zara"
      const zaraPrice = document.querySelector(".money-amount__main")?.textContent?.trim()
      const zaraImages = Array.from(
        document.querySelectorAll(".media-image__image, .product-media-image img")
      )
        .map(img => (img as HTMLImageElement).src)
        .filter(src => src && src.startsWith("http") && !src.includes("placeholder"))

      // ── 4. Generic product page selectors ────────────────────────────────
      const genericName =
        document.querySelector('[data-testid="product-name"]')?.textContent?.trim() ??
        document.querySelector(".product-name, .product-title, h1.title")?.textContent?.trim()

      const genericImages = Array.from(
        document.querySelectorAll('img[src*="product"], img[src*="item"], .product img, [class*="product-image"] img, [class*="productImage"] img')
      )
        .map(img => (img as HTMLImageElement).src)
        .filter(src => src && src.startsWith("http") && src.length > 20)
        .slice(0, 10)

      // ── Merge results with priority ───────────────────────────────────────
      const name = zaraName ?? genericName ?? ogTitle
      const imageUrls = zaraImages.length > 0 ? zaraImages : genericImages.length > 0 ? genericImages : ogImage ? [ogImage] : []
      const priceText = zaraPrice?.replace(/[^0-9.]/g, "")
      const price = priceText ? parseFloat(priceText) : null

      return {
        name,
        brand: zaraImages.length > 0 ? zaraBrand : null,
        price,
        currency: "GBP",
        description: ogDescription,
        primaryImageUrl: imageUrls[0],
        imageUrls,
      }
    })

    return result as HeadlessScrapeResult
  } finally {
    await browser.close()
  }
}
