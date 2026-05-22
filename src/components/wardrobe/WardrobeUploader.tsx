"use client"

import { useState, useCallback, useRef, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Upload, Link, CheckCircle, Loader2, AlertCircle } from "lucide-react"
import { cn } from "@/lib/utils/cn"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"

type UploadMode = "drag" | "url"

interface UploadingItem {
  id: string
  name: string
  preview: string | null
  status: "uploading" | "processing" | "ready" | "error"
  error?: string
  itemId?: string
}

interface Toast {
  id: string
  message: string
  type: "success" | "error"
}

async function getAuthToken(): Promise<string | null> {
  const supabase = createSupabaseBrowserClient()
  const { data: { session } } = await supabase.auth.getSession()
  return session?.access_token ?? null
}

// Poll a clothing item until it leaves PROCESSING status
async function pollUntilReady(itemId: string, token: string, onReady: (id: string) => void) {
  const MAX = 60 // 2 minutes max
  for (let i = 0; i < MAX; i++) {
    await new Promise(r => setTimeout(r, 2000))
    try {
      const res = await fetch(`/api/wardrobe/item?id=${itemId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) continue
      const { item } = await res.json() as { item: { status: string } }
      if (item.status === "READY" || item.status === "ERROR") {
        onReady(itemId)
        return
      }
    } catch {
      continue
    }
  }
  // Timed out — open anyway so user can still review
  onReady(itemId)
}

interface WardrobeUploaderProps {
  onItemReady?: (itemId: string) => void  // called when an item finishes processing
  onComplete?: () => void
}

export function WardrobeUploader({ onItemReady, onComplete }: WardrobeUploaderProps) {
  const [mode, setMode] = useState<UploadMode>("drag")
  const [isDragOver, setIsDragOver] = useState(false)
  const [urlInput, setUrlInput] = useState("")
  const [items, setItems] = useState<UploadingItem[]>([])
  const [importing, setImporting] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const updateItem = useCallback((id: string, updates: Partial<UploadingItem>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...updates } : i)))
  }, [])

  // Auto-remove completed items from queue after a short delay
  useEffect(() => {
    const readyOrErrored = items.filter(i => i.status === "ready" || i.status === "error")
    if (readyOrErrored.length === 0) return
    const timer = setTimeout(() => {
      setItems(prev => prev.filter(i => i.status !== "ready"))
    }, 800)
    return () => clearTimeout(timer)
  }, [items])

  function addToast(message: string, type: "success" | "error") {
    const id = Math.random().toString(36).slice(2)
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 6000)
  }

  const uploadFile = useCallback(async (file: File) => {
    const tempId = Math.random().toString(36).slice(2)
    const preview = URL.createObjectURL(file)

    setItems(prev => [{ id: tempId, name: file.name, preview, status: "uploading" }, ...prev])

    try {
      const token = await getAuthToken()
      const formData = new FormData()
      formData.append("file", file)

      const response = await fetch("/api/wardrobe/upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      })

      if (!response.ok) {
        const err = await response.json() as { error?: string }
        throw new Error(err.error ?? "Upload failed")
      }

      const { itemId } = await response.json() as { itemId: string }
      updateItem(tempId, { status: "processing", itemId })

      // Poll for completion then open the drawer
      if (token) {
        void pollUntilReady(itemId, token, (id) => {
          updateItem(tempId, { status: "ready" })
          onComplete?.()
          onItemReady?.(id)
        })
      }
    } catch (err) {
      updateItem(tempId, {
        status: "error",
        error: err instanceof Error ? err.message : "Upload failed",
      })
      addToast("Upload failed — please try again", "error")
    }
  }, [updateItem, onComplete, onItemReady])

  const handleFiles = useCallback((files: FileList | File[]) => {
    Array.from(files).filter(f => f.type.startsWith("image/")).forEach(uploadFile)
  }, [uploadFile])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    handleFiles(e.dataTransfer.files)
  }, [handleFiles])

  const handleUrlImport = useCallback(async () => {
    const url = urlInput.trim()
    if (!url || importing) return

    const tempId = Math.random().toString(36).slice(2)
    setItems(prev => [{ id: tempId, name: url, preview: null, status: "uploading" }, ...prev])
    setUrlInput("")
    setImporting(true)

    try {
      const token = await getAuthToken()
      if (!token) throw new Error("Not logged in — please refresh and sign in again")

      const response = await fetch("/api/wardrobe/importurl", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url }),
      })

      if (!response.ok) {
        const err = await response.json() as { error?: string }
        throw new Error(err.error ?? "Import failed")
      }

      const { importId } = await response.json() as { importId: string }
      updateItem(tempId, { status: "processing", itemId: importId })

      // Poll the import record to find the created clothing item, then open drawer
      void pollForImportedItem(importId, token, (clothingItemId) => {
        updateItem(tempId, { status: "ready" })
        onComplete?.()
        onItemReady?.(clothingItemId)
      })
    } catch (err) {
      updateItem(tempId, {
        status: "error",
        error: err instanceof Error ? err.message : "Import failed",
      })
      addToast(err instanceof Error ? err.message : "Import failed", "error")
    } finally {
      setImporting(false)
    }
  }, [urlInput, importing, updateItem, onComplete, onItemReady])

  const activeItems = items.filter(i => i.status === "uploading" || i.status === "processing")

  return (
    <div className="space-y-4">
      {/* Mode toggle */}
      <div className="flex gap-1 p-1 bg-stone-100 rounded-lg w-fit">
        {(["drag", "url"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)}
            className={cn(
              "px-3 py-1.5 text-sm rounded-md transition-all duration-150",
              mode === m ? "bg-white text-stone-900 shadow-sm font-medium" : "text-stone-500 hover:text-stone-700"
            )}>
            {m === "drag" ? "Upload" : "Import URL"}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {mode === "drag" ? (
          <motion.div key="dropzone"
            initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            onDragOver={(e) => { e.preventDefault(); setIsDragOver(true) }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "relative border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-colors duration-150",
              isDragOver ? "border-stone-400 bg-stone-100" : "border-stone-200 hover:border-stone-300 hover:bg-stone-50"
            )}
          >
            <input ref={fileInputRef} type="file" accept="image/*" multiple className="sr-only"
              onChange={(e) => e.target.files && handleFiles(e.target.files)} />
            <Upload className={cn("mx-auto mb-3 transition-colors", isDragOver ? "text-stone-700" : "text-stone-300")} size={32} />
            <p className="text-sm font-medium text-stone-700">
              Drop images here or <span className="underline underline-offset-2">browse</span>
            </p>
            <p className="text-xs text-stone-400 mt-1">JPEG, PNG, WebP · up to 20MB · multiple files supported</p>
          </motion.div>
        ) : (
          <motion.div key="url-import"
            initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="flex gap-2"
          >
            <div className="flex-1 relative">
              <Link size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input type="url" value={urlInput} onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleUrlImport()}
                placeholder="Paste a product URL from any retailer..."
                className="w-full pl-8 pr-3 py-2.5 text-sm border border-stone-200 rounded-lg bg-white placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-stone-400" />
            </div>
            <button onClick={handleUrlImport} disabled={!urlInput.trim() || importing}
              className="px-4 py-2.5 text-sm font-medium bg-stone-900 text-white rounded-lg hover:bg-stone-800 disabled:opacity-40 transition-colors">
              {importing ? "Importing..." : "Import"}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active upload queue */}
      <AnimatePresence>
        {activeItems.map((item) => (
          <motion.div key={item.id}
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="flex items-center gap-3 p-2.5 bg-white border border-stone-100 rounded-lg">
              <div className="w-10 h-10 bg-stone-100 rounded-md overflow-hidden flex-shrink-0 flex items-center justify-center">
                {item.preview
                  ? <img src={item.preview} alt="" className="w-full h-full object-cover" />
                  : <Link size={14} className="text-stone-300" />
                }
              </div>
              <p className="flex-1 text-sm text-stone-600 truncate min-w-0">
                {item.name.length > 55 ? item.name.slice(0, 55) + "…" : item.name}
              </p>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <Loader2 size={14} className="text-stone-400 animate-spin" />
                <span className="text-xs text-stone-400">
                  {item.status === "uploading" ? "Uploading..." : "Processing..."}
                </span>
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      {/* Toasts */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={{ type: "spring", damping: 24, stiffness: 300 }}
              className={cn(
                "flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-auto",
                toast.type === "success" ? "bg-stone-900 text-white" : "bg-red-600 text-white"
              )}
            >
              {toast.type === "success" ? <CheckCircle size={15} className="flex-shrink-0" /> : <AlertCircle size={15} className="flex-shrink-0" />}
              {toast.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

// Poll a WardrobeImport record until it has a clothingItemId, then poll that item until READY
async function pollForImportedItem(importId: string, token: string, onReady: (clothingItemId: string) => void) {
  const MAX = 60
  let clothingItemId: string | null = null

  // First wait for the import to link to a clothing item
  for (let i = 0; i < MAX; i++) {
    await new Promise(r => setTimeout(r, 2000))
    try {
      const res = await fetch(`/api/wardrobe/importurl?id=${importId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) continue
      const data = await res.json() as { clothingItemId?: string }
      if (data.clothingItemId) {
        clothingItemId = data.clothingItemId
        break
      }
    } catch { continue }
  }

  if (!clothingItemId) return

  // Then wait for the clothing item to finish processing
  await pollUntilReady(clothingItemId, token, onReady)
}
