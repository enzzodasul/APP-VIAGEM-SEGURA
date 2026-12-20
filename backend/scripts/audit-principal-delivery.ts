import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const delivery = await prisma.delivery.findUnique({
    where: { id: "90128dd4-c5f2-4299-8409-4d01b3ddfe18" },
    include: {
      events: { orderBy: { createdAt: "asc" } },
      trackingSessions: {
        orderBy: { startedAt: "desc" },
        include: { samples: { take: 5, orderBy: { capturedAt: "desc" } } },
      },
    },
  });
  const sr = await prisma.serviceRequest.findUnique({
    where: { id: "b8a4504f-008b-487b-9a3a-d0594436c633" },
  });
  console.log(JSON.stringify({ delivery, serviceRequest: sr }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
