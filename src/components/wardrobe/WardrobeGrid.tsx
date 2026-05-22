"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Loader2, X, ChevronDown, Heart, ShoppingBag } from "lucide-react"
import { cn } from "@/lib/utils/cn"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { ItemDrawer } from "./ItemDrawer"

const CATEGORIES = [
  { value: "ALL", label: "All" },
  { value: "TOP", label: "Tops" },
  { value: "BOTTOM", label: "Bottoms" },
  { value: "DRESS", label: "Dresses" },
  { value: "OUTERWEAR", label: "Outerwear" },
  { value: "SHOES", label: "Shoes" },
  { value: "BAG", label: "Bags" },
  { value: "ACCESSORY", label: "Accessories" },
]

const SUBCATEGORIES: Record<string, string[]> = {
  TOP: ["T-shirt", "Shirt", "Polo shirt", "Sweatshirt", "Hoodie", "Knitwear", "Vest", "Tank top", "Rugby shirt", "Flannel shirt", "Henley", "Longsleeve", "Crop top", "Blouse", "Cardigan", "Zip-up"],
  BOTTOM: ["Jeans", "Trousers", "Chinos", "Shorts", "Cargo trousers", "Sweatpants", "Joggers", "Wide-leg trousers", "Slim trousers", "Skirt", "Mini skirt", "Midi skirt", "Maxi skirt", "Leggings", "Culottes"],
  DRESS: ["Mini dress", "Midi dress", "Maxi dress", "Shirt dress", "Wrap dress", "Slip dress", "Knit dress", "Sundress", "Evening dress", "Co-ord"],
  OUTERWEAR: ["Trench coat", "Overcoat", "Wool coat", "Puffer jacket", "Bomber jacket", "Denim jacket", "Leather jacket", "Raincoat", "Windbreaker", "Gilet", "Fleece", "Blazer", "Field jacket", "Parka", "Duffle coat"],
  SHOES: ["Sneakers", "Trainers", "Chelsea boots", "Derby shoes", "Oxford shoes", "Loafers", "Sandals", "Mules", "Boots", "Ankle boots", "Knee-high boots", "Slippers", "Slides", "Running shoes", "Hiking boots"],
  BAG: ["Backpack", "Tote bag", "Shoulder bag", "Crossbody bag", "Messenger bag", "Clutch", "Belt bag", "Weekender bag", "Briefcase", "Bucket bag", "Mini bag", "Shopper"],
  ACCESSORY: ["Belt", "Hat", "Cap", "Beanie", "Scarf", "Gloves", "Sunglasses", "Watch", "Bracelet", "Necklace", "Ring", "Earrings", "Socks", "Tie", "Pocket square", "Wallet", "Keychain"],
}

const COLOUR_FILTERS = [
  { name: "black",   hex: "#111111" },
  { name: "white",   hex: "#F5F5F5" },
  { name: "grey",    hex: "#888888" },
  { name: "blue",    hex: "#1E4D9A" },
  { name: "green",   hex: "#2D7A4F" },
  { name: "neutral", hex: "#B09070" },
  { name: "brown",   hex: "#6B3F2A" },
  { name: "red",     hex: "#DC2626" },
  { name: "pink",    hex: "#C4547A" },
  { name: "orange",  hex: "#C2580C" },
  { name: "yellow",  hex: "#EAB308" },
  { name: "purple",  hex: "#7C3AED" },
]

const SEASONS = ["Spring", "Summer", "Autumn", "Winter"]
const OCCASIONS = ["Casual", "Work", "Formal", "Sport", "Evening", "Travel"]

interface ClothingItem {
  id: string
  name: string
  brand: string | null
  category: string
  imageUrl: string
  thumbnailUrl: string | null
  blurhash: string | null
  colours: string[]
  status: string
  ownership: string
}

async function fetchItems(params: {
  category: string
  subcategory: string
  search: string
  colours: string[]
  seasons: string[]
  occasions: string[]
  ownership: string
}): Promise<ClothingItem[]> {
  const supabase = createSupabaseBrowserClient()
  const { data: { session } } = await supabase.auth.getSession()
  const token = session?.access_token
  if (!token) return []

  const p = new URLSearchParams()
  if (params.category !== "ALL") p.set("category", params.category)
  if (params.subcategory) p.set("subcategory", params.subcategory)
  if (params.search) p.set("search", params.search)
  if (params.colours.length) p.set("colours", params.colours.join(","))
  if (params.seasons.length) p.set("seasons", params.seasons.join(","))
  if (params.occasions.length) p.set("occasions", params.occasions.join(","))
  if (params.ownership) p.set("ownership", params.ownership)

  const res = await fetch(`/api/wardrobe/list?${p.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) return []
  const data = await res.json() as { items: ClothingItem[] }
  return data.items
}

// ─── Filter dropdown ──────────────────────────────────────────────────────────

function FilterDropdown({ label, count, children }: { label: string; count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handleClick)
    return () => document.removeEventListener("mousedown", handleClick)
  }, [])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={cn(
          "flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg border transition-colors",
          count > 0
            ? "border-stone-900 bg-stone-900 text-white"
            : "border-stone-200 bg-white text-stone-600 hover:border-stone-400"
        )}
      >
        {label}
        {count > 0 && (
          <span className="bg-white/20 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-medium">
            {count}
          </span>
        )}
        <ChevronDown size={13} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.12 }}
            className="absolute left-0 top-full mt-1.5 bg-white border border-stone-200 rounded-xl shadow-lg z-30 min-w-[200px]"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Main grid ────────────────────────────────────────────────────────────────

export function WardrobeGrid() {
  const [activeOwnership, setActiveOwnership] = useState<"" | "OWNED" | "WISHLIST">("")
  const [activeCategory, setActiveCategory] = useState("ALL")
  const [activeSubcategory, setActiveSubcategory] = useState("")
  const [search, setSearch] = useState("")
  const [selectedColours, setSelectedColours] = useState<string[]>([])
  const [selectedSeasons, setSelectedSeasons] = useState<string[]>([])
  const [selectedOccasions, setSelectedOccasions] = useState<string[]>([])
  const [items, setItems] = useState<ClothingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const subcategoryOptions = SUBCATEGORIES[activeCategory] ?? []
  const activeFilterCount = selectedColours.length + selectedSeasons.length + selectedOccasions.length

  const load = useCallback(async () => {
    setLoading(true)
    const result = await fetchItems({
      category: activeCategory,
      subcategory: activeSubcategory,
      search,
      colours: selectedColours,
      seasons: selectedSeasons,
      occasions: selectedOccasions,
      ownership: activeOwnership,
    })
    setItems(result)
    setLoading(false)
  }, [activeCategory, activeSubcategory, search, selectedColours, selectedSeasons, selectedOccasions, activeOwnership])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const handler = () => void load()
    window.addEventListener("wardrobe:refresh", handler)
    return () => window.removeEventListener("wardrobe:refresh", handler)
  }, [load])

  function handleCategoryChange(value: string) {
    setActiveCategory(value)
    setActiveSubcategory("")
  }

  function toggle(value: string, list: string[], setList: (v: string[]) => void) {
    setList(list.includes(value) ? list.filter(v => v !== value) : [...list, value])
  }

  function clearAllFilters() {
    setSelectedColours([])
    setSelectedSeasons([])
    setSelectedOccasions([])
    setActiveSubcategory("")
    setSearch("")
    setActiveCategory("ALL")
    setActiveOwnership("")
  }

  return (
    <>
      <div className="space-y-4">

        {/* Ownership toggle — All / Owned / Wishlist */}
        <div className="flex gap-1 p-1 bg-stone-100 rounded-lg w-fit">
          {([
            { value: "", label: "All", icon: null },
            { value: "OWNED", label: "Owned", icon: ShoppingBag },
            { value: "WISHLIST", label: "Wishlist", icon: Heart },
          ] as const).map(({ value, label, icon: Icon }) => (
            <button
              key={value || "all"}
              onClick={() => setActiveOwnership(value)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-all duration-150",
                activeOwnership === value
                  ? "bg-white text-stone-900 shadow-sm font-medium"
                  : "text-stone-500 hover:text-stone-700"
              )}
            >
              {Icon && <Icon size={13} />}
              {label}
            </button>
          ))}
        </div>

        {/* Category filter */}
        <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
          {CATEGORIES.map(({ value, label }) => (
            <button key={value} onClick={() => handleCategoryChange(value)}
              className={cn(
                "px-3.5 py-1.5 text-sm rounded-full whitespace-nowrap transition-all duration-150 flex-shrink-0",
                activeCategory === value
                  ? "bg-stone-900 text-white font-medium"
                  : "bg-stone-100 text-stone-600 hover:bg-stone-200"
              )}>
              {label}
            </button>
          ))}
        </div>

        {/* Subcategory filter */}
        <AnimatePresence>
          {activeCategory !== "ALL" && subcategoryOptions.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden"
            >
              <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1 pt-0.5">
                {subcategoryOptions.map(sub => (
                  <button
                    key={sub}
                    onClick={() => setActiveSubcategory(activeSubcategory === sub ? "" : sub)}
                    className={cn(
                      "px-3 py-1 text-xs rounded-full whitespace-nowrap transition-all duration-150 flex-shrink-0 border",
                      activeSubcategory === sub
                        ? "bg-stone-800 text-white border-stone-800"
                        : "bg-white text-stone-500 border-stone-200 hover:border-stone-400 hover:text-stone-700"
                    )}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Search + filter dropdowns */}
        <div className="flex gap-2 items-center">
          <input
            type="search" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search..."
            className="flex-1 px-4 py-2 text-sm border border-stone-200 rounded-lg bg-white placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-stone-400"
          />

          <FilterDropdown label="Colour" count={selectedColours.length}>
            <div className="p-3">
              <p className="text-xs text-stone-400 mb-2.5 font-medium">Colour</p>
              <div className="grid grid-cols-6 gap-2">
                {COLOUR_FILTERS.map(c => {
                  const isSelected = selectedColours.includes(c.name)
                  const isLight = ["white", "yellow", "neutral"].includes(c.name)
                  return (
                    <div key={c.name} className="flex flex-col items-center gap-1">
                      <button
                        onClick={() => toggle(c.name, selectedColours, setSelectedColours)}
                        className="w-7 h-7 rounded-md transition-all"
                        style={{
                          backgroundColor: c.hex,
                          boxShadow: isSelected ? `inset 0 0 0 2px ${isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.6)"}` : "none",
                          opacity: selectedColours.length > 0 && !isSelected ? 0.4 : 1,
                          border: isLight ? "1px solid #e7e5e4" : "none",
                        }}
                        title={c.name}
                      />
                      <span className="text-[9px] text-stone-400 capitalize">{c.name}</span>
                    </div>
                  )
                })}
              </div>
              {selectedColours.length > 0 && (
                <button onClick={() => setSelectedColours([])} className="mt-3 text-xs text-stone-400 hover:text-stone-700">Clear</button>
              )}
            </div>
          </FilterDropdown>

          <FilterDropdown label="Season" count={selectedSeasons.length}>
            <div className="p-3 space-y-1">
              <p className="text-xs text-stone-400 mb-2 font-medium">Season</p>
              {SEASONS.map(s => (
                <label key={s} className="flex items-center gap-2.5 py-1 cursor-pointer group"
                  onClick={() => toggle(s.toUpperCase(), selectedSeasons, setSelectedSeasons)}>
                  <div className={cn(
                    "w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 transition-colors",
                    selectedSeasons.includes(s.toUpperCase()) ? "bg-stone-900 border-stone-900" : "border-stone-300 group-hover:border-stone-500"
                  )}>
                    {selectedSeasons.includes(s.toUpperCase()) && (
                      <svg width="8" height="6" viewBox="0 0 8 6" fill="none">
                        <path d="M1 3L3 5L7 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    )}
                  </div>
                  <span className="text-sm text-stone-700">{s}</span>
                </label>
              ))}
              {selectedSeasons.length > 0 && (
                <button onClick={() => setSelectedSeasons([])} className="pt-1 text-xs text-stone-400 hover:text-stone-700">Clear</button>
              )}
            </div>
          </FilterDropdown>

          <FilterDropdown label="Occasion" count={selectedOccasions.length}>
            <div className="p-3 space-y-1">
              <p className="text-xs text-stone-400 mb-2 font-medium">Occasion</p>
              {OCCASIONS.map(o => (
                <label key={o} className="flex items-center gap-2.5 py-1 cursor-pointer group"
                  onClick={() => toggle(o.toUpperCase(), selectedOccasions, setSelectedOccasions)}>
                  <div className={cn(
                    "w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 transition-colors",
                    selectedOccasions.includes(o.toUpperCase()) ? "bg-stone-900 border-stone-900" : "border-stone-300 group-hover:border-stone-500"
                  )}>
                    {selectedOccasions.includes(o.toUpperCase()) && (
                      <svg width="8" height="6" viewBox="0 0 8 6" fill="none">
                        <path d="M1 3L3 5L7 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    )}
                  </div>
                  <span className="text-sm text-stone-700">{o}</span>
                </label>
              ))}
              {selectedOccasions.length > 0 && (
                <button onClick={() => setSelectedOccasions([])} className="pt-1 text-xs text-stone-400 hover:text-stone-700">Clear</button>
              )}
            </div>
          </FilterDropdown>

          {(activeFilterCount > 0 || activeOwnership !== "") && (
            <button onClick={clearAllFilters} className="p-2 text-stone-400 hover:text-stone-700 transition-colors" title="Clear all filters">
              <X size={16} />
            </button>
          )}
        </div>

        {/* Active filter chips */}
        {activeFilterCount > 0 && (
          <div className="flex gap-1.5 flex-wrap">
            {selectedColours.map(c => (
              <span key={c} className="flex items-center gap-1 text-xs bg-stone-100 text-stone-700 px-2.5 py-1 rounded-full capitalize">
                <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: COLOUR_FILTERS.find(f => f.name === c)?.hex }} />
                {c}
                <button onClick={() => toggle(c, selectedColours, setSelectedColours)} className="text-stone-400 hover:text-stone-700 ml-0.5">×</button>
              </span>
            ))}
            {selectedSeasons.map(s => (
              <span key={s} className="flex items-center gap-1 text-xs bg-stone-100 text-stone-700 px-2.5 py-1 rounded-full">
                {s.charAt(0) + s.slice(1).toLowerCase()}
                <button onClick={() => toggle(s, selectedSeasons, setSelectedSeasons)} className="text-stone-400 hover:text-stone-700 ml-0.5">×</button>
              </span>
            ))}
            {selectedOccasions.map(o => (
              <span key={o} className="flex items-center gap-1 text-xs bg-stone-100 text-stone-700 px-2.5 py-1 rounded-full">
                {o.charAt(0) + o.slice(1).toLowerCase()}
                <button onClick={() => toggle(o, selectedOccasions, setSelectedOccasions)} className="text-stone-400 hover:text-stone-700 ml-0.5">×</button>
              </span>
            ))}
          </div>
        )}

        {/* Grid */}
        {loading ? (
          <SkeletonGrid />
        ) : items.length === 0 ? (
          <EmptyState category={activeCategory} subcategory={activeSubcategory} ownership={activeOwnership} hasFilters={activeFilterCount > 0} />
        ) : (
          <motion.div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3" layout>
            <AnimatePresence mode="popLayout">
              {items.map(item => (
                <motion.div key={item.id} layout
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.2 }}>
                  <ClothingCard item={item} onClick={() => setSelectedId(item.id)} />
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        )}

        {!loading && items.length > 0 && (
          <p className="text-xs text-stone-400 text-center">
            {items.length} item{items.length !== 1 ? "s" : ""}
            {activeSubcategory && <span> · {activeSubcategory}</span>}
          </p>
        )}
      </div>

      <ItemDrawer
        itemId={selectedId}
        onClose={() => setSelectedId(null)}
        onDeleted={() => { setSelectedId(null); void load() }}
        onUpdated={() => void load()}
      />
    </>
  )
}

function ClothingCard({ item, onClick }: { item: ClothingItem; onClick: () => void }) {
  const imageUrl = item.thumbnailUrl ?? item.imageUrl
  const isProcessing = item.status === "PROCESSING" || !imageUrl

  return (
    <div onClick={onClick}
      className="group relative bg-stone-50 rounded-xl overflow-hidden cursor-pointer transition-transform duration-150 hover:scale-[1.02] active:scale-[0.99] border border-stone-100">
      <div className="aspect-[3/4] relative flex items-center justify-center p-3">
        {isProcessing ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <Loader2 size={20} className="text-stone-400 animate-spin" />
            <span className="text-xs text-stone-400">Processing</span>
          </div>
        ) : (
          <img src={imageUrl} alt={item.name} className="w-full h-full object-contain" />
        )}
      </div>

      {/* Wishlist heart badge */}
      {item.ownership === "WISHLIST" && (
        <div className="absolute top-2 left-2">
          <Heart size={13} className="text-stone-400 fill-stone-200" />
        </div>
      )}

      {item.colours.length > 0 && (
        <div className="absolute top-2 right-2 flex gap-1">
          {item.colours.slice(0, 3).map(colour => (
            <div key={colour} className="w-2.5 h-2.5 rounded-full border border-white/70 shadow-sm"
              style={{ backgroundColor: colour }} />
          ))}
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-150">
        <p className="text-white text-xs font-medium truncate">{item.name}</p>
        {item.brand && <p className="text-white/70 text-xs truncate">{item.brand}</p>}
      </div>
    </div>
  )
}

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="aspect-[3/4] bg-stone-100 rounded-xl animate-pulse" />
      ))}
    </div>
  )
}

function EmptyState({ category, subcategory, ownership, hasFilters }: {
  category: string; subcategory: string; ownership: string; hasFilters: boolean
}) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-16 h-16 bg-stone-100 rounded-full flex items-center justify-center mb-4">
        <span className="text-2xl">{ownership === "WISHLIST" ? "🤍" : "👕"}</span>
      </div>
      <p className="text-stone-700 font-medium">
        {ownership === "WISHLIST" ? "Your wishlist is empty" :
         hasFilters ? "No items match these filters" :
         subcategory ? `No ${subcategory.toLowerCase()}s found` :
         category !== "ALL" ? `No ${category.toLowerCase()}s yet` :
         "Your wardrobe is empty"}
      </p>
      <p className="text-stone-400 text-sm mt-1">
        {ownership === "WISHLIST" ? "Add items to your wishlist from the item drawer" :
         hasFilters ? "Try adjusting or clearing your filters" :
         category !== "ALL" ? "Try a different filter or add more items" :
         "Upload your first item or import from a retailer URL"}
      </p>
    </div>
  )
}
