import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const assignments = await prisma.deliveryAssignment.findMany({
    where: {
      driverId: "a6f965c0-b435-4b7f-94a6-d0b92f707054",
      status: "ACCEPTED",
      delivery: {
        status: {
          in: ["CREATED", "READY", "DISPATCHED", "IN_TRANSIT"],
        },
      },
    },
    include: {
      delivery: {
        select: {
          id: true,
          status: true,
          organizationId: true,
          customerId: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
    orderBy: { assignedAt: "desc" },
  });

  console.log(JSON.stringify({ activeCount: assignments.length, assignments }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
