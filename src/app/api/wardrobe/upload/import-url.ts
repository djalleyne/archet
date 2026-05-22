import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { prisma } from "@/lib/prisma"

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization") ?? ""
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null

  if (!token) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  const { data: { user } } = await supabase.auth.getUser(token)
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

  return NextResponse.json({ importId: importRecord.id }, { status: 202 })
}
