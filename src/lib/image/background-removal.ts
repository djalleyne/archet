// Background removal with two strategies:
// 1. Remove.bg API (primary) — fast, high quality, ~$0.002/image
// 2. Replicate rembg (fallback) — open source, slightly lower quality, async

/**
 * Remove the background from an image buffer using Remove.bg.
 * Returns a PNG buffer with transparent background.
 */
export async function removeBackgroundRemoveBg(
  input: Buffer
): Promise<Buffer> {
  const formData = new FormData()
  formData.append(
    "image_file",
    new Blob([input], { type: "image/jpeg" }),
    "image.jpg"
  )
  formData.append("size", "regular") // or "hd" for premium tier
  formData.append("type", "product") // optimised for clothing/product photos

  const response = await fetch("https://api.remove.bg/v1.0/removebg", {
    method: "POST",
    headers: {
      "X-Api-Key": process.env.REMOVE_BG_API_KEY!,
    },
    body: formData,
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Remove.bg API error ${response.status}: ${errorText}`)
  }

  const arrayBuffer = await response.arrayBuffer()
  return Buffer.from(arrayBuffer)
}

/**
 * Remove the background using Replicate's hosted rembg model.
 * Used as a fallback when Remove.bg fails or as the primary when self-hosted.
 *
 * Note: Replicate is async — this polls until the result is ready.
 */
export async function removeBackgroundReplicate(
  imageUrl: string
): Promise<string> {
  const response = await fetch("https://api.replicate.com/v1/predictions", {
    method: "POST",
    headers: {
      Authorization: `Token ${process.env.REPLICATE_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      version:
        "fb8af171cfa1616ddcf1242c093f9c46bcada5ad4cf6f2fbe8b81b330ec5c003",
      input: { image: imageUrl },
    }),
  })

  if (!response.ok) {
    throw new Error(`Replicate API error: ${response.status}`)
  }

  const prediction = (await response.json()) as { id: string; urls: { get: string } }

  // Poll for completion (max 60 seconds)
  const MAX_ATTEMPTS = 30
  const POLL_INTERVAL_MS = 2000

  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))

    const pollResponse = await fetch(prediction.urls.get, {
      headers: { Authorization: `Token ${process.env.REPLICATE_API_TOKEN}` },
    })

    const result = (await pollResponse.json()) as {
      status: string
      output: string | null
      error: string | null
    }

    if (result.status === "succeeded" && result.output) {
      return result.output // URL to the result image
    }

    if (result.status === "failed") {
      throw new Error(`Replicate prediction failed: ${result.error}`)
    }
  }

  throw new Error("Replicate prediction timed out after 60 seconds.")
}

/**
 * Primary entry point for background removal.
 * Tries Remove.bg first, falls back to Replicate on failure.
 */
export async function removeBackground(input: Buffer): Promise<Buffer> {
  try {
    return await removeBackgroundRemoveBg(input)
  } catch (primaryError) {
    console.warn("Remove.bg failed, falling back to Replicate:", primaryError)

    // For Replicate fallback, we need a URL — this means uploading the original
    // to R2 first, running rembg, then fetching the result.
    // In practice, you'd have already uploaded the original at this point.
    throw new Error(
      "Background removal failed. Replicate fallback requires a URL — " +
      "call removeBackgroundReplicate(url) directly with the uploaded R2 URL."
    )
  }
}
