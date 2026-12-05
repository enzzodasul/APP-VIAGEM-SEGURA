import "dotenv/config";
import { MembershipRole, MembershipStatus, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DEV_ORG_ID = "00000000-0000-4000-8000-000000000001";
const DEV_USER_ID = "59d8ea09-fb55-42bd-af1d-8167f1c84586";
const DEV_DRIVER_USER_ID = "73bbf328-50f5-40f5-839f-4b85e409afa8";
const DEV_CUSTOMER_USER_ID = "56fc3670-6db7-4ab1-b235-f37de418d514";
const DEV_CUSTOMER_PROFILE_ID = "00000000-0000-4000-8000-000000000020";
const DEV_DRIVER_PROFILE_ID = "00000000-0000-4000-8000-000000000021";
const DEV_CUSTOMER2_PROFILE_ID = "00000000-0000-4000-8000-000000000022";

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

  const driverUser = await prisma.user.upsert({
    where: { email: "dev.driver@viagemrastreada.local" },
    update: { fullName: "Driver Dev" },
    create: {
      id: DEV_DRIVER_USER_ID,
      oidcSubject: DEV_DRIVER_USER_ID,
      email: "dev.driver@viagemrastreada.local",
      fullName: "Driver Dev",
    },
  });

  await prisma.membership.upsert({
    where: {
      userId_organizationId: {
        userId: driverUser.id,
        organizationId: org.id,
      },
    },
    update: {
      role: MembershipRole.DRIVER,
      status: MembershipStatus.ACTIVE,
    },
    create: {
      userId: driverUser.id,
      organizationId: org.id,
      role: MembershipRole.DRIVER,
      status: MembershipStatus.ACTIVE,
    },
  });

  const driverProfile = await prisma.driverProfile.upsert({
    where: {
      userId_organizationId: {
        userId: driverUser.id,
        organizationId: org.id,
      },
    },
    update: {
      isApproved: true,
    },
    create: {
      id: DEV_DRIVER_PROFILE_ID,
      userId: driverUser.id,
      organizationId: org.id,
      displayName: "Motorista Dev",
      username: "dev-driver",
      connectionCode: "DEV-DRV-001",
      isApproved: true,
      isOnline: false,
    },
  });

  const customerUser = await prisma.user.upsert({
    where: { email: "dev.customer@viagemrastreada.local" },
    update: { fullName: "Customer Dev" },
    create: {
      id: DEV_CUSTOMER_USER_ID,
      oidcSubject: DEV_CUSTOMER_USER_ID,
      email: "dev.customer@viagemrastreada.local",
      fullName: "Customer Dev",
    },
  });

  await prisma.membership.upsert({
    where: {
      userId_organizationId: {
        userId: customerUser.id,
        organizationId: org.id,
      },
    },
    update: {
      role: MembershipRole.CUSTOMER,
      status: MembershipStatus.ACTIVE,
    },
    create: {
      userId: customerUser.id,
      organizationId: org.id,
      role: MembershipRole.CUSTOMER,
      status: MembershipStatus.ACTIVE,
    },
  });

  const customer2Profile = await prisma.customerProfile.upsert({
    where: {
      userId_organizationId: {
        userId: customerUser.id,
        organizationId: org.id,
      },
    },
    update: {},
    create: {
      id: DEV_CUSTOMER2_PROFILE_ID,
      userId: customerUser.id,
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
    driverUserId: driverUser.id,
    driverProfileId: driverProfile.id,
    customer2UserId: customerUser.id,
    customer2ProfileId: customer2Profile.id,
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
