"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, Trash2, ExternalLink, Loader2, Check, AlertCircle, Heart, ShoppingBag, Images, TriangleAlert, Upload } from "lucide-react"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { cn } from "@/lib/utils/cn"

const CATEGORIES = ["TOP","BOTTOM","DRESS","OUTERWEAR","SHOES","BAG","ACCESSORY","SWIMWEAR","ACTIVEWEAR","UNDERWEAR","OTHER"]
const SEASONS = ["SPRING","SUMMER","AUTUMN","WINTER"]
const OCCASIONS = ["CASUAL","WORK","FORMAL","SPORT","EVENING","TRAVEL"]

const SUBCATEGORIES: Record<string, string[]> = {
  TOP: ["T-shirt", "Shirt", "Polo shirt", "Sweatshirt", "Hoodie", "Knitwear", "Vest", "Tank top", "Rugby shirt", "Flannel shirt", "Henley", "Longsleeve", "Crop top", "Blouse", "Cardigan", "Zip-up"],
  BOTTOM: ["Jeans", "Trousers", "Chinos", "Shorts", "Cargo trousers", "Sweatpants", "Joggers", "Wide-leg trousers", "Slim trousers", "Skirt", "Mini skirt", "Midi skirt", "Maxi skirt", "Leggings", "Culottes"],
  DRESS: ["Mini dress", "Midi dress", "Maxi dress", "Shirt dress", "Wrap dress", "Slip dress", "Knit dress", "Sundress", "Evening dress", "Co-ord"],
  OUTERWEAR: ["Trench coat", "Overcoat", "Wool coat", "Puffer jacket", "Bomber jacket", "Denim jacket", "Leather jacket", "Raincoat", "Windbreaker", "Gilet", "Fleece", "Blazer", "Field jacket", "Parka", "Duffle coat"],
  SHOES: ["Sneakers", "Trainers", "Chelsea boots", "Derby shoes", "Oxford shoes", "Loafers", "Sandals", "Mules", "Boots", "Ankle boots", "Knee-high boots", "Slippers", "Slides", "Running shoes", "Hiking boots"],
  BAG: ["Backpack", "Tote bag", "Shoulder bag", "Crossbody bag", "Messenger bag", "Clutch", "Belt bag", "Weekender bag", "Briefcase", "Bucket bag", "Mini bag", "Shopper"],
  ACCESSORY: ["Belt", "Hat", "Cap", "Beanie", "Scarf", "Gloves", "Sunglasses", "Watch", "Bracelet", "Necklace", "Ring", "Earrings", "Socks", "Tie", "Pocket square", "Wallet", "Keychain"],
  SWIMWEAR: ["Swimming trunks", "Boardshorts", "Bikini top", "Bikini bottom", "One-piece swimsuit", "Rash guard", "Wetsuit"],
  ACTIVEWEAR: ["Sports top", "Sports bra", "Running top", "Running shorts", "Cycling shorts", "Gym leggings", "Track jacket", "Track pants", "Sports socks", "Base layer"],
  UNDERWEAR: ["Boxers", "Briefs", "Boxer briefs", "Trunks", "Underwear set", "Bra", "Sports bra", "Thermal top", "Thermal bottom"],
  OTHER: ["Other"],
}

const COLOUR_PALETTE = [
  { name: "black",   hex: "#111111" }, { name: "white",   hex: "#F5F5F5" },
  { name: "grey",    hex: "#888888" }, { name: "blue",    hex: "#1E4D9A" },
  { name: "green",   hex: "#2D7A4F" }, { name: "neutral", hex: "#B09070" },
  { name: "brown",   hex: "#6B3F2A" }, { name: "red",     hex: "#DC2626" },
  { name: "pink",    hex: "#C4547A" }, { name: "orange",  hex: "#C2580C" },
  { name: "yellow",  hex: "#EAB308" }, { name: "purple",  hex: "#7C3AED" },
]

const LIGHT_SWATCHES = ["white", "yellow", "neutral"]

const FIELD_LABELS: Record<string, string> = {
  name: "product name", brand: "brand", image: "product image",
  price: "price", description: "description",
}

function hexToRgb(hex: string) {
  const h = hex.replace("#", "")
  return { r: parseInt(h.substring(0, 2), 16), g: parseInt(h.substring(2, 4), 16), b: parseInt(h.substring(4, 6), 16) }
}

function colourDistance(hex1: string, hex2: string): number {
  const a = hexToRgb(hex1), b = hexToRgb(hex2)
  return Math.sqrt(2 * Math.pow(a.r - b.r, 2) + 4 * Math.pow(a.g - b.g, 2) + 3 * Math.pow(a.b - b.b, 2))
}

function closestPaletteColour(hex: string): string {
  let closest = COLOUR_PALETTE[0]!, minDist = Infinity
  for (const colour of COLOUR_PALETTE) {
    const dist = colourDistance(hex, colour.hex)
    if (dist < minDist) { minDist = dist; closest = colour }
  }
  return closest.name
}

function derivePaletteColours(hexColours: string[]): string[] {
  return [...new Set(hexColours.map(closestPaletteColour))]
}

function matchSubcategory(aiValue: string | null, options: string[]): string {
  if (!aiValue) return ""
  return options.find(o => o.toLowerCase() === aiValue.toLowerCase()) ?? ""
}

interface ClothingItem {
  id: string; name: string; brand: string | null; category: string; subcategory: string | null
  colours: string[]; tags: string[]; seasons: string[]; occasions: string[]; ownership: string
  imageUrl: string; originalImageUrl: string | null; sourceUrl: string | null
  price: number | null; currency: string; retailer: string | null
  status: string; aiDescription: string | null; createdAt: string
  metadata: Record<string, unknown> | null
}

async function apiCall(method: string, id: string, body?: Record<string, unknown>) {
  const supabase = createSupabaseBrowserClient()
  const { data: { session } } = await supabase.auth.getSession()
  const token = session?.access_token
  const res = await fetch(`/api/wardrobe/item?id=${id}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return res
}

// ─── Image upload placeholder (when no image was scraped) ─────────────────────

function ImageUploadPlaceholder({ itemId, onUploaded }: {
  itemId: string
  onUploaded: (imageUrl: string, reloadFull?: boolean) => void
}) {
  const [uploading, setUploading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function handleFile(file: File) {
    setUploading(true)
    const supabase = createSupabaseBrowserClient()
    const { data: { session } } = await supabase.auth.getSession()
    const token = session?.access_token

    // uploadforitem runs the full pipeline: BG removal + AI tagging
    // and updates this existing item rather than creating a new one
    const formData = new FormData()
    formData.append("file", file)
    formData.append("itemId", itemId)

    try {
      const res = await fetch("/api/wardrobe/uploadforitem", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      })

      if (res.ok) {
        const { imageUrl } = await res.json() as { imageUrl: string }
        // reloadFull=true tells the drawer to reload all fields (AI filled them in)
        onUploaded(imageUrl, true)
      }
    } catch { /* silent */ } finally {
      setUploading(false)
    }
  }

  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 cursor-pointer group"
      onClick={() => !uploading && inputRef.current?.click()}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])}
      />
      <div className={cn(
        "w-14 h-14 rounded-full border-2 border-dashed flex items-center justify-center transition-colors",
        uploading ? "border-stone-300" : "border-stone-300 group-hover:border-stone-500"
      )}>
        {uploading
          ? <Loader2 size={20} className="text-stone-400 animate-spin" />
          : <Upload size={18} className="text-stone-400 group-hover:text-stone-600 transition-colors" />
        }
      </div>
      <div className="text-center">
        <p className="text-xs font-medium text-stone-600 group-hover:text-stone-800 transition-colors">
          {uploading ? "Uploading..." : "Upload an image"}
        </p>
        <p className="text-xs text-stone-400 mt-0.5">JPEG, PNG or WebP</p>
      </div>
    </div>
  )
}

// ─── Image picker (alternate images from scrape) ──────────────────────────────

function ImagePicker({ itemId, currentImageUrl, onSwapped }: {
  itemId: string; currentImageUrl: string; onSwapped: (newImageUrl: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [images, setImages] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [swapping, setSwapping] = useState<string | null>(null)

  async function loadImages() {
    if (images.length > 0) { setOpen(true); return }
    setLoading(true); setOpen(true)
    const supabase = createSupabaseBrowserClient()
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(`/api/wardrobe/swapimage?itemId=${itemId}`, {
      headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
    })
    if (res.ok) {
      const { images: imgs } = await res.json() as { images: string[] }
      setImages(imgs)
    }
    setLoading(false)
  }

  async function swapImage(imageUrl: string) {
    if (imageUrl === currentImageUrl) return
    setSwapping(imageUrl)
    const supabase = createSupabaseBrowserClient()
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch("/api/wardrobe/swapimage", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
      body: JSON.stringify({ itemId, imageUrl }),
    })
    if (res.ok) {
      const { imageUrl: newUrl } = await res.json() as { imageUrl: string }
      onSwapped(newUrl)
    }
    setSwapping(null)
  }

  if (images.length === 0 && !loading && !open) {
    return (
      <button onClick={loadImages} className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-stone-700 transition-colors py-2 px-4">
        <Images size={13} /> Choose a different image
      </button>
    )
  }

  return (
    <div>
      <button onClick={() => setOpen(o => !o)} className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-stone-700 transition-colors py-2 px-4">
        <Images size={13} /> {open ? "Hide images" : "Choose a different image"}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden px-4 pb-3">
            {loading ? (
              <div className="flex items-center gap-2 py-4 text-stone-400"><Loader2 size={14} className="animate-spin" /><span className="text-xs">Filtering product images...</span></div>
            ) : images.length === 0 ? (
              <p className="text-xs text-stone-400 py-2">No alternative images found.</p>
            ) : (
              <>
                <p className="text-xs text-stone-400 mb-2">Tap to select — the image will be processed and background removed.</p>
                <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
                  {images.map(url => (
                    <button key={url} onClick={() => swapImage(url)} disabled={!!swapping || url === currentImageUrl}
                      className={cn("relative flex-shrink-0 w-20 h-20 rounded-lg overflow-hidden border-2 transition-all",
                        url === currentImageUrl ? "border-stone-900" : "border-transparent opacity-70 hover:opacity-100 hover:border-stone-300")}>
                      <img src={url} alt="" className="w-full h-full object-cover" />
                      {url === currentImageUrl && <div className="absolute inset-0 flex items-center justify-center bg-black/20"><Check size={14} className="text-white" strokeWidth={3} /></div>}
                      {swapping === url && <div className="absolute inset-0 flex items-center justify-center bg-black/40"><Loader2 size={14} className="text-white animate-spin" /></div>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Scraper warning banner ───────────────────────────────────────────────────

function ScraperWarning({ missingFields, error }: { missingFields: string[]; error?: string }) {
  if (missingFields.length === 0 && !error) return null
  const missing = missingFields.filter(f => f !== "price" && f !== "description").map(f => FIELD_LABELS[f] ?? f)
  if (missing.length === 0 && !error) return null

  return (
    <div className="mx-4 mt-3 p-3 bg-amber-50 border border-amber-200 rounded-xl flex gap-2.5">
      <TriangleAlert size={15} className="text-amber-500 flex-shrink-0 mt-0.5" />
      <div className="space-y-1">
        <p className="text-xs font-medium text-amber-800">Some details couldn&apos;t be imported automatically</p>
        {missing.length > 0 && (
          <p className="text-xs text-amber-700">Please fill in: <span className="font-medium">{missing.join(", ")}</span></p>
        )}
        {error && <p className="text-xs text-amber-600">{error}</p>}
      </div>
    </div>
  )
}

// ─── Main drawer ──────────────────────────────────────────────────────────────

interface ItemDrawerProps {
  itemId: string | null
  onClose: () => void
  onDeleted: () => void
  onUpdated: () => void
}

export function ItemDrawer({ itemId, onClose, onDeleted, onUpdated }: ItemDrawerProps) {
  const [item, setItem] = useState<ClothingItem | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [saved, setSaved] = useState(false)
  const [currentImageUrl, setCurrentImageUrl] = useState("")

  const [name, setName] = useState("")
  const [brand, setBrand] = useState("")
  const [category, setCategory] = useState("")
  const [subcategory, setSubcategory] = useState("")
  const [ownership, setOwnership] = useState<"OWNED" | "WISHLIST">("OWNED")
  const [tagInput, setTagInput] = useState("")
  const [tags, setTags] = useState<string[]>([])
  const [seasons, setSeasons] = useState<string[]>([])
  const [occasions, setOccasions] = useState<string[]>([])
  const [selectedColours, setSelectedColours] = useState<string[]>([])

  const load = useCallback(async () => {
    if (!itemId) return
    setLoading(true)
    const res = await apiCall("GET", itemId)
    if (res.ok) {
      const { item } = await res.json() as { item: ClothingItem }
      setItem(item)
      setCurrentImageUrl(item.imageUrl)
      setName(item.name)
      setBrand(item.brand ?? "")
      setCategory(item.category)
      const subs = SUBCATEGORIES[item.category] ?? []
      setSubcategory(matchSubcategory(item.subcategory, subs))
      setOwnership((item.ownership ?? "OWNED") as "OWNED" | "WISHLIST")
      setTags(item.tags)
      setSeasons(item.seasons)
      setOccasions(item.occasions)
      setSelectedColours(derivePaletteColours(item.colours))
    }
    setLoading(false)
  }, [itemId])

  useEffect(() => { void load() }, [load])

  function handleCategoryChange(newCategory: string) {
    setCategory(newCategory)
    const validSubs = SUBCATEGORIES[newCategory] ?? []
    if (!validSubs.map(s => s.toLowerCase()).includes(subcategory.toLowerCase())) setSubcategory("")
  }

  async function handleSave() {
    if (!itemId) return
    setSaving(true)
    const colourHexes = selectedColours.map(n => COLOUR_PALETTE.find(c => c.name === n)?.hex ?? n)
    await apiCall("PATCH", itemId, {
      name, brand: brand || null, category, subcategory: subcategory || null,
      tags, seasons, occasions, ownership, colours: colourHexes,
    })
    setSaving(false); setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    onUpdated()
  }

  async function handleDelete() {
    if (!itemId || !confirm("Delete this item? This cannot be undone.")) return
    setDeleting(true)
    await apiCall("DELETE", itemId)
    setDeleting(false); onDeleted(); onClose()
  }

  function toggleMulti(value: string, list: string[], setList: (v: string[]) => void) {
    setList(list.includes(value) ? list.filter(v => v !== value) : [...list, value])
  }

  function addTag(e: React.KeyboardEvent) {
    if (e.key === "Enter" && tagInput.trim()) {
      const t = tagInput.trim().toLowerCase()
      if (!tags.includes(t)) setTags([...tags, t])
      setTagInput("")
    }
  }

  const subcategoryOptions = SUBCATEGORIES[category] ?? []
  const anyColourSelected = selectedColours.length > 0
  const meta = (item?.metadata ?? {}) as Record<string, unknown>
  const missingFields = (meta.missingFields as string[]) ?? []
  const scraperError = meta.scraperError as string | undefined
  const isMissingName = missingFields.includes("name")
  const isMissingBrand = missingFields.includes("brand")
  const isMissingImage = missingFields.includes("image") || (!currentImageUrl && item?.status !== "PROCESSING")

  return (
    <AnimatePresence>
      {itemId && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose} className="fixed inset-0 bg-black/20 z-40" />
          <motion.div
            initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed right-0 top-0 h-full w-full max-w-md bg-white z-50 shadow-2xl overflow-y-auto"
          >
            {loading ? (
              <div className="flex items-center justify-center h-full"><Loader2 size={24} className="animate-spin text-stone-400" /></div>
            ) : item ? (
              <div className="flex flex-col h-full">
                {/* Header */}
                <div className="flex items-center justify-between p-4 border-b border-stone-100 sticky top-0 bg-white z-10">
                  <h2 className="text-sm font-medium text-stone-900 truncate pr-4">{item.name}</h2>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {item.sourceUrl && (
                      <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="p-1.5 text-stone-400 hover:text-stone-700 transition-colors">
                        <ExternalLink size={15} />
                      </a>
                    )}
                    <button onClick={handleDelete} disabled={deleting} className="p-1.5 text-stone-400 hover:text-red-500 transition-colors disabled:opacity-40">
                      {deleting ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                    </button>
                    <button onClick={onClose} className="p-1.5 text-stone-400 hover:text-stone-700 transition-colors"><X size={15} /></button>
                  </div>
                </div>

                {/* Scraper warning */}
                <ScraperWarning missingFields={missingFields} error={scraperError} />

                {/* Main image */}
                <div className="aspect-square bg-stone-50 relative mt-3">
                  {currentImageUrl ? (
                    <img src={currentImageUrl} alt={item.name} className="w-full h-full object-contain p-4" />
                  ) : item.status === "PROCESSING" ? (
                    <div className="absolute inset-0 flex items-center justify-center gap-2">
                      <Loader2 size={20} className="animate-spin text-stone-400" />
                      <span className="text-sm text-stone-400">Processing...</span>
                    </div>
                  ) : (
                    // No image — show upload placeholder
                    <ImageUploadPlaceholder
                      itemId={itemId!}
                      onUploaded={(url) => {
                        if (url === "processing") {
                          void load()
                        } else {
                          setCurrentImageUrl(url)
                        }
                        onUpdated()
                      }}
                    />
                  )}
                  <div className={cn(
                    "absolute top-3 right-3 text-xs px-2 py-0.5 rounded-full font-medium",
                    item.status === "READY" ? "bg-green-100 text-green-700" :
                    item.status === "PROCESSING" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"
                  )}>
                    {item.status.toLowerCase()}
                  </div>
                </div>

                {/* Image picker — alternate images from scrape */}
                {item.sourceUrl && item.status === "READY" && currentImageUrl && (
                  <div className="border-b border-stone-100">
                    <ImagePicker itemId={itemId!} currentImageUrl={currentImageUrl}
                      onSwapped={(newUrl) => { setCurrentImageUrl(newUrl); onUpdated() }} />
                  </div>
                )}

                {/* AI description */}
                {item.aiDescription && (
                  <div className="px-4 py-3 border-b border-stone-100">
                    <p className="text-xs text-stone-400 mb-1">AI description</p>
                    <p className="text-sm text-stone-600">{item.aiDescription}</p>
                  </div>
                )}

                {/* Editable fields */}
                <div className="flex-1 p-4 space-y-5">
                  {/* Ownership */}
                  <div>
                    <label className="text-xs text-stone-400 mb-2 block">Status</label>
                    <div className="flex gap-2">
                      <button onClick={() => setOwnership("OWNED")}
                        className={cn("flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm transition-all",
                          ownership === "OWNED" ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-500 border-stone-200 hover:border-stone-400")}>
                        <ShoppingBag size={14} /> Owned
                      </button>
                      <button onClick={() => setOwnership("WISHLIST")}
                        className={cn("flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm transition-all",
                          ownership === "WISHLIST" ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-500 border-stone-200 hover:border-stone-400")}>
                        <Heart size={14} /> Wishlist
                      </button>
                    </div>
                  </div>

                  {/* Name */}
                  <div>
                    <label className={cn("text-xs mb-1 block", isMissingName ? "text-amber-600 font-medium" : "text-stone-400")}>
                      Name {isMissingName && "· please fill in"}
                    </label>
                    <input value={name} onChange={e => setName(e.target.value)}
                      className={cn("w-full text-sm border rounded-lg px-3 py-2 focus:outline-none focus:ring-1",
                        isMissingName ? "border-amber-300 focus:ring-amber-400 bg-amber-50" : "border-stone-200 focus:ring-stone-400")} />
                  </div>

                  {/* Brand */}
                  <div>
                    <label className={cn("text-xs mb-1 block", isMissingBrand ? "text-amber-600 font-medium" : "text-stone-400")}>
                      Brand {isMissingBrand && "· please fill in"}
                    </label>
                    <input value={brand} onChange={e => setBrand(e.target.value)} placeholder="Unknown"
                      className={cn("w-full text-sm border rounded-lg px-3 py-2 focus:outline-none focus:ring-1",
                        isMissingBrand ? "border-amber-300 focus:ring-amber-400 bg-amber-50" : "border-stone-200 focus:ring-stone-400")} />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-stone-400 mb-1 block">Category</label>
                      <select value={category} onChange={e => handleCategoryChange(e.target.value)}
                        className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-stone-400 bg-white">
                        {CATEGORIES.map(c => <option key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase()}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-stone-400 mb-1 block">Subcategory</label>
                      <select value={subcategory} onChange={e => setSubcategory(e.target.value)}
                        className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-stone-400 bg-white">
                        <option value="">— select —</option>
                        {subcategoryOptions.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                  </div>

                  {/* Colours */}
                  <div>
                    <label className="text-xs text-stone-400 mb-2 block">Colour</label>
                    <div className="grid grid-cols-6 gap-x-2.5 gap-y-3">
                      {COLOUR_PALETTE.map(colour => {
                        const isSelected = selectedColours.includes(colour.name)
                        const isLight = LIGHT_SWATCHES.includes(colour.name)
                        const insetColour = isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.55)"
                        const opacity = anyColourSelected && !isSelected ? 0.35 : 1
                        return (
                          <div key={colour.name} className="flex flex-col items-center gap-1.5">
                            <button onClick={() => toggleMulti(colour.name, selectedColours, setSelectedColours)} title={colour.name}
                              className="relative w-full aspect-square rounded-lg transition-all duration-200"
                              style={{ backgroundColor: colour.hex, opacity, boxShadow: isSelected ? `inset 0 0 0 2.5px ${insetColour}` : "none", border: isLight && !isSelected ? "1px solid #e7e5e4" : "none" }}>
                              {isSelected && <span className={cn("absolute inset-0 flex items-center justify-center", isLight ? "text-stone-700" : "text-white")}><Check size={11} strokeWidth={3} /></span>}
                            </button>
                            <span className={cn("text-[10px] capitalize leading-none transition-colors duration-200",
                              isSelected ? "text-stone-700 font-medium" : anyColourSelected ? "text-stone-300" : "text-stone-400")}>
                              {colour.name}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Seasons */}
                  <div>
                    <label className="text-xs text-stone-400 mb-1 block">Seasons</label>
                    <div className="flex gap-2 flex-wrap">
                      {SEASONS.map(s => (
                        <button key={s} onClick={() => toggleMulti(s, seasons, setSeasons)}
                          className={cn("text-xs px-2.5 py-1 rounded-full border transition-colors",
                            seasons.includes(s) ? "bg-stone-900 text-white border-stone-900" : "border-stone-200 text-stone-600 hover:border-stone-400")}>
                          {s.charAt(0) + s.slice(1).toLowerCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Occasions */}
                  <div>
                    <label className="text-xs text-stone-400 mb-1 block">Occasions</label>
                    <div className="flex gap-2 flex-wrap">
                      {OCCASIONS.map(o => (
                        <button key={o} onClick={() => toggleMulti(o, occasions, setOccasions)}
                          className={cn("text-xs px-2.5 py-1 rounded-full border transition-colors",
                            occasions.includes(o) ? "bg-stone-900 text-white border-stone-900" : "border-stone-200 text-stone-600 hover:border-stone-400")}>
                          {o.charAt(0) + o.slice(1).toLowerCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tags */}
                  <div>
                    <label className="text-xs text-stone-400 mb-1 block">Tags</label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {tags.map(t => (
                        <span key={t} className="flex items-center gap-1 text-xs bg-stone-100 text-stone-700 px-2 py-0.5 rounded-full">
                          {t}<button onClick={() => setTags(tags.filter(x => x !== t))} className="text-stone-400 hover:text-stone-700">×</button>
                        </span>
                      ))}
                    </div>
                    <input value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={addTag}
                      placeholder="Type a tag and press Enter"
                      className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-stone-400" />
                  </div>

                  {item.price && (
                    <div className="text-sm text-stone-500">
                      {item.currency} {Number(item.price).toFixed(2)}
                      {item.retailer && <span className="ml-2 text-stone-400">· {item.retailer}</span>}
                    </div>
                  )}
                </div>

                {/* Save */}
                <div className="p-4 border-t border-stone-100 sticky bottom-0 bg-white">
                  <button onClick={handleSave} disabled={saving}
                    className="w-full py-2.5 text-sm font-medium bg-stone-900 text-white rounded-xl hover:bg-stone-800 disabled:opacity-40 transition-colors flex items-center justify-center gap-2">
                    {saving ? <><Loader2 size={14} className="animate-spin" /> Saving...</>
                     : saved ? <><Check size={14} /> Saved</>
                     : "Save changes"}
                  </button>
                </div>
              </div>
            ) : null}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
