-- The size depends on the configured embedding model. A vector index would need a fixed size again.
ALTER TABLE "submission_embeddings" ALTER COLUMN "embedding" TYPE vector;
