-- Storage limit per organization in MB (NULL = unlimited). Existing and new orgs start at 10 GB.
ALTER TABLE "Organization" ADD COLUMN "storageQuotaMb" INTEGER DEFAULT 10240;

-- Background conversion of uploads into 1080p / 720p versions
ALTER TABLE "Video" ADD COLUMN "processingStatus" TEXT NOT NULL DEFAULT 'none';
ALTER TABLE "Video" ADD COLUMN "processingError" TEXT;
ALTER TABLE "Video" ADD COLUMN "renditions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Video" ADD COLUMN "renditionsBytes" BIGINT NOT NULL DEFAULT 0;

-- Videos uploaded before conversion existed get converted once on the next start
UPDATE "Video" SET "processingStatus" = 'queued';
