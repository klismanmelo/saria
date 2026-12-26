-- CreateEnum
CREATE TYPE "SimulationOutcome" AS ENUM ('COMPLETED', 'FAILED', 'STOPPED');

-- CreateTable
CREATE TABLE "simulation" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "diagramId" UUID NOT NULL,
    "authorId" UUID,
    "name" TEXT NOT NULL,
    "inputs" JSONB NOT NULL,
    "failures" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "simulation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "simulation_execution" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "diagramId" UUID NOT NULL,
    "authorId" UUID,
    "scenario" TEXT,
    "revision" INTEGER NOT NULL,
    "engineVersion" INTEGER NOT NULL,
    "flow" JSONB NOT NULL,
    "failures" JSONB NOT NULL,
    "outcome" "SimulationOutcome" NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "simulation_execution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "simulation_diagramId_name_key" ON "simulation"("diagramId", "name");

-- CreateIndex
CREATE INDEX "simulation_execution_diagramId_createdAt_idx" ON "simulation_execution"("diagramId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "simulation" ADD CONSTRAINT "simulation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulation" ADD CONSTRAINT "simulation_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagram"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulation" ADD CONSTRAINT "simulation_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulation_execution" ADD CONSTRAINT "simulation_execution_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulation_execution" ADD CONSTRAINT "simulation_execution_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagram"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulation_execution" ADD CONSTRAINT "simulation_execution_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
