import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { prisma } from "@/lib/prisma"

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

export async function GET(request: NextRequest) {
  const user = await getUser(request)
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const id = new URL(request.url).searchParams.get("id")
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const item = await prisma.clothingItem.findFirst({
    where: { id, userId: user.id },
    select: {
      id: true, name: true, brand: true, category: true, subcategory: true,
      colours: true, tags: true, seasons: true, occasions: true, ownership: true,
      imageUrl: true, originalImageUrl: true, thumbnailUrl: true, blurhash: true,
      sourceUrl: true, price: true, currency: true, retailer: true,
      status: true, aiDescription: true, metadata: true, createdAt: true,
    },
  })

  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ item })
}

export async function PATCH(request: NextRequest) {
  const user = await getUser(request)
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const id = new URL(request.url).searchParams.get("id")
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const existing = await prisma.clothingItem.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  })
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const body = await request.json() as Record<string, unknown>

  const item = await prisma.clothingItem.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name as string }),
      ...(body.brand !== undefined && { brand: body.brand as string | null }),
      ...(body.category !== undefined && { category: body.category as never }),
      ...(body.subcategory !== undefined && { subcategory: body.subcategory as string | null }),
      ...(body.tags !== undefined && { tags: body.tags as string[] }),
      ...(body.colours !== undefined && { colours: body.colours as string[] }),
      ...(body.seasons !== undefined && { seasons: body.seasons as never[] }),
      ...(body.occasions !== undefined && { occasions: body.occasions as never[] }),
      ...(body.ownership !== undefined && { ownership: body.ownership as never }),
    },
    select: {
      id: true, name: true, brand: true, category: true, subcategory: true,
      colours: true, tags: true, seasons: true, occasions: true, ownership: true, status: true,
    },
  })

  return NextResponse.json({ item })
}

export async function DELETE(request: NextRequest) {
  const user = await getUser(request)
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const id = new URL(request.url).searchParams.get("id")
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const existing = await prisma.clothingItem.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  })
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

  await prisma.clothingItem.delete({ where: { id } })
  return NextResponse.json({ success: true })
}
