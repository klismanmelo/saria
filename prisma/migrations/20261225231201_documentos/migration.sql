-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('PDF', 'TXT', 'MARKDOWN');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('PROCESSING', 'READY', 'FAILED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ContextKind" ADD VALUE 'QUALITY';
ALTER TYPE "ContextKind" ADD VALUE 'RULE';
ALTER TYPE "ContextKind" ADD VALUE 'PROCESS';

-- CreateTable
CREATE TABLE "project_document" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "authorId" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "fileName" TEXT NOT NULL,
    "type" "DocumentType" NOT NULL,
    "size" INTEGER NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'PROCESSING',
    "failure" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_file" (
    "documentId" UUID NOT NULL,
    "bytes" BYTEA NOT NULL,

    CONSTRAINT "document_file_pkey" PRIMARY KEY ("documentId")
);

-- CreateTable
CREATE TABLE "document_chunk" (
    "documentId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "projectId" UUID NOT NULL,
    "page" INTEGER,
    "section" TEXT,
    "text" TEXT NOT NULL,
    "search" tsvector,

    CONSTRAINT "document_chunk_pkey" PRIMARY KEY ("documentId","position")
);

-- CreateIndex
CREATE INDEX "project_document_projectId_createdAt_idx" ON "project_document"("projectId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "document_chunk_projectId_idx" ON "document_chunk"("projectId");

-- CreateIndex
CREATE INDEX "document_chunk_search_idx" ON "document_chunk" USING GIN ("search");

-- AddForeignKey
ALTER TABLE "project_document" ADD CONSTRAINT "project_document_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_document" ADD CONSTRAINT "project_document_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_file" ADD CONSTRAINT "document_file_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "project_document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunk" ADD CONSTRAINT "document_chunk_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "project_document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Palavras em português, com e sem acento, para “autenticacao” encontrar “autenticação”.
CREATE FUNCTION document_search(content TEXT) RETURNS tsvector
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$
    SELECT to_tsvector('pg_catalog.portuguese', coalesce(content, ''))
      || to_tsvector('pg_catalog.portuguese', translate(lower(coalesce(content, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'))
  $$;

CREATE FUNCTION document_chunk_search() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
    BEGIN
      NEW.search := setweight(document_search(NEW.section), 'A') || document_search(NEW.text);
      RETURN NEW;
    END
  $$;

CREATE TRIGGER document_chunk_search BEFORE INSERT OR UPDATE ON "document_chunk"
  FOR EACH ROW EXECUTE FUNCTION document_chunk_search();
