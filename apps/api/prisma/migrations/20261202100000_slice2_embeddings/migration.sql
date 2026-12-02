-- Slice 2 stores vectors from the default local model (384 dimensions).
-- Slice 1 never wrote embeddings, so the old vector(1536) column is replaced.
-- The HNSW index name matches @@index([embedding], map: "chunks_embedding_hnsw_idx")
-- in schema.prisma. Prisma cannot emit USING hnsw; this SQL is the access method.

CREATE TYPE "document_status" AS ENUM ('QUEUED', 'PROCESSING', 'READY', 'FAILED');

ALTER TABLE "documents" ADD COLUMN "body" TEXT NOT NULL DEFAULT '';
ALTER TABLE "documents" ADD COLUMN "status" "document_status" NOT NULL DEFAULT 'QUEUED';
ALTER TABLE "documents" ADD COLUMN "error_message" TEXT;

CREATE INDEX "documents_status_idx" ON "documents"("status");

ALTER TABLE "chunks" ADD COLUMN "heading_path" TEXT NOT NULL DEFAULT '';
ALTER TABLE "chunks" ADD COLUMN "embedding_model" TEXT;
ALTER TABLE "chunks" ADD COLUMN "embedding_dim" INTEGER;

ALTER TABLE "chunks" DROP COLUMN "embedding";
ALTER TABLE "chunks" ADD COLUMN "embedding" vector(384);

CREATE INDEX "chunks_embedding_hnsw_idx" ON "chunks" USING hnsw ("embedding" vector_cosine_ops);
