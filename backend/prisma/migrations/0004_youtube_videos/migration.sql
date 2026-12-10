-- Videos can also be YouTube links: played in YouTube's own player, nothing stored here.
ALTER TABLE "Video" ADD COLUMN "sourceType" TEXT NOT NULL DEFAULT 'file';
ALTER TABLE "Video" ADD COLUMN "externalId" TEXT;
ALTER TABLE "Video" ADD COLUMN "externalThumbnailUrl" TEXT;
