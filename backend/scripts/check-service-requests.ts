import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const ids = [
    "b8a4504f-008b-487b-9a3a-d0594436c633",
    "b50cd81c-dc6f-497c-9d1d-fef94950a4ca",
  ];
  const requests = await prisma.serviceRequest.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      organizationId: true,
      requesterUserId: true,
      driverProfileId: true,
      status: true,
      deliveryId: true,
      createdAt: true,
      respondedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
  console.log(JSON.stringify({ requests }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
