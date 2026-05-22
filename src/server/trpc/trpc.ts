import { initTRPC, TRPCError } from "@trpc/server"
import superjson from "superjson"
import { ZodError } from "zod"
import type { Context } from "./context"

const t = initTRPC.context<Context>().create({
  // superjson allows passing Dates, Maps, Sets etc. transparently
  // over the wire without manual serialisation.
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        // Surface Zod validation errors as structured field errors
        zodError:
          error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    }
  },
})

// ─── Middleware ───────────────────────────────────────────────────────────────

// Enforces that the caller is authenticated.
// All wardrobe/outfit/AI procedures should use `protectedProcedure`.
const enforceAuth = t.middleware(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You must be logged in to perform this action.",
    })
  }
  return next({
    ctx: {
      ...ctx,
      // After the guard, TypeScript knows user is non-null
      user: ctx.user,
    },
  })
})

// ─── Exported helpers ─────────────────────────────────────────────────────────

export const router = t.router
export const publicProcedure = t.procedure
export const protectedProcedure = t.procedure.use(enforceAuth)
export const middleware = t.middleware
