import { test } from "node:test";
import assert from "node:assert/strict";
import { CommercialInviteStatus, CommercialMemberStatus, MembershipRole, MembershipStatus } from "@prisma/client";
import { buildApp } from "../src/app.js";

function createInMemoryCommercialPrisma() {
  const memberships = [
    { userId: "usr-admin-a", organizationId: "org-a", role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    { userId: "usr-admin-b", organizationId: "org-b", role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    { userId: "usr-drv-1", organizationId: "org-a", role: MembershipRole.DRIVER, status: MembershipStatus.ACTIVE },
    { userId: "usr-drv-2", organizationId: "org-b", role: MembershipRole.DRIVER, status: MembershipStatus.ACTIVE },
  ];

  const driverProfiles = [
    {
      id: "drv-prof-1",
      userId: "usr-drv-1",
      organizationId: "org-a",
      username: "motorista1",
      displayName: "Motorista Um",
      bio: null,
      avatarUrl: null,
      serviceRegion: "SP",
      connectionCode: "VR-111111111111",
      isPublicProfile: true,
      showDisplayName: true,
      showBio: true,
      showServiceRegion: true,
      showAvatar: true,
      vehicleType: "MOTORCYCLE",
      ratingAverage: 5,
    },
    {
      id: "drv-prof-2",
      userId: "usr-drv-2",
      organizationId: "org-b",
      username: "motorista2",
      displayName: "Motorista Dois",
      bio: null,
      avatarUrl: null,
      serviceRegion: "RJ",
      connectionCode: "VR-222222222222",
      isPublicProfile: true,
      showDisplayName: true,
      showBio: true,
      showServiceRegion: true,
      showAvatar: true,
      vehicleType: "CAR",
      ratingAverage: 5,
    },
  ];

  const invites: Array<{
    id: string;
    organizationId: string;
    driverProfileId: string;
    invitedByUserId: string;
    tokenHash: string;
    status: CommercialInviteStatus;
    expiresAt: Date;
    respondedAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
  }> = [];

  const members: Array<{
    id: string;
    organizationId: string;
    driverProfileId: string;
    status: CommercialMemberStatus;
    joinedAt: Date;
    removedAt: Date | null;
    removedByUserId: string | null;
  }> = [];

  const events: Array<{ id: string; memberId: string; toStatus: CommercialMemberStatus }> = [];

  const prismaMock = {
    user: {
      findUnique: async ({ where }: any) =>
        where?.oidcSubject ? { id: where.oidcSubject, isActive: true } : null,
    },
    membership: {
      findUnique: async ({ where }: any) =>
        memberships.find(
          (m) =>
            m.userId === where.userId_organizationId.userId &&
            m.organizationId === where.userId_organizationId.organizationId,
        ) ?? null,
    },
    driverProfile: {
      findFirst: async ({ where }: any) => driverProfiles.find((d) => d.username === where.username) ?? null,
      findMany: async ({ where }: any) => driverProfiles.filter((d) => d.userId === where.userId),
    },
    commercialNetworkMember: {
      findUnique: async ({ where }: any) =>
        members.find(
          (m) =>
            m.organizationId === where.organizationId_driverProfileId.organizationId &&
            m.driverProfileId === where.organizationId_driverProfileId.driverProfileId,
        ) ?? null,
      findMany: async ({ where }: any) =>
        members
          .filter((m) => (!where.organizationId || m.organizationId === where.organizationId) && (!where.status || m.status === where.status))
          .map((m) => ({ ...m, driverProfile: driverProfiles.find((d) => d.id === m.driverProfileId) })),
      create: async ({ data }: any) => {
        const rec = {
          id: `mem-${members.length + 1}`,
          organizationId: data.organizationId,
          driverProfileId: data.driverProfileId,
          status: data.status,
          joinedAt: new Date(),
          removedAt: null,
          removedByUserId: null,
        };
        members.push(rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const rec = members.find((m) => m.id === where.id)!;
        Object.assign(rec, data);
        return rec;
      },
    },
    commercialNetworkInvite: {
      findFirst: async ({ where }: any) =>
        invites.find(
          (i) =>
            (!where.id || i.id === where.id) &&
            (!where.organizationId || i.organizationId === where.organizationId) &&
            (!where.driverProfileId || i.driverProfileId === where.driverProfileId) &&
            (!where.status || i.status === where.status),
        ) ?? null,
      findUnique: async ({ where }: any) => {
        const inv = invites.find((i) => i.id === where.id);
        if (!inv) return null;
        return { ...inv, driverProfile: driverProfiles.find((d) => d.id === inv.driverProfileId) };
      },
      findMany: async ({ where }: any) =>
        invites.filter((i) => (!where.organizationId || i.organizationId === where.organizationId)),
      create: async ({ data }: any) => {
        const rec = {
          id: `inv-${invites.length + 1}`,
          organizationId: data.organizationId,
          driverProfileId: data.driverProfileId,
          invitedByUserId: data.invitedByUserId,
          tokenHash: data.tokenHash,
          status: CommercialInviteStatus.PENDING,
          expiresAt: data.expiresAt,
          respondedAt: null,
          revokedAt: null,
          createdAt: new Date(),
        };
        invites.push(rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const rec = invites.find((i) => i.id === where.id)!;
        Object.assign(rec, data);
        return rec;
      },
    },
    commercialNetworkEvent: {
      create: async ({ data }: any) => {
        const ev = { id: `ev-${events.length + 1}`, memberId: data.memberId, toStatus: data.toStatus };
        events.push(ev);
        return ev;
      },
    },
    $transaction: async (fn: any) => fn(prismaMock),
  };

  return { prismaMock, events };
}

test("CommercialNetwork integration: multi-tenant isolation, IDOR protection, and lifecycle", async () => {
  const { prismaMock, events } = createInMemoryCommercialPrisma();
  const tokenMap: Record<string, { sub: string; org: string }> = {
    "tok-admin-a": { sub: "usr-admin-a", org: "org-a" },
    "tok-admin-b": { sub: "usr-admin-b", org: "org-b" },
    "tok-drv-1": { sub: "usr-drv-1", org: "org-a" },
    "tok-drv-2": { sub: "usr-drv-2", org: "org-b" },
  };

  const app = await buildApp({
    enablePrisma: false,
    enableRedis: false,
    verifyIdToken: async (tok) => {
      const claim = tokenMap[tok];
      if (!claim) throw new Error("Invalid token");
      return claim;
    },
  });
  app.decorate("prisma", prismaMock as any);

  // 1. DRIVER não pode convidar
  const forbiddenInvite = await app.inject({
    method: "POST",
    url: "/commercial-network/invites",
    headers: { authorization: "Bearer tok-drv-1" },
    payload: { username: "motorista2" },
  });
  assert.equal(forbiddenInvite.statusCode, 403);

  // 2. Empresa A convida Motorista 1
  const inviteRes = await app.inject({
    method: "POST",
    url: "/commercial-network/invites",
    headers: { authorization: "Bearer tok-admin-a" },
    payload: { username: "motorista1" },
  });
  assert.equal(inviteRes.statusCode, 201);
  const inviteId = JSON.parse(inviteRes.body).invite.id;

  // 3. Empresa B não vê convite da Empresa A
  const listB = await app.inject({
    method: "GET",
    url: "/commercial-network/invites",
    headers: { authorization: "Bearer tok-admin-b" },
  });
  assert.equal(listB.statusCode, 200);
  assert.equal(JSON.parse(listB.body).invites.length, 0);

  // 4. Motorista 2 não pode aceitar convite destinado ao Motorista 1 (IDOR)
  const idorAccept = await app.inject({
    method: "POST",
    url: `/commercial-network/driver/invites/${inviteId}/accept`,
    headers: { authorization: "Bearer tok-drv-2" },
  });
  assert.equal(idorAccept.statusCode, 403);

  // 5. Motorista 1 aceita convite da Empresa A
  const acceptRes = await app.inject({
    method: "POST",
    url: `/commercial-network/driver/invites/${inviteId}/accept`,
    headers: { authorization: "Bearer tok-drv-1" },
  });
  assert.equal(acceptRes.statusCode, 200);
  assert.equal(events.length, 1);

  // 6. Empresa A lista participantes ativos e remove Motorista 1 preservando histórico
  const membersA = await app.inject({
    method: "GET",
    url: "/commercial-network/members",
    headers: { authorization: "Bearer tok-admin-a" },
  });
  assert.equal(JSON.parse(membersA.body).members.length, 1);

  const removeRes = await app.inject({
    method: "DELETE",
    url: "/commercial-network/members/drv-prof-1",
    headers: { authorization: "Bearer tok-admin-a" },
  });
  assert.equal(removeRes.statusCode, 200);
  assert.equal(events.length, 2);

  await app.close();
});
