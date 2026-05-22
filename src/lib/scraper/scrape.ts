import OpenAI from "openai"
import type { ScrapedProduct } from "@/types"

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

export interface ScrapedProductResult {
  product: Partial<ScrapedProduct> & { retailer: string }
  missingFields: string[]
  scraperError?: string
}

// Retailers known to be JS SPAs — skip plain fetch, go straight to Puppeteer
const SPA_RETAILERS = [
  "zara.com", "ssense.com", "farfetch.com", "hm.com",
  "stories.com", "weekday.com", "cos.com", "arket.com",
  "monki.com", "bershka.com", "pullandbear.com",
]

function isSpaRetailer(url: string): boolean {
  return SPA_RETAILERS.some(r => url.includes(r))
}

interface StructuredExtractor {
  test: (url: string) => boolean
  extract: (html: string, url: string) => Partial<ScrapedProduct>
}

const EXTRACTORS: StructuredExtractor[] = [
  { test: (url) => url.includes("asos.com"), extract: (html) => extractJsonLd(html) },
  { test: (url) => url.includes("net-a-porter.com"), extract: (html) => extractJsonLd(html) },
  { test: () => true, extract: (html) => extractJsonLd(html) },
]

function extractJsonLd(html: string): Partial<ScrapedProduct> {
  const matches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )
  for (const match of matches) {
    try {
      const data = JSON.parse(match[1] ?? "{}") as Record<string, unknown>
      const product = data["@type"] === "Product" ? data : null
      if (!product) continue
      const offers = product["offers"] as Record<string, unknown> | undefined
      const image = product["image"]
      const imageUrl = Array.isArray(image) ? (image[0] as string) : typeof image === "string" ? image : undefined
      return {
        name: product["name"] as string | undefined,
        brand: (product["brand"] as Record<string, string> | undefined)?.name ?? null,
        price: offers?.price ? parseFloat(String(offers.price)) : null,
        currency: (offers?.priceCurrency as string) ?? "GBP",
        primaryImageUrl: imageUrl,
        imageUrls: Array.isArray(image) ? image.map(String) : imageUrl ? [imageUrl] : [],
        description: product["description"] as string | undefined,
      }
    } catch { continue }
  }
  return {}
}

async function extractWithLlm(visibleText: string, url: string): Promise<Partial<ScrapedProduct>> {
  const retailer = new URL(url).hostname.replace("www.", "")
  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o", max_tokens: 400,
      messages: [
        {
          role: "system",
          content: `Extract clothing product information from webpage text. Return JSON with:
name (string), brand (string|null), price (number|null), currency (string, default GBP),
primaryImageUrl (string|null), colour (string|null), description (string|null).
Return ONLY valid JSON. No markdown.`,
        },
        { role: "user", content: `Retailer: ${retailer}\n\n${visibleText.slice(0, 4000)}` },
      ],
      response_format: { type: "json_object" },
    })
    return JSON.parse(response.choices[0]?.message?.content ?? "{}") as Partial<ScrapedProduct>
  } catch { return {} }
}

function extractVisibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ").trim()
}

function extractOpenGraphImage(html: string): string | null {
  return html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ?? null
}

function extractOpenGraphTitle(html: string): string | null {
  return html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ?? null
}

function nameFromUrl(url: string): string | null {
  try {
    const segment = new URL(url).pathname.split("/").filter(Boolean).pop() ?? ""
    const cleaned = segment.replace(/-p\d+.*$/, "").replace(/[_-]+/g, " ").trim()
    if (cleaned.length < 3) return null
    return cleaned.split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
  } catch { return null }
}

// ─── Puppeteer via local API route ────────────────────────────────────────────
// Puppeteer can't run inside Next.js server actions/Inngest directly (no
// subprocess support in edge runtime). We call our local /api/scrape endpoint
// which runs in a regular Node.js context and can spawn Chromium.

async function scrapeViaPuppeteerApi(url: string): Promise<Partial<ScrapedProduct>> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
  const res = await fetch(`${baseUrl}/api/scrape`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  })
  if (!res.ok) throw new Error(`Puppeteer API returned ${res.status}`)
  return res.json() as Promise<Partial<ScrapedProduct>>
}

// ─── Plain fetch scraper ──────────────────────────────────────────────────────

async function scrapeWithFetch(url: string): Promise<Partial<ScrapedProduct>> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-GB,en;q=0.9",
    },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const html = await response.text()

  let extracted: Partial<ScrapedProduct> = {}
  for (const extractor of EXTRACTORS) {
    if (extractor.test(url)) {
      const result = extractor.extract(html, url)
      if (result.name && result.primaryImageUrl) { extracted = result; break }
    }
  }

  if (!extracted.name || !extracted.primaryImageUrl) {
    const llmResult = await extractWithLlm(extractVisibleText(html), url)
    extracted = { ...llmResult, ...extracted }
  }
  if (!extracted.primaryImageUrl) {
    const ogImage = extractOpenGraphImage(html)
    if (ogImage) { extracted.primaryImageUrl = ogImage; extracted.imageUrls = [ogImage] }
  }
  if (!extracted.name) extracted.name = extractOpenGraphTitle(html) ?? undefined

  return extracted
}

// ─── Main scraper ─────────────────────────────────────────────────────────────

export async function scrapeProductUrl(url: string): Promise<ScrapedProductResult> {
  const retailer = new URL(url).hostname.replace("www.", "")
  let scraperError: string | undefined
  let extracted: Partial<ScrapedProduct> = {}
  let usedPuppeteer = false

  try {
    if (isSpaRetailer(url)) {
      // Known SPA — go straight to Puppeteer
      console.log(`[scraper] SPA detected (${retailer}) — using Puppeteer`)
      extracted = await scrapeViaPuppeteerApi(url)
      usedPuppeteer = true
    } else {
      // Try plain fetch first (fast, no cost)
      extracted = await scrapeWithFetch(url)

      // If still missing key fields, try Puppeteer as fallback
      if (!extracted.name || !extracted.primaryImageUrl) {
        console.log(`[scraper] Fetch incomplete for ${retailer} — falling back to Puppeteer`)
        try {
          const puppeteerResult = await scrapeViaPuppeteerApi(url)
          extracted = {
            ...extracted,
            ...(puppeteerResult.name && { name: puppeteerResult.name }),
            ...(puppeteerResult.brand && { brand: puppeteerResult.brand }),
            ...(puppeteerResult.primaryImageUrl && {
              primaryImageUrl: puppeteerResult.primaryImageUrl,
              imageUrls: (puppeteerResult as { imageUrls?: string[] }).imageUrls,
            }),
            ...(puppeteerResult.price && { price: puppeteerResult.price }),
            ...(puppeteerResult.description && { description: puppeteerResult.description }),
          }
          usedPuppeteer = true
        } catch (e) {
          console.error("[scraper] Puppeteer fallback failed:", e)
        }
      }
    }
  } catch (err) {
    console.error(`[scraper] Primary strategy failed for ${retailer}:`, err)
    // Last resort — try Puppeteer
    try {
      extracted = await scrapeViaPuppeteerApi(url)
      usedPuppeteer = true
    } catch (e2) {
      scraperError = `Could not load this page — the retailer may block automated access. Please fill in the details manually.`
      console.error("[scraper] All strategies failed:", e2)
    }
  }

  // URL-derived name as absolute last resort
  if (!extracted.name) {
    extracted.name = nameFromUrl(url) ?? undefined
    if (!usedPuppeteer && extracted.name) {
      scraperError = `This retailer uses JavaScript to load its pages. Some details were estimated from the URL.`
    }
  }

  const missingFields: string[] = []
  if (!extracted.name) missingFields.push("name")
  if (!extracted.brand) missingFields.push("brand")
  if (!extracted.primaryImageUrl) missingFields.push("image")
  if (!extracted.price) missingFields.push("price")
  if (!extracted.description) missingFields.push("description")

  return {
    product: {
      name: extracted.name,
      brand: extracted.brand ?? null,
      imageUrls: (extracted as { imageUrls?: string[] }).imageUrls ?? (extracted.primaryImageUrl ? [extracted.primaryImageUrl] : []),
      primaryImageUrl: extracted.primaryImageUrl,
      price: extracted.price ?? null,
      currency: extracted.currency ?? "GBP",
      colour: extracted.colour ?? null,
      description: extracted.description ?? null,
      retailer,
    },
    missingFields,
    scraperError,
  }
}
