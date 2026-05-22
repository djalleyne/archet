import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { prisma } from "@/lib/prisma"
import { inngest } from "@/lib/inngest/client"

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

// Poll import status — returns clothingItemId once linked
export async function GET(request: NextRequest) {
  const user = await getUser(request)
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const id = new URL(request.url).searchParams.get("id")
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const record = await prisma.wardrobeImport.findFirst({
    where: { id, userId: user.id },
    select: { id: true, status: true, clothingItemId: true, errorMessage: true },
  })

  if (!record) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json(record)
}

export async function POST(request: NextRequest) {
  const user = await getUser(request)
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  let url: string
  try {
    const body = await request.json() as { url?: string }
    url = body.url ?? ""
    new URL(url)
  } catch {
    return NextResponse.json({ error: "Valid URL required" }, { status: 400 })
  }

  const importRecord = await prisma.wardrobeImport.create({
    data: { userId: user.id, url },
  })

  await inngest.send({
    name: "wardrobe/url.import",
    data: { importId: importRecord.id, url, userId: user.id },
  })

  return NextResponse.json({ importId: importRecord.id }, { status: 202 })
}
