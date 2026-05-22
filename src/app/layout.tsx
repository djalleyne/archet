import type { Metadata } from "next"
import { GeistSans } from "geist/font/sans"
import { GeistMono } from "geist/font/mono"
import { TrpcProvider } from "@/lib/trpc/provider"
import "@/styles/globals.css"

export const metadata: Metadata = {
  title: { default: "Archet", template: "%s — Archet" },
  description: "Your intelligent wardrobe, elevated.",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAFAF9" },
    { media: "(prefers-color-scheme: dark)", color: "#0C0A09" },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="bg-stone-50 text-stone-900 antialiased font-sans">
        <TrpcProvider>{children}</TrpcProvider>
      </body>
    </html>
  )
}
