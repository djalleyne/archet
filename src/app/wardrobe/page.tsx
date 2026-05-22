"use client"

import { useState, useCallback } from "react"
import { WardrobeUploader } from "@/components/wardrobe/WardrobeUploader"
import { WardrobeGrid } from "@/components/wardrobe/WardrobeGrid"
import { ItemDrawer } from "@/components/wardrobe/ItemDrawer"
import { TrpcProvider } from "@/lib/trpc/provider"

export default function WardrobePage() {
  const [pendingDrawerItemId, setPendingDrawerItemId] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const handleItemReady = useCallback((itemId: string) => {
    // Refresh the grid so the new item appears
    setRefreshKey(k => k + 1)
    // Open the drawer so user can review and confirm details
    setPendingDrawerItemId(itemId)
  }, [])

  const handleGridRefresh = useCallback(() => {
    setRefreshKey(k => k + 1)
  }, [])

  return (
    <TrpcProvider>
      <main className="max-w-6xl mx-auto px-4 py-8 space-y-10">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-stone-900">Wardrobe</h1>
            <p className="text-stone-500 text-sm mt-0.5">Your complete clothing catalogue</p>
          </div>
        </div>

        <WardrobeUploader
          onItemReady={handleItemReady}
          onComplete={handleGridRefresh}
        />

        <WardrobeGrid key={refreshKey} />

        {/* Auto-open drawer when a new item finishes processing */}
        <ItemDrawer
          itemId={pendingDrawerItemId}
          onClose={() => setPendingDrawerItemId(null)}
          onDeleted={() => {
            setPendingDrawerItemId(null)
            setRefreshKey(k => k + 1)
          }}
          onUpdated={() => setRefreshKey(k => k + 1)}
        />
      </main>
    </TrpcProvider>
  )
}
