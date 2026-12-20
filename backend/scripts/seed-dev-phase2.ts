import "dotenv/config";
import crypto from "node:crypto";
import { PrismaClient, MembershipRole, MembershipStatus } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

const DEV_PASSWORD = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";

interface SeedUserSpec {
  email: string;
  fullName: string;
  role: MembershipRole;
  isDriver?: boolean;
}

async function upsertOrgAndUsers(
  orgName: string,
  orgSlug: string,
  users: SeedUserSpec[],
) {
  const org = await prisma.organization.upsert({
    where: { slug: orgSlug },
    update: { name: orgName },
    create: {
      name: orgName,
      slug: orgSlug,
    },
  });

  const passwordHash = await argon2.hash(DEV_PASSWORD, { type: argon2.argon2id });
  const now = new Date();

  const createdUsers: Array<{ email: string; role: MembershipRole; userId: string }> = [];

  for (const spec of users) {
    const email = spec.email.toLowerCase();
    const user = await prisma.user.upsert({
      where: { email },
      update: {
        fullName: spec.fullName,
        passwordHash,
        emailVerifiedAt: now,
        isActive: true,
      },
      create: {
        email,
        fullName: spec.fullName,
        oidcSubject: `own:${crypto.randomUUID()}`,
        passwordHash,
        emailVerifiedAt: now,
        isActive: true,
      },
    });

    await prisma.membership.upsert({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: org.id,
        },
      },
      update: {
        role: spec.role,
        status: MembershipStatus.ACTIVE,
      },
      create: {
        organizationId: org.id,
        userId: user.id,
        role: spec.role,
        status: MembershipStatus.ACTIVE,
      },
    });

    if (spec.role === MembershipRole.CUSTOMER) {
      const existingCustomer = await prisma.customerProfile.findFirst({
        where: { organizationId: org.id, userId: user.id },
      });
      if (!existingCustomer) {
        await prisma.customerProfile.create({
          data: {
            organizationId: org.id,
            userId: user.id,
          },
        });
      }
    }

    if (spec.isDriver) {
      const username = spec.email.split("@")[0].replace(/[^a-z0-9]/gi, "").toLowerCase();
      const profile = await prisma.driverProfile.upsert({
        where: {
          userId_organizationId: {
            userId: user.id,
            organizationId: org.id,
          },
        },
        update: {
          displayName: spec.fullName,
          username,
          isOnline: true,
          isApproved: true,
          isPublicProfile: true,
        },
        create: {
          userId: user.id,
          organizationId: org.id,
          displayName: spec.fullName,
          username,
          isOnline: true,
          isApproved: true,
          isPublicProfile: true,
        },
      });

      const existingVehicle = await prisma.driverVehicle.findFirst({
        where: { driverProfileId: profile.id },
      });
      if (!existingVehicle) {
        await prisma.driverVehicle.create({
          data: {
            driverProfileId: profile.id,
            vehicleType: "MOTORCYCLE",
            brand: "Honda",
            model: "CG 160",
            plateNumber: `LOC-${Math.floor(1000 + Math.random() * 9000)}`,
            isPrimary: true,
            isActive: true,
          },
        });
      }
    }

    createdUsers.push({ email, role: spec.role, userId: user.id });
  }

  return { org, users: createdUsers };
}

async function main() {
  const orgA = await upsertOrgAndUsers("Organização A (Local)", "organizacao-a-local", [
    { email: "owner.a@viagem.local", fullName: "Owner Org A", role: MembershipRole.OWNER },
    { email: "admin.a@viagem.local", fullName: "Admin Org A", role: MembershipRole.ADMIN },
    { email: "dispatcher.a@viagem.local", fullName: "Dispatcher Org A", role: MembershipRole.DISPATCHER },
    { email: "driver.a@viagem.local", fullName: "Driver Org A", role: MembershipRole.DRIVER, isDriver: true },
    { email: "customer.a@viagem.local", fullName: "Customer Org A", role: MembershipRole.CUSTOMER },
  ]);

  const orgB = await upsertOrgAndUsers("Organização B (Local)", "organizacao-b-local", [
    { email: "owner.b@viagem.local", fullName: "Owner Org B", role: MembershipRole.OWNER },
    { email: "driver.b@viagem.local", fullName: "Driver Org B", role: MembershipRole.DRIVER, isDriver: true },
    { email: "customer.b@viagem.local", fullName: "Customer Org B", role: MembershipRole.CUSTOMER },
  ]);

  console.log(
    JSON.stringify(
      {
        ok: true,
        orgA: { id: orgA.org.id, slug: orgA.org.slug, users: orgA.users },
        orgB: { id: orgB.org.id, slug: orgB.org.slug, users: orgB.users },
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
