import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  locationSampleSchema,
  deliveryCreateSchema,
  deliveryStatusTransitionSchema,
  driverAvailabilitySchema,
} from "../src/index.js";
import { DeliveryStatus, DriverAvailabilityStatus, VehicleType } from "@viagem-segura/types";

describe("Validators Unit Tests", () => {
  test("locationSampleSchema aceita coordenada válida", () => {
    const validSample = {
      deliveryId: "a0000000-0000-0000-0000-000000000001",
      latitude: -23.55052,
      longitude: -46.633308,
      accuracy: 12.5,
      heading: 180,
      speedMps: 8.5,
      capturedAt: new Date().toISOString(),
    };

    const parsed = locationSampleSchema.safeParse(validSample);
    assert.equal(parsed.success, true);
  });

  test("locationSampleSchema rejeita latitude inválida e UUID incorreto", () => {
    const invalidSample = {
      deliveryId: "nao-e-uuid",
      latitude: 95.0, // Inválido (> 90)
      longitude: -46.633308,
      capturedAt: "data-invalida",
    };

    const parsed = locationSampleSchema.safeParse(invalidSample);
    assert.equal(parsed.success, false);
    if (!parsed.success) {
      const errorPaths = parsed.error.issues.map((i) => i.path[0]);
      assert.ok(errorPaths.includes("deliveryId"));
      assert.ok(errorPaths.includes("latitude"));
      assert.ok(errorPaths.includes("capturedAt"));
    }
  });

  test("deliveryStatusTransitionSchema valida PIN de 4 dígitos", () => {
    const validWithPin = {
      targetStatus: DeliveryStatus.DELIVERED,
      securityPin: "1271", // Código exatamente como no mockup da tela do usuário
    };

    const parsed = deliveryStatusTransitionSchema.safeParse(validWithPin);
    assert.equal(parsed.success, true);

    const invalidPinLetters = {
      targetStatus: DeliveryStatus.DELIVERED,
      securityPin: "12A1",
    };
    const parsedLetters = deliveryStatusTransitionSchema.safeParse(invalidPinLetters);
    assert.equal(parsedLetters.success, false);

    const invalidPinLength = {
      targetStatus: DeliveryStatus.DELIVERED,
      securityPin: "12345",
    };
    const parsedLength = deliveryStatusTransitionSchema.safeParse(invalidPinLength);
    assert.equal(parsedLength.success, false);
  });

  test("driverAvailabilitySchema valida status ONLINE e OFFLINE", () => {
    const online = driverAvailabilitySchema.safeParse({
      status: DriverAvailabilityStatus.ONLINE,
      latitude: -23.55,
      longitude: -46.63,
    });
    assert.equal(online.success, true);

    const offline = driverAvailabilitySchema.safeParse({
      status: DriverAvailabilityStatus.OFFLINE,
    });
    assert.equal(offline.success, true);

    const invalid = driverAvailabilitySchema.safeParse({
      status: "INVALID_STATUS",
    });
    assert.equal(invalid.success, false);
  });
});
