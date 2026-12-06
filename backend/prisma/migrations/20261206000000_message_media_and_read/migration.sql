-- Photo/video attachments and read tracking for chat messages.
-- Additive only: old application code ignores the new columns, so this can be
-- applied before the new backend is deployed.
ALTER TABLE "Message"
  ADD COLUMN "mediaUrl" TEXT,
  ADD COLUMN "mediaType" TEXT,
  ADD COLUMN "readAt" TIMESTAMP(3);

-- Existing messages count as already read, so nobody gets a flood of "unread".
UPDATE "Message" SET "readAt" = "createdAt";

CREATE INDEX "Message_exhibitorId_collectorId_idx" ON "Message"("exhibitorId", "collectorId");
