import { prisma } from "@/lib/prisma"
import { createClient } from "@supabase/supabase-js"
import type { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch"

export async function createContext({ req }: FetchCreateContextFnOptions) {
  // Read Bearer token from Authorization header
  // This is sent by the tRPC client provider on every request
  const authHeader = req.headers.get("authorization") ?? ""
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  let user = null

  if (token) {
    const { data } = await supabase.auth.getUser(token)
    user = data.user
  }

  return { user, prisma }
}

export type Context = Awaited<ReturnType<typeof createContext>>
