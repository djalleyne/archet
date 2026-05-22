import { inngest } from "./client"
import { prisma } from "@/lib/prisma"

// ─── URL Import Pipeline ──────────────────────────────────────────────────────

export const processUrlImport = inngest.createFunction(
  {
    id: "process-url-import",
    name: "Process wardrobe URL import",
    triggers: [{ event: "wardrobe/url.import" }],
    retries: 0, // Don't retry — scraper failures should open the drawer for manual entry
  },
  async ({ event, step }) => {
    const { importId, url, userId } = event.data as {
      importId: string; url: string; userId: string
    }

    // Step 1: Scrape with a hard 45s timeout
    // Never throws — returns partial result with missingFields on failure
    const scrapeResult = await step.run("scrape-product", async () => {
      const { scrapeProductUrl } = await import("@/lib/scraper/scrape")

      // Race scraper against a timeout so Puppeteer can't hang indefinitely
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Scrape timed out after 45s")), 45_000)
      )

      try {
        return await Promise.race([scrapeProductUrl(url), timeout])
      } catch (err) {
        // Return a graceful failure — item will still be created
        const retailer = new URL(url).hostname.replace("www.", "")
        const nameFromUrl = (() => {
          try {
            const segment = new URL(url).pathname.split("/").filter(Boolean).pop() ?? ""
            const cleaned = segment.replace(/-p\d+.*$/, "").replace(/[_-]+/g, " ").trim()
            if (cleaned.length < 3) return null
            return cleaned.split(" ").map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
          } catch { return null }
        })()

        return {
          product: {
            name: nameFromUrl ?? undefined,
            brand: null,
            primaryImageUrl: undefined,
            imageUrls: [],
            price: null,
            currency: "GBP",
            colour: null,
            description: null,
            retailer,
          },
          missingFields: ["name", "brand", "image", "price", "description"].filter(
            f => f !== "name" || !nameFromUrl
          ),
          scraperError: `Could not load this page — the retailer may require JavaScript or block automated access. Please fill in the details manually.`,
        }
      }
    })

    const { product, missingFields, scraperError } = scrapeResult

    // Step 2: Download primary image if we have one
    let imageBase64: string | null = null
    if (product.primaryImageUrl) {
      imageBase64 = await step.run("download-image", async () => {
        try {
          const response = await fetch(product.primaryImageUrl!, { signal: AbortSignal.timeout(15_000) })
          if (!response.ok) return null
          const ab = await response.arrayBuffer()
          return Buffer.from(ab).toString("base64")
        } catch { return null }
      })
    }

    // Step 3: Create item stub with whatever we scraped
    const item = await step.run("create-item", async () => {
      return prisma.clothingItem.create({
        data: {
          userId,
          name: product.name ?? "Unknown item — please edit",
          brand: product.brand ?? null,
          category: "OTHER",
          status: imageBase64 ? "PROCESSING" : "ERROR",
          imageUrl: "",
          sourceUrl: url,
          price: product.price ?? undefined,
          currency: product.currency ?? "GBP",
          retailer: product.retailer,
          metadata: {
            scrapedDescription: product.description ?? "",
            allImageUrls: product.imageUrls ?? [],
            missingFields,
            scraperError: scraperError ?? null,
          },
        },
      })
    })

    await step.run("link-import", async () => {
      await prisma.wardrobeImport.update({
        where: { id: importId },
        data: { clothingItemId: item.id, status: "RUNNING" },
      })
    })

    if (imageBase64) {
      await step.sendEvent("dispatch-image-pipeline", {
        name: "wardrobe/item.uploaded",
        data: {
          itemId: item.id,
          userId,
          originalBuffer: imageBase64,
          hint: {
            brand: product.brand ?? undefined,
            name: product.name ?? undefined,
            description: product.description ?? undefined,
          },
        },
      })
    } else {
      // No image — mark complete so the poller opens the drawer for manual entry
      await step.run("complete-no-image", async () => {
        await prisma.wardrobeImport.update({
          where: { id: importId },
          data: { status: "COMPLETE" },
        })
        // Also mark the item as READY so the drawer opens (not stuck on PROCESSING)
        await prisma.clothingItem.update({
          where: { id: item.id },
          data: { status: "ERROR" }, // ERROR state opens drawer with warning
        })
      })
    }

    return { success: true, itemId: item.id, missingFields }
  }
)

// ─── Image Processing Pipeline ────────────────────────────────────────────────

export const processUploadedItem = inngest.createFunction(
  {
    id: "process-uploaded-item",
    name: "Process uploaded clothing item",
    triggers: [{ event: "wardrobe/item.uploaded" }],
    retries: 1,
  },
  async ({ event, step }) => {
    const { itemId, userId, originalBuffer: originalBase64, hint } = event.data as {
      itemId: string; userId: string; originalBuffer: string
      hint?: { brand?: string; name?: string; description?: string }
    }

    const originalBuffer = Buffer.from(originalBase64, "base64")

    const resized = await step.run("resize-image", async () => {
      const { resizeImage } = await import("@/lib/image/process")
      return resizeImage(originalBuffer)
    })

    const cleanBuffer = await step.run("remove-background", async () => {
      const { removeBackground } = await import("@/lib/image/background-removal")
      return removeBackground(resized.buffer)
    })

    const thumbnail = await step.run("generate-thumbnail", async () => {
      const { generateThumbnail } = await import("@/lib/image/process")
      return generateThumbnail(cleanBuffer)
    })

    const blurhash = await step.run("generate-blurhash", async () => {
      const { generateBlurhash } = await import("@/lib/image/process")
      return generateBlurhash(thumbnail.buffer)
    })

    const uploads = await step.run("upload-to-r2", async () => {
      const { uploadToR2 } = await import("@/lib/image/r2")
      const folder = `users/${userId}/wardrobe`
      const [orig, clean, thumb] = await Promise.all([
        uploadToR2({ buffer: originalBuffer, contentType: "image/webp", folder: `${folder}/originals` }),
        uploadToR2({ buffer: cleanBuffer, contentType: "image/webp", folder: `${folder}/clean` }),
        uploadToR2({ buffer: thumbnail.buffer, contentType: "image/webp", folder: `${folder}/thumbnails` }),
      ])
      return { originalUrl: orig.url, cleanUrl: clean.url, thumbnailUrl: thumb.url }
    })

    await step.run("update-images", async () => {
      await prisma.clothingItem.update({
        where: { id: itemId },
        data: {
          originalImageUrl: uploads.originalUrl,
          imageUrl: uploads.cleanUrl,
          thumbnailUrl: uploads.thumbnailUrl,
          blurhash,
        },
      })
    })

    const tags = await step.run("ai-tagging", async () => {
      const { tagClothingItem } = await import("@/lib/ai/tagging")
      return tagClothingItem(cleanBuffer, hint)
    })

    await step.run("update-tags", async () => {
      const existing = await prisma.clothingItem.findUnique({
        where: { id: itemId }, select: { metadata: true },
      })
      const existingMeta = (existing?.metadata ?? {}) as Record<string, unknown>
      const wasMissing = (existingMeta.missingFields as string[]) ?? []
      const stillMissing = wasMissing.filter(f => {
        if (f === "name" && tags.name) return false
        if (f === "brand" && (hint?.brand ?? tags.brand)) return false
        if (f === "description" && tags.description) return false
        return true
      })

      await prisma.clothingItem.update({
        where: { id: itemId },
        data: {
          name: tags.name,
          brand: hint?.brand ?? tags.brand,
          category: tags.category,
          subcategory: tags.subcategory,
          colours: tags.colours,
          tags: tags.tags,
          seasons: tags.seasons,
          occasions: tags.occasions,
          aiDescription: tags.description,
          status: "READY",
          metadata: {
            ...existingMeta,
            missingFields: stillMissing,
            scraperError: stillMissing.length > 0 ? existingMeta.scraperError : null,
          },
        },
      })
    })

    await step.run("generate-embedding", async () => {
      const { generateClipEmbedding } = await import("@/lib/ai/tagging")
      const embedding = await generateClipEmbedding(uploads.cleanUrl)
      await prisma.$executeRaw`
        UPDATE clothing_items
        SET embedding = ${JSON.stringify(embedding)}::vector
        WHERE id = ${itemId}
      `
    })

    return { success: true, itemId }
  }
)
