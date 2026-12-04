import "dotenv/config";
import { MembershipRole, MembershipStatus, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DEV_ORG_ID = "00000000-0000-4000-8000-000000000001";
const DEV_USER_ID = "59d8ea09-fb55-42bd-af1d-8167f1c84586";
const DEV_CUSTOMER_PROFILE_ID = "00000000-0000-4000-8000-000000000020";

async function main() {
  const org = await prisma.organization.upsert({
    where: { id: DEV_ORG_ID },
    update: { name: "Organização Dev Viagem Rastreada" },
    create: {
      id: DEV_ORG_ID,
      name: "Organização Dev Viagem Rastreada",
      slug: "viagem-rastreada-dev",
    },
  });

  const user = await prisma.user.upsert({
    where: { email: "dev.admin@viagemrastreada.local" },
    update: { fullName: "Admin Dev" },
    create: {
      id: DEV_USER_ID,
      oidcSubject: DEV_USER_ID,
      email: "dev.admin@viagemrastreada.local",
      fullName: "Admin Dev",
    },
  });

  const membership = await prisma.membership.upsert({
    where: {
      userId_organizationId: {
        userId: user.id,
        organizationId: org.id,
      },
    },
    update: {
      role: MembershipRole.ADMIN,
      status: MembershipStatus.ACTIVE,
    },
    create: {
      userId: user.id,
      organizationId: org.id,
      role: MembershipRole.ADMIN,
      status: MembershipStatus.ACTIVE,
    },
  });

  const customerProfile = await prisma.customerProfile.upsert({
    where: {
      userId_organizationId: {
        userId: user.id,
        organizationId: org.id,
      },
    },
    update: {},
    create: {
      id: DEV_CUSTOMER_PROFILE_ID,
      userId: user.id,
      organizationId: org.id,
    },
  });

  console.log("Seed de desenvolvimento concluído:", {
    organizationId: org.id,
    userId: user.id,
    email: user.email,
    membershipRole: membership.role,
    membershipStatus: membership.status,
    customerProfileId: customerProfile.id,
  });
}

main()
  .catch((err) => {
    console.error("Erro ao executar seed de desenvolvimento:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
