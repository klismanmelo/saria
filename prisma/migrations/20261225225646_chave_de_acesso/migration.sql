-- CreateEnum
CREATE TYPE "SuggestionOrigin" AS ENUM ('CHAT', 'MCP');

-- AlterTable
ALTER TABLE "suggestion" ADD COLUMN     "origin" "SuggestionOrigin" NOT NULL DEFAULT 'CHAT';

-- CreateTable
CREATE TABLE "access_key" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "access_key_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "access_key_hash_key" ON "access_key"("hash");

-- CreateIndex
CREATE INDEX "access_key_userId_idx" ON "access_key"("userId");

-- AddForeignKey
ALTER TABLE "access_key" ADD CONSTRAINT "access_key_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
