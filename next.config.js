/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.r2.cloudflarestorage.com" },
      { protocol: "https", hostname: "**.supabase.co" },
      // Allow common retailer domains for imported product images
      { protocol: "https", hostname: "**.asos.com" },
      { protocol: "https", hostname: "**.zara.com" },
      { protocol: "https", hostname: "**.cos.com" },
      { protocol: "https", hostname: "**.arket.com" },
      { protocol: "https", hostname: "**.net-a-porter.com" },
      { protocol: "https", hostname: "**.ssense.com" },
    ],
  },
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client", "prisma", "sharp"],
  },
}

module.exports = nextConfig
