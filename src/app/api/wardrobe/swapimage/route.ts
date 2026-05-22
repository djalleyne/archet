import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { prisma } from "@/lib/prisma"
import OpenAI from "openai"

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

async function getUser(request: NextRequest) {
  const token = request.headers.get("authorization")?.slice(7)
  if (!token) return null
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
  const { data: { user } } = await supabase.auth.getUser(token)
  return user
}

function looksLikeNonProduct(url: string): boolean {
  const lower = url.toLowerCase()
  return (
    lower.includes("logo") ||
    lower.includes("icon") ||
    lower.includes("badge") ||
    lower.includes("banner") ||
    lower.includes("placeholder") ||
    lower.includes("sprite") ||
    /[_-](16|32|48|64|96|128|144|192|256)x\1/i.test(url)
  )
}

async function filterProductImages(imageUrls: string[]): Promise<string[]> {
  if (imageUrls.length === 0) return []
  const candidates = imageUrls.filter(url => !looksLikeNonProduct(url))
  if (candidates.length <= 1) return candidates

  const toCheck = candidates.slice(0, 12)

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      max_tokens: 500,
      messages: [{
        role: "user",
        content: `You are reviewing product images for a fashion wardrobe app.
Review these image URLs and return ONLY those that show the actual clothing product being sold.

KEEP: garment on its own (flat lay, ghost mannequin, hanger), garment worn by a model.
REJECT: brand logos, store icons, unrelated products, lifestyle images with no visible garment, size guides, campaign images.

Return ONLY a JSON object with key "urls" containing an array of URLs to keep.
Example: {"urls": ["url1", "url3"]}

URLs:
${toCheck.map((url, i) => `${i + 1}. ${url}`).join("\n")}`,
      }],
      response_format: { type: "json_object" },
    })

    const raw = response.choices[0]?.message?.content ?? "{}"
    const parsed = JSON.parse(raw) as { urls?: string[] }
    const kept = parsed.urls ?? []
    return kept.filter(url => toCheck.includes(url))
  } catch {
    return candidates
  }
}

export async function GET(request: NextRequest) {
  const user = await getUser(request)
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const itemId = new URL(request.url).searchParams.get("itemId")
  if (!itemId) return NextResponse.json({ error: "itemId required" }, { status: 400 })

  const item = await prisma.clothingItem.findFirst({
    where: { id: itemId, userId: user.id },
    select: { id: true, imageUrl: true, metadata: true },
  })
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const meta = item.metadata as Record<string, unknown>
  const allImageUrls = (meta?.allImageUrls as string[]) ?? []

  if (allImageUrls.length === 0) return NextResponse.json({ images: [] })

  const filtered = await filterProductImages(allImageUrls)
  return NextResponse.json({ images: filtered })
}

export async function POST(request: NextRequest) {
  const user = await getUser(request)
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const { itemId, imageUrl } = await request.json() as { itemId: string; imageUrl: string }
  if (!itemId || !imageUrl) {
    return NextResponse.json({ error: "itemId and imageUrl required" }, { status: 400 })
  }

  const existing = await prisma.clothingItem.findFirst({
    where: { id: itemId, userId: user.id },
    select: { id: true },
  })
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const response = await fetch(imageUrl)
  if (!response.ok) return NextResponse.json({ error: "Failed to download image" }, { status: 400 })

  const originalBuffer = Buffer.from(await response.arrayBuffer())

  const { resizeImage, generateThumbnail, generateBlurhash } = await import("@/lib/image/process")
  const { removeBackground } = await import("@/lib/image/background-removal")
  const { uploadToR2 } = await import("@/lib/image/r2")

  const resized = await resizeImage(originalBuffer)
  const cleanBuffer = await removeBackground(resized.buffer)
  const thumbnail = await generateThumbnail(cleanBuffer)
  const blurhash = await generateBlurhash(thumbnail.buffer)

  const folder = `users/${user.id}/wardrobe`
  const [orig, clean, thumb] = await Promise.all([
    uploadToR2({ buffer: originalBuffer, contentType: "image/webp", folder: `${folder}/originals` }),
    uploadToR2({ buffer: cleanBuffer, contentType: "image/webp", folder: `${folder}/clean` }),
    uploadToR2({ buffer: thumbnail.buffer, contentType: "image/webp", folder: `${folder}/thumbnails` }),
  ])

  await prisma.clothingItem.update({
    where: { id: itemId },
    data: {
      originalImageUrl: orig.url,
      imageUrl: clean.url,
      thumbnailUrl: thumb.url,
      blurhash,
    },
  })

  return NextResponse.json({ imageUrl: clean.url, thumbnailUrl: thumb.url })
}
