import { router } from "../trpc/trpc"
import { wardrobeRouter } from "./wardrobe"

// The root router merges all domain-specific routers.
// Add new routers here as the app grows.
export const appRouter = router({
  wardrobe: wardrobeRouter,
  // outfits: outfitsRouter,    — Phase 2
  // ai: aiRouter,              — Phase 2
  // billing: billingRouter,    — Phase 3
})

export type AppRouter = typeof appRouter
