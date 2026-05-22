-- Run this after `prisma migrate dev` or `prisma db push`
-- Creates an HNSW index on the embedding column for fast cosine similarity search.
-- HNSW is the correct choice over IVFFlat for smaller datasets and is faster at query time.

CREATE EXTENSION IF NOT EXISTS vector;

-- HNSW index: m=16 (connections per layer), ef_construction=64 (build quality)
-- operator class: vector_cosine_ops (cosine distance, best for CLIP embeddings)
CREATE INDEX CONCURRENTLY IF NOT EXISTS clothing_items_embedding_hnsw
ON clothing_items
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Also useful: a partial index for items that have embeddings
-- This avoids scanning NULL rows during similarity queries
CREATE INDEX IF NOT EXISTS clothing_items_with_embeddings
ON clothing_items (user_id)
WHERE embedding IS NOT NULL AND status = 'READY';
