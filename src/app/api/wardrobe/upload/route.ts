import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { prisma } from "@/lib/prisma"

const MAX_FILE_SIZE = 20 * 1024 * 1024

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

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 })
  }

  const file = formData.get("file")
  if (!file || !(file instanceof Blob)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 })
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json({ error: "File exceeds 20MB limit" }, { status: 413 })
  }

  // Create a stub item immediately so the UI can show progress
  const item = await prisma.clothingItem.create({
    data: {
      userId: user.id,
      name: (file as File).name ?? "Uploaded item",
      category: "OTHER",
      status: "PROCESSING",
      imageUrl: "",
    },
    select: { id: true },
  })

  // Note: full pipeline (resize, bg removal, AI tagging) requires Inngest dev server
  // For now we just create the stub and return the ID
  // Run `npx inngest-cli@latest dev` in a second terminal to enable the full pipeline

  return NextResponse.json({ itemId: item.id }, { status: 202 })
}
