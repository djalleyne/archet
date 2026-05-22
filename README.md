# Archet

AI-powered wardrobe OS. Catalogue your clothing, build outfits, and get intelligent recommendations.

---

## Tech stack

| Layer | Choice |
|-------|--------|
| Frontend | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS |
| API | tRPC v11 with superjson |
| Database | PostgreSQL + pgvector (Supabase hosted) |
| ORM | Prisma |
| Auth | Supabase Auth (email + Google OAuth) |
| Storage | Cloudflare R2 |
| Background jobs | Inngest |
| AI tagging | GPT-4o Vision |
| Visual similarity | CLIP via Replicate |
| Background removal | Remove.bg + Replicate fallback |
| Deployment | Vercel |

---

## Getting started

### 1. Clone and install

```bash
git clone https://github.com/your-org/archet.git
cd archet
npm install
```

### 2. Set up environment variables

```bash
cp .env.example .env.local
```

Fill in all values. See the comments in `.env.example` for where to get each key.

### 3. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com)
2. Enable pgvector: go to SQL Editor and run:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
3. Copy your project URL and anon key into `.env.local`
4. Enable Google OAuth provider in Supabase Auth settings
5. Add `http://localhost:3000/auth/callback` to the allowed redirect URLs

### 4. Set up the database

```bash
# Generate Prisma client
npm run db:generate

# Push schema to Supabase (use db:migrate for production)
npm run db:push

# Create the vector index
# Paste the contents of prisma/vector-index.sql into the Supabase SQL Editor and run it
```

### 5. Set up Cloudflare R2

1. Create an R2 bucket named `archet-images`
2. Set up a custom domain for public access (or use the R2.dev subdomain)
3. Create an API token with R2 read/write permissions
4. Add your credentials to `.env.local`

### 6. Run the development server

```bash
npm run dev
```

### 7. Run Inngest locally (for background jobs)

In a separate terminal:
```bash
npx inngest-cli@latest dev
```

This starts the Inngest dev server at `http://localhost:8288`, which your app connects to automatically in development.

---

## Project structure

```
src/
├── app/                    # Next.js App Router
│   ├── auth/               # Login, signup, OAuth callback
│   ├── wardrobe/           # Main wardrobe view
│   ├── outfits/            # Outfit builder (Phase 2)
│   ├── discover/           # AI recommendations (Phase 2)
│   └── api/
│       ├── trpc/           # tRPC handler
│       ├── wardrobe/       # File upload endpoint
│       └── jobs/inngest/   # Inngest job handler
├── components/
│   ├── wardrobe/           # WardrobeGrid, WardrobeUploader, ClothingCard
│   ├── outfit-builder/     # Phase 2
│   └── ui/                 # Shared design system components
├── lib/
│   ├── ai/                 # GPT-4o tagging, CLIP embeddings
│   ├── image/              # Sharp processing, BG removal, R2 upload
│   ├── inngest/            # Job functions and client
│   ├── scraper/            # URL import scraper
│   ├── supabase/           # Browser and server Supabase clients
│   └── trpc/               # tRPC client and provider
├── server/
│   ├── routers/            # tRPC routers (wardrobe, outfits, ai, billing)
│   └── trpc/               # Context and procedure builders
├── types/                  # Shared TypeScript types
└── prisma/
    └── schema.prisma
```

---

## Key architectural decisions

**Why tRPC instead of a REST API?**
tRPC gives us end-to-end type safety between the Next.js frontend and backend with zero code generation. Adding a new API procedure is one file change, and the client types update automatically.

**Why Inngest instead of a custom queue?**
Inngest handles retries, step-level checkpointing, concurrency controls, and observability out of the box. The image pipeline has 8 sequential steps — if step 6 (CLIP embedding) fails, Inngest retries only that step, not the entire pipeline.

**Why store CLIP embeddings in pgvector instead of Pinecone?**
At early scale (<100k items), pgvector with an HNSW index is fast enough and keeps the stack simpler. The HNSW index is created in `prisma/vector-index.sql`. Migrating to Pinecone later is straightforward — the embedding generation code is unchanged.

**Why Cloudflare R2 instead of Supabase Storage?**
R2 has no egress fees, which matters when serving clothing images to users frequently. Supabase Storage is fine for auth assets but expensive for high-traffic image serving.

---

## Environment variables reference

See `.env.example` for the full list with comments.

---

## Deployment

### Vercel

1. Import the repository in Vercel
2. Set all environment variables from `.env.example`
3. Deploy

### Inngest in production

Register your production Inngest endpoint:
```bash
npx inngest-cli@latest deploy --url https://your-app.vercel.app/api/jobs/inngest
```

---

## Roadmap

| Phase | Weeks | Focus |
|-------|-------|-------|
| 1 — MVP | 1–8 | Wardrobe upload, URL import, AI tagging |
| 2 — Outfits | 9–14 | Drag-and-drop outfit builder, AI suggestions |
| 3 — Recommendations | 15–22 | Colour harmony, retailer search, gap analysis |
| 4 — Try-On | 23–34 | AI virtual try-on (FAL.ai IDM-VTON) |
