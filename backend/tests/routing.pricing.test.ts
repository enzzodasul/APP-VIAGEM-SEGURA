import test from "node:test";
import assert from "node:assert/strict";
import { calculateDeliveryPriceCents, selectMaxRouteDistanceKm } from "../src/modules/routes/routing.service.js";

test("selectMaxRouteDistanceKm: selects max valid route distance (1, 2, 3 routes) and rejects empty/invalid", () => {
  assert.equal(selectMaxRouteDistanceKm([{ distanceMeters: 8200 }]), 8.2);
  assert.equal(selectMaxRouteDistanceKm([{ distanceMeters: 8200 }, { distanceMeters: 9700 }]), 9.7);
  assert.equal(
    selectMaxRouteDistanceKm([{ distanceMeters: 8200 }, { distanceMeters: 9700 }, { distanceMeters: 10400 }]),
    10.4,
  );
  assert.throws(() => selectMaxRouteDistanceKm([]));
  assert.throws(() => selectMaxRouteDistanceKm([{ distanceMeters: 0 }, { distanceMeters: -50 }]));
});

test("calculateDeliveryPriceCents: computes exact cents, enforces minimum fee, and returns null for NEGOTIABLE", () => {
  assert.equal(
    calculateDeliveryPriceCents({
      distanceKm: 10.4,
      pricingMode: "PER_KM",
      pricePerKmCents: 250,
      minimumFeeCents: 0,
    }),
    2600,
  );
  assert.equal(
    calculateDeliveryPriceCents({
      distanceKm: 2.0,
      pricingMode: "PER_KM",
      pricePerKmCents: 250,
      minimumFeeCents: 1000,
    }),
    1000,
  );
  assert.equal(
    calculateDeliveryPriceCents({
      distanceKm: 10.4,
      pricingMode: "NEGOTIABLE",
      pricePerKmCents: 250,
      minimumFeeCents: 0,
    }),
    null,
  );
});
