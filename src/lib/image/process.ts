import sharp from "sharp"
import { encode } from "blurhash"

// ─── Constants ────────────────────────────────────────────────────────────────

const FULL_MAX_WIDTH = 1200
const FULL_MAX_HEIGHT = 1600
const THUMB_SIZE = 400
const WEBP_QUALITY = 85

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ResizedImage {
  buffer: Buffer
  width: number
  height: number
  contentType: "image/webp"
}

// ─── Processing ───────────────────────────────────────────────────────────────

/**
 * Resize and convert an image to WebP.
 * Preserves aspect ratio. Does not enlarge images smaller than the max.
 */
export async function resizeImage(
  input: Buffer,
  maxWidth = FULL_MAX_WIDTH,
  maxHeight = FULL_MAX_HEIGHT
): Promise<ResizedImage> {
  const result = await sharp(input)
    .resize(maxWidth, maxHeight, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer({ resolveWithObject: true })

  return {
    buffer: result.data,
    width: result.info.width,
    height: result.info.height,
    contentType: "image/webp",
  }
}

/**
 * Generate a 400px thumbnail for wardrobe grid display.
 */
export async function generateThumbnail(input: Buffer): Promise<ResizedImage> {
  const result = await sharp(input)
    .resize(THUMB_SIZE, THUMB_SIZE, {
      fit: "cover",
      position: "attention", // Smart crop: focuses on the most salient region
    })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true })

  return {
    buffer: result.data,
    width: result.info.width,
    height: result.info.height,
    contentType: "image/webp",
  }
}

/**
 * Generate a blurhash string for instant loading placeholders.
 * Returns a compact ~30-char string safe to store in the DB.
 *
 * We use a very small intermediate size (32x32) for speed —
 * blurhash doesn't need high resolution to work.
 */
export async function generateBlurhash(input: Buffer): Promise<string> {
  const { data, info } = await sharp(input)
    .resize(32, 32, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  return encode(
    new Uint8ClampedArray(data),
    info.width,
    info.height,
    4, // componentX — horizontal detail
    3  // componentY — vertical detail
  )
}

/**
 * Extract dominant colours from an image.
 * Returns an array of hex strings, most dominant first.
 */
export async function extractDominantColours(
  input: Buffer,
  count = 5
): Promise<string[]> {
  // Resize to a tiny version for speed, then extract palette via sharp stats
  // For a production-quality palette, consider using `color-thief-node` or
  // a dedicated k-means colour extraction library.
  const { dominant } = await sharp(input)
    .resize(100, 100, { fit: "inside" })
    .stats()

  // Return the single dominant colour for now.
  // TODO: implement k-means clustering for multi-colour palette extraction.
  const { r, g, b } = dominant
  const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`
  return [hex]
}

function toHex(n: number): string {
  return Math.round(n).toString(16).padStart(2, "0")
}

/**
 * Validate that a buffer is a supported image format.
 * Throws if the file is not a valid image.
 */
export async function validateImage(buffer: Buffer): Promise<sharp.Metadata> {
  const metadata = await sharp(buffer).metadata()

  const SUPPORTED = ["jpeg", "jpg", "png", "webp", "avif", "heif"]
  if (!metadata.format || !SUPPORTED.includes(metadata.format)) {
    throw new Error(`Unsupported image format: ${metadata.format}`)
  }

  const MAX_BYTES = 20 * 1024 * 1024 // 20MB
  if (buffer.length > MAX_BYTES) {
    throw new Error("Image exceeds 20MB limit.")
  }

  return metadata
}
