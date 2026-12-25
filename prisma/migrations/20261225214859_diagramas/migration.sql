-- CreateEnum
CREATE TYPE "VersionReason" AS ENUM ('AUTO', 'MANUAL', 'RESTORE');

-- CreateTable
CREATE TABLE "diagram" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "lastSaveId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "diagram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagram_version" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "diagramId" UUID NOT NULL,
    "authorId" UUID,
    "reason" "VersionReason" NOT NULL,
    "name" TEXT,
    "revision" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diagram_version_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "diagram_projectId_updatedAt_idx" ON "diagram"("projectId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "diagram_version_diagramId_createdAt_idx" ON "diagram_version"("diagramId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "diagram" ADD CONSTRAINT "diagram_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagram_version" ADD CONSTRAINT "diagram_version_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagram"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagram_version" ADD CONSTRAINT "diagram_version_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
