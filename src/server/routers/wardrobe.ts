import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { router, protectedProcedure } from "../trpc/trpc"
import { inngest } from "@/lib/inngest/client"
import { uploadToR2, deleteFromR2 } from "@/lib/image/r2"
import { ClothingCategory, Season, Occasion } from "@prisma/client"
import type { WardrobeFilters } from "@/types"

const PAGE_SIZE = 40

// ─── Input schemas ────────────────────────────────────────────────────────────

const wardrobeFiltersSchema = z.object({
  category: z.nativeEnum(ClothingCategory).optional(),
  seasons: z.array(z.nativeEnum(Season)).optional(),
  occasions: z.array(z.nativeEnum(Occasion)).optional(),
  colours: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  search: z.string().optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(PAGE_SIZE),
})

const updateItemSchema = z.object({
  id: z.string(),
  name: z.string().min(1).optional(),
  brand: z.string().optional().nullable(),
  category: z.nativeEnum(ClothingCategory).optional(),
  subcategory: z.string().optional().nullable(),
  colours: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  seasons: z.array(z.nativeEnum(Season)).optional(),
  occasions: z.array(z.nativeEnum(Occasion)).optional(),
  price: z.number().optional().nullable(),
  currency: z.string().optional(),
})

// ─── Router ───────────────────────────────────────────────────────────────────

export const wardrobeRouter = router({
  // List items with filtering and pagination
  list: protectedProcedure
    .input(wardrobeFiltersSchema)
    .query(async ({ ctx, input }) => {
      const { page, pageSize, search, category, seasons, occasions, colours, tags } = input
      const skip = (page - 1) * pageSize

      const where = {
        userId: ctx.user.id,
        // Exclude PROCESSING items unless search is active — avoids showing stubs
        ...(search ? {} : { status: { not: "PROCESSING" as const } }),
        ...(category && { category }),
        ...(seasons?.length && { seasons: { hasSome: seasons } }),
        ...(occasions?.length && { occasions: { hasSome: occasions } }),
        ...(colours?.length && { colours: { hasSome: colours } }),
        ...(tags?.length && { tags: { hasSome: tags } }),
        ...(search && {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { brand: { contains: search, mode: "insensitive" as const } },
            { tags: { hasSome: [search.toLowerCase()] } },
          ],
        }),
      }

      const [items, total] = await Promise.all([
        ctx.prisma.clothingItem.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: pageSize,
          // Never return the embedding column — it's large and useless for the client
          select: {
            id: true, userId: true, name: true, brand: true, category: true,
            subcategory: true, colours: true, tags: true, seasons: true,
            occasions: true, imageUrl: true, originalImageUrl: true,
            thumbnailUrl: true, blurhash: true, sourceUrl: true, price: true,
            currency: true, retailer: true, status: true, aiDescription: true,
            metadata: true, createdAt: true, updatedAt: true,
          },
        }),
        ctx.prisma.clothingItem.count({ where }),
      ])

      return {
        items,
        total,
        page,
        pageSize,
        hasNextPage: skip + items.length < total,
      }
    }),

  // Get single item
  get: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const item = await ctx.prisma.clothingItem.findFirst({
        where: { id: input.id, userId: ctx.user.id },
        select: {
          id: true, userId: true, name: true, brand: true, category: true,
          subcategory: true, colours: true, tags: true, seasons: true,
          occasions: true, imageUrl: true, originalImageUrl: true,
          thumbnailUrl: true, blurhash: true, sourceUrl: true, price: true,
          currency: true, retailer: true, status: true, aiDescription: true,
          metadata: true, createdAt: true, updatedAt: true,
        },
      })

      if (!item) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Item not found." })
      }

      return item
    }),

  // Update item metadata
  update: protectedProcedure
    .input(updateItemSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input

      const existing = await ctx.prisma.clothingItem.findFirst({
        where: { id, userId: ctx.user.id },
        select: { id: true },
      })

      if (!existing) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Item not found." })
      }

      return ctx.prisma.clothingItem.update({
        where: { id },
        data,
        select: {
          id: true, name: true, brand: true, category: true, subcategory: true,
          colours: true, tags: true, seasons: true, occasions: true,
          imageUrl: true, thumbnailUrl: true, blurhash: true, updatedAt: true,
        },
      })
    }),

  // Soft delete — the actual R2 cleanup is handled by a scheduled Inngest function
  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.prisma.clothingItem.findFirst({
        where: { id: input.id, userId: ctx.user.id },
        select: { id: true, imageUrl: true, originalImageUrl: true, thumbnailUrl: true },
      })

      if (!existing) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Item not found." })
      }

      // Fire-and-forget: clean up R2 objects immediately
      // (also safe to do in a scheduled cleanup job as a fallback)
      void Promise.all([
        existing.imageUrl && deleteFromR2(existing.imageUrl),
        existing.originalImageUrl && deleteFromR2(existing.originalImageUrl),
        existing.thumbnailUrl && deleteFromR2(existing.thumbnailUrl),
      ])

      await ctx.prisma.clothingItem.delete({ where: { id: input.id } })

      return { success: true }
    }),

  // Trigger URL import — creates a WardrobeImport record and dispatches an Inngest event
  importUrl: protectedProcedure
    .input(z.object({ url: z.string().url() }))
    .mutation(async ({ ctx, input }) => {
      const importRecord = await ctx.prisma.wardrobeImport.create({
        data: { userId: ctx.user.id, url: input.url },
      })

      // The Inngest function handles scraping, image download, and full pipeline
      await inngest.send({
        name: "wardrobe/url.import",
        data: { importId: importRecord.id, url: input.url, userId: ctx.user.id },
      })

      return { importId: importRecord.id }
    }),

  // Poll the status of a URL import job
  getImportStatus: protectedProcedure
    .input(z.object({ importId: z.string() }))
    .query(async ({ ctx, input }) => {
      const record = await ctx.prisma.wardrobeImport.findFirst({
        where: { id: input.importId, userId: ctx.user.id },
        include: {
          // Include the resulting item if it was created
          // (we join via clothingItemId manually since Prisma doesn't auto-relate)
        },
      })

      if (!record) {
        throw new TRPCError({ code: "NOT_FOUND" })
      }

      return record
    }),

  // Get all unique tags used by the user — for filter UI autocomplete
  getTags: protectedProcedure.query(async ({ ctx }) => {
    const items = await ctx.prisma.clothingItem.findMany({
      where: { userId: ctx.user.id },
      select: { tags: true },
    })

    const allTags = items.flatMap((i) => i.tags)
    return [...new Set(allTags)].sort()
  }),
})
