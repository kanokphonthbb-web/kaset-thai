-- CreateTable
CREATE TABLE IF NOT EXISTS "EnvSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "sourceDate" TEXT NOT NULL,
    "dataJson" TEXT NOT NULL,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EnvSnapshot_kind_key_sourceDate_idx" ON "EnvSnapshot"("kind", "key", "sourceDate");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "EnvSnapshot_source_kind_key_sourceDate_key" ON "EnvSnapshot"("source", "kind", "key", "sourceDate");
