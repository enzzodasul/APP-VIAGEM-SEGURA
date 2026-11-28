import { MembershipRole, MembershipStatus, PrismaClient, VehicleType } from "@prisma/client";

export async function seedTestDatabase(prisma: PrismaClient) {
  const org = await prisma.organization.upsert({
    where: { slug: "test-org" },
    update: {},
    create: {
      name: "Test Logistics Org",
      slug: "test-org",
    },
  });

  const adminUser = await prisma.user.upsert({
    where: { oidcSubject: "test-admin-sub" },
    update: {},
    create: {
      oidcSubject: "test-admin-sub",
      email: "admin@test.local",
      fullName: "Test Admin",
    },
  });

  const driverUser = await prisma.user.upsert({
    where: { oidcSubject: "test-driver-sub" },
    update: {},
    create: {
      oidcSubject: "test-driver-sub",
      email: "driver@test.local",
      fullName: "Test Driver",
    },
  });

  const customerUser = await prisma.user.upsert({
    where: { oidcSubject: "test-customer-sub" },
    update: {},
    create: {
      oidcSubject: "test-customer-sub",
      email: "customer@test.local",
      fullName: "Test Customer",
    },
  });

  await prisma.membership.upsert({
    where: { userId_organizationId: { userId: adminUser.id, organizationId: org.id } },
    update: { status: MembershipStatus.ACTIVE, role: MembershipRole.ADMIN },
    create: { userId: adminUser.id, organizationId: org.id, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
  });

  await prisma.membership.upsert({
    where: { userId_organizationId: { userId: driverUser.id, organizationId: org.id } },
    update: { status: MembershipStatus.ACTIVE, role: MembershipRole.DRIVER },
    create: { userId: driverUser.id, organizationId: org.id, role: MembershipRole.DRIVER, status: MembershipStatus.ACTIVE },
  });

  await prisma.membership.upsert({
    where: { userId_organizationId: { userId: customerUser.id, organizationId: org.id } },
    update: { status: MembershipStatus.ACTIVE, role: MembershipRole.CUSTOMER },
    create: { userId: customerUser.id, organizationId: org.id, role: MembershipRole.CUSTOMER, status: MembershipStatus.ACTIVE },
  });

  const driverProfile = await prisma.driverProfile.upsert({
    where: { userId_organizationId: { userId: driverUser.id, organizationId: org.id } },
    update: { isApproved: true },
    create: {
      userId: driverUser.id,
      organizationId: org.id,
      isApproved: true,
      vehicleType: VehicleType.MOTORCYCLE,
    },
  });

  const customerProfile = await prisma.customerProfile.upsert({
    where: { userId_organizationId: { userId: customerUser.id, organizationId: org.id } },
    update: {},
    create: { userId: customerUser.id, organizationId: org.id },
  });

  return { org, adminUser, driverUser, customerUser, driverProfile, customerProfile };
}
