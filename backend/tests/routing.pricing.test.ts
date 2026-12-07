import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateDeliveryPriceCents,
  pickBestGeocodeCandidate,
  selectMaxRouteDistanceKm,
} from "../src/modules/routes/routing.service.js";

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

test("pickBestGeocodeCandidate: prefers matching city over state-only match", () => {
  const picked = pickBestGeocodeCandidate("Rua Augusta, 500, Sao Paulo", [
    {
      lat: "-22.8507",
      lon: "-47.1877",
      display_name: "Rua Augusta Diogo Ayala, Sumaré, São Paulo, Brasil",
      address: { city: "Sumaré", road: "Rua Augusta Diogo Ayala" },
    },
    {
      lat: "-23.5501",
      lon: "-46.6499",
      display_name: "500, Rua Augusta, Consolação, São Paulo, Brasil",
      address: { city: "São Paulo", road: "Rua Augusta" },
    },
  ]);
  assert.ok(picked);
  assert.equal(picked.lat, -23.5501);
  assert.equal(picked.lng, -46.6499);
});
