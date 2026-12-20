import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const conns = await prisma.driverConnection.findMany({
    take: 5,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      driverProfileId: true,
      customerUserId: true,
      createdAt: true,
      respondedAt: true,
    },
  });
  console.log(JSON.stringify({ conns }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
