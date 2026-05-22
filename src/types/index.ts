import type {
  ClothingItem,
  Outfit,
  OutfitItem,
  User,
  ClothingCategory,
  Season,
  Occasion,
  ItemStatus,
  SubscriptionTier,
} from "@prisma/client"

// ─── Re-exports for convenience ───────────────────────────────────────────────

export type {
  ClothingCategory,
  Season,
  Occasion,
  ItemStatus,
  SubscriptionTier,
}

// ─── Enriched types (with relations) ─────────────────────────────────────────

export type ClothingItemWithoutEmbedding = Omit<ClothingItem, "embedding">

export type OutfitWithItems = Outfit & {
  items: (OutfitItem & {
    item: ClothingItemWithoutEmbedding
  })[]
}

export type UserWithStats = User & {
  _count: {
    clothingItems: number
    outfits: number
  }
}

// ─── API response shapes ──────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
  hasNextPage: boolean
}

export interface ApiError {
  code: string
  message: string
  field?: string
}

// ─── Wardrobe ─────────────────────────────────────────────────────────────────

export interface WardrobeFilters {
  category?: ClothingCategory
  seasons?: Season[]
  occasions?: Occasion[]
  colours?: string[]
  tags?: string[]
  search?: string
  page?: number
  pageSize?: number
}

// ─── AI tagging pipeline ─────────────────────────────────────────────────────

export interface AiTaggingResult {
  name: string
  brand: string | null
  category: ClothingCategory
  subcategory: string | null
  colours: string[]      // hex codes
  tags: string[]
  seasons: Season[]
  occasions: Occasion[]
  description: string
}

// ─── URL import ──────────────────────────────────────────────────────────────

export interface ScrapedProduct {
  name: string
  brand: string | null
  imageUrls: string[]
  primaryImageUrl: string
  price: number | null
  currency: string
  colour: string | null
  description: string | null
  retailer: string
}

// ─── Image pipeline ──────────────────────────────────────────────────────────

export interface ProcessedImage {
  originalKey: string   // R2 key for original
  cleanKey: string      // R2 key for BG-removed version
  thumbnailKey: string  // R2 key for 400px thumbnail
  blurhash: string
  width: number
  height: number
}

// ─── Recommendation ──────────────────────────────────────────────────────────

export interface SimilarItem {
  item: ClothingItemWithoutEmbedding
  score: number  // cosine similarity 0–1
}

export interface OutfitSuggestion {
  items: ClothingItemWithoutEmbedding[]
  rationale: string
  score: number
}

export interface WardrobeGap {
  category: ClothingCategory
  subcategory?: string
  reason: string
  suggestedRetailerQuery: string
}
