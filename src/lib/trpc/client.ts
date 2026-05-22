"use client"

import { createTRPCReact } from "@trpc/react-query"
import type { AppRouter } from "@/server/routers/_app"

// This is the typed tRPC client for use in Client Components.
// Import `trpc` from this file, not from the server module.
export const trpc = createTRPCReact<AppRouter>()
