import OpenAI from "openai"
import { z } from "zod"
import sharp from "sharp"
import type { AiTaggingResult } from "@/types"
import { ClothingCategory, Season, Occasion } from "@prisma/client"

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

const aiTaggingSchema = z.object({
  name: z.string().default("Unknown Item"),
  brand: z.string().nullable().optional().default(null),
  category: z.nativeEnum(ClothingCategory).default("OTHER"),
  subcategory: z.string().nullable().optional().default(null),
  colours: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  seasons: z.array(z.nativeEnum(Season)).default([]),
  occasions: z.array(z.nativeEnum(Occasion)).default([]),
  description: z.string().optional().default(""),
})

const SYSTEM_PROMPT = `You are a fashion expert and wardrobe cataloguing assistant.
Analyse the clothing item in the image and return structured JSON metadata.

Categories (pick exactly one):
TOP, BOTTOM, DRESS, OUTERWEAR, SHOES, ACCESSORY, BAG, SWIMWEAR, ACTIVEWEAR, UNDERWEAR, OTHER

Seasons: SPRING, SUMMER, AUTUMN, WINTER (can be multiple)
Occasions: CASUAL, WORK, FORMAL, SPORT, EVENING, TRAVEL (can be multiple)

For name: Title Case every word. Include the brand name first if visible (e.g. label, logo, tag in image). Examples: "Beams Striped Rugby Shirt", "APC City Mac Trench Coat", "Striped Knit Rugby Shirt".

For brand: Look carefully for any visible brand label, logo, or tag in the image. Return the brand name if found, otherwise null. Do not guess.

For subcategory: Return the specific garment type using Title Case, matching one of these common terms where possible:
T-shirt, Shirt, Polo shirt, Sweatshirt, Hoodie, Knitwear, Rugby shirt, Flannel shirt, Longsleeve, Blouse, Cardigan,
Jeans, Trousers, Chinos, Shorts, Cargo trousers, Sweatpants, Joggers, Wide-leg trousers,
Trench coat, Overcoat, Wool coat, Puffer jacket, Bomber jacket, Denim jacket, Leather jacket, Blazer, Parka,
Sneakers, Trainers, Chelsea boots, Loafers, Sandals, Boots, Ankle boots,
Backpack, Tote bag, Shoulder bag, Crossbody bag.
Always return a subcategory — never return null.

For colours: Identify ALL visually distinct colours and return each as an accurate hex code.
- Be precise — maroon/burgundy is around #800020, not pink. Navy is around #1B2A4A, not blue. Cream/off-white is around #F5F0E8.
- Dark purple-red tones (maroon, burgundy, wine) → use hex in range #6B0F1A to #8B0000.
- If the item has clearly distinct colours (stripes, colour-blocking, contrasting collar/panels), return ALL of them — up to 4 hex codes.
- Examples: purple and cream rugby shirt → ["#5C1A5C", "#F0EAD0"]. Maroon and cream → ["#7B1D1D", "#F5F0E8"]. Solid navy coat → ["#1B2A4A"].

For tags: 3-8 descriptive terms, all lowercase (fabric, fit, style, pattern).
For description: one concise sentence.

Return ONLY a valid JSON object. No markdown, no preamble.`

export async function tagClothingItem(
  imageBuffer: Buffer,
  hint?: { brand?: string; name?: string; description?: string }
): Promise<AiTaggingResult> {
  const jpegBuffer = await sharp(imageBuffer)
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .resize(800, 800, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer()

  const base64 = jpegBuffer.toString("base64")
  const dataUri = `data:image/jpeg;base64,${base64}`

  const userContent: OpenAI.ChatCompletionContentPart[] = [
    {
      type: "image_url",
      image_url: { url: dataUri, detail: "high" }, // high detail for brand label detection
    },
    {
      type: "text",
      text: hint
        ? `Additional context: ${JSON.stringify(hint)}. Use this to improve accuracy.`
        : "Analyse this clothing item carefully, including any visible brand labels or tags.",
    },
  ]

  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    max_tokens: 700,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userContent },
    ],
    response_format: { type: "json_object" },
  })

  const raw = response.choices[0]?.message?.content
  if (!raw) throw new Error("GPT-4o returned an empty response.")

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error(`GPT-4o returned invalid JSON: ${raw}`)
  }

  const result = aiTaggingSchema.safeParse(parsed)
  if (!result.success) {
    console.error("Raw GPT-4o output:", JSON.stringify(parsed, null, 2))
    throw new Error(`AI tagging validation failed: ${result.error.message}`)
  }

  return {
    name: result.data.name,
    brand: result.data.brand ?? null,
    category: result.data.category,
    subcategory: result.data.subcategory ?? null,
    colours: result.data.colours,
    tags: result.data.tags,
    seasons: result.data.seasons,
    occasions: result.data.occasions,
    description: result.data.description ?? "",
  }
}

export async function generateClipEmbedding(imageUrl: string): Promise<number[]> {
  const response = await fetch("https://api.replicate.com/v1/predictions", {
    method: "POST",
    headers: {
      Authorization: `Token ${process.env.REPLICATE_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      version: "75b33f253f7714a281ad3e9b28f63e3232d583716ef6718f2e46641077ea040a",
      input: { image: imageUrl },
    }),
  })

  if (!response.ok) throw new Error(`Replicate CLIP error: ${response.status}`)

  const prediction = (await response.json()) as { id: string; urls: { get: string } }

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000))

    const poll = await fetch(prediction.urls.get, {
      headers: { Authorization: `Token ${process.env.REPLICATE_API_TOKEN}` },
    })

    const result = (await poll.json()) as {
      status: string
      output: number[] | null
      error: string | null
    }

    if (result.status === "succeeded" && result.output) return result.output
    if (result.status === "failed") throw new Error(`CLIP embedding failed: ${result.error}`)
  }

  throw new Error("CLIP embedding timed out.")
}
