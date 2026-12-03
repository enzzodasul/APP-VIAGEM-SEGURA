import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPublicDriverProfile,
  DriverProfileDomainError,
  generateConnectionCode,
  normalizeUsername,
  validateUsername,
  type DriverProfileEntity,
} from "../src/modules/driver-profile/driver-profile.service.js";

test("normalizeUsername: trims and lowercases", () => {
  assert.equal(normalizeUsername("  Joao.Silva "), "joao.silva");
});

test("validateUsername: accepts valid usernames", () => {
  assert.equal(validateUsername("Carlos_99"), "carlos_99");
  assert.equal(validateUsername("ana.entrega"), "ana.entrega");
});

test("validateUsername: rejects invalid length, characters, and reserved names", () => {
  assert.throws(() => validateUsername("ab"), DriverProfileDomainError);
  assert.throws(() => validateUsername("user@name"), DriverProfileDomainError);
  assert.throws(() => validateUsername(".carlos"), DriverProfileDomainError);
  assert.throws(() => validateUsername("admin"), (err: unknown) => {
    return err instanceof DriverProfileDomainError && err.code === "RESERVED_USERNAME";
  });
  assert.throws(() => validateUsername("ViagemRastreada"), (err: unknown) => {
    return err instanceof DriverProfileDomainError && err.code === "RESERVED_USERNAME";
  });
});

test("generateConnectionCode: generates unique non-sequential VR- codes", () => {
  const code1 = generateConnectionCode();
  const code2 = generateConnectionCode();
  assert.ok(code1.startsWith("VR-"));
  assert.equal(code1.length, 15);
  assert.notEqual(code1, code2);
});

test("buildPublicDriverProfile: hides profile when isPublicProfile is false", () => {
  const base: DriverProfileEntity = {
    id: "drv-1",
    userId: "usr-1",
    organizationId: "org-1",
    displayName: "Carlos Entregador",
    username: "carlos",
    bio: "Entregas rápidas",
    avatarUrl: "https://example.com/a.png",
    serviceRegion: "São Paulo - Centro",
    connectionCode: "VR-1234567890AB",
    isPublicProfile: false,
    showDisplayName: true,
    showBio: true,
    showServiceRegion: true,
    showAvatar: true,
    vehicleType: "MOTORCYCLE",
    ratingAverage: 4.9,
  };

  assert.equal(buildPublicDriverProfile(base), null);
});

test("buildPublicDriverProfile: respects individual privacy flags and never exposes internal IDs", () => {
  const base: DriverProfileEntity = {
    id: "drv-1",
    userId: "usr-1",
    organizationId: "org-1",
    displayName: "Carlos Entregador",
    username: "carlos",
    bio: "Entregas rápidas",
    avatarUrl: "https://example.com/a.png",
    serviceRegion: "São Paulo - Centro",
    connectionCode: "VR-1234567890AB",
    isPublicProfile: true,
    showDisplayName: true,
    showBio: false,
    showServiceRegion: false,
    showAvatar: true,
    vehicleType: "MOTORCYCLE",
    ratingAverage: 4.9,
  };

  const pub = buildPublicDriverProfile(base);
  assert.ok(pub);
  assert.equal(pub.username, "carlos");
  assert.equal(pub.displayName, "Carlos Entregador");
  assert.equal(pub.bio, null);
  assert.equal(pub.serviceRegion, null);
  assert.equal(pub.avatarUrl, "https://example.com/a.png");
  assert.equal("userId" in pub, false);
  assert.equal("organizationId" in pub, false);
  assert.equal("id" in pub, false);
});
