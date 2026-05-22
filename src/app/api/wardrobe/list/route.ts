import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { prisma } from "@/lib/prisma"

const COLOUR_HEX_MAP: Record<string, string> = {
  black: "#111111", white: "#F5F5F5", grey: "#888888",
  blue: "#1E4D9A", green: "#2D7A4F", neutral: "#B09070",
  brown: "#6B3F2A", red: "#DC2626", pink: "#C4547A",
  orange: "#C2580C", yellow: "#EAB308", purple: "#7C3AED",
}

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization") ?? ""
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null
  if (!token) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const category = searchParams.get("category")
  const subcategory = searchParams.get("subcategory")
  const search = searchParams.get("search")
  const coloursParam = searchParams.get("colours")
  const seasonsParam = searchParams.get("seasons")
  const occasionsParam = searchParams.get("occasions")
  const ownership = searchParams.get("ownership") // OWNED | WISHLIST

  const colours = coloursParam ? coloursParam.split(",").filter(Boolean) : []
  const seasons = seasonsParam ? seasonsParam.split(",").filter(Boolean) : []
  const occasions = occasionsParam ? occasionsParam.split(",").filter(Boolean) : []
  const colourHexes = colours.map(c => COLOUR_HEX_MAP[c]).filter(Boolean) as string[]

  const items = await prisma.clothingItem.findMany({
    where: {
      userId: user.id,
      ...(category && category !== "ALL" ? { category: category as never } : {}),
      ...(subcategory ? { subcategory: { equals: subcategory, mode: "insensitive" } } : {}),
      ...(ownership ? { ownership: ownership as never } : {}),
      ...(colourHexes.length ? { colours: { hasSome: colourHexes } } : {}),
      ...(seasons.length ? { seasons: { hasSome: seasons as never[] } } : {}),
      ...(occasions.length ? { occasions: { hasSome: occasions as never[] } } : {}),
      ...(search ? {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { brand: { contains: search, mode: "insensitive" } },
          { tags: { hasSome: [search.toLowerCase()] } },
        ]
      } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: {
      id: true, name: true, brand: true, category: true, subcategory: true,
      imageUrl: true, thumbnailUrl: true, blurhash: true, ownership: true,
      colours: true, status: true, createdAt: true,
    },
  })

  return NextResponse.json({ items })
}
