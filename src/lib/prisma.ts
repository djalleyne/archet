import { PrismaClient } from "@prisma/client"

// Prisma recommends a singleton pattern in Next.js to avoid
// exhausting the connection pool during hot reloads in development.
// In production, each serverless invocation gets a fresh module scope,
// so the globalThis trick only applies in dev.

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development"
      ? ["query", "error", "warn"]
      : ["error"],
  })

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma
}
