-- CreateTable
CREATE TABLE IF NOT EXISTS "DeliveryMessage" (
    "id" UUID NOT NULL,
    "deliveryId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "senderUserId" UUID NOT NULL,
    "senderRole" "MembershipRole" NOT NULL,
    "content" VARCHAR(1000) NOT NULL,
    "idempotencyKey" VARCHAR(128),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DeliveryMessage_deliveryId_createdAt_idx" ON "DeliveryMessage"("deliveryId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DeliveryMessage_senderUserId_idx" ON "DeliveryMessage"("senderUserId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryMessage_deliveryId_senderUserId_idempotencyKey_key" ON "DeliveryMessage"("deliveryId", "senderUserId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "DeliveryMessage" ADD CONSTRAINT "DeliveryMessage_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryMessage" ADD CONSTRAINT "DeliveryMessage_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
