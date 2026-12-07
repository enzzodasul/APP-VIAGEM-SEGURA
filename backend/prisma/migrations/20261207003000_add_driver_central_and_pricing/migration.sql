-- AlterTable
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "pricingMode" TEXT NOT NULL DEFAULT 'PER_KM';
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "pricePerKmCents" INTEGER NOT NULL DEFAULT 250;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "minimumFeeCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "scheduleJson" JSONB;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriverVehicle" (
    "id" UUID NOT NULL,
    "driverProfileId" UUID NOT NULL,
    "vehicleType" VARCHAR(40) NOT NULL,
    "brand" VARCHAR(60) NOT NULL,
    "model" VARCHAR(60) NOT NULL,
    "year" INTEGER,
    "color" VARCHAR(30),
    "plateNumber" VARCHAR(20),
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriverVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriverVehicle_driverProfileId_isActive_idx" ON "DriverVehicle"("driverProfileId", "isActive");

-- AddForeignKey
ALTER TABLE "DriverVehicle" ADD CONSTRAINT "DriverVehicle_driverProfileId_fkey" FOREIGN KEY ("driverProfileId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
