import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.js";

describe("Health & Security Baseline Checks", () => {
  test("GET /health/live deve retornar status 200 e status ok", async () => {
    const app = await buildApp({ enablePrisma: false, enableRedis: false, logger: false });

    const response = await app.inject({
      method: "GET",
      url: "/health/live",
    });

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.payload);
    assert.equal(body.status, "ok");
    assert.ok(typeof body.uptime === "number");
    assert.ok(body.timestamp);

    await app.close();
  });

  test("GET /health deve retornar status 200 e informações do serviço", async () => {
    const app = await buildApp({ enablePrisma: false, enableRedis: false, logger: false });

    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.payload);
    assert.equal(body.status, "ok");
    assert.equal(body.service, "viagem-segura-api");

    await app.close();
  });

  test("GET /health/ready deve retornar 200 com checks skipped quando desabilitados para teste", async () => {
    const app = await buildApp({ enablePrisma: false, enableRedis: false, logger: false });

    const response = await app.inject({
      method: "GET",
      url: "/health/ready",
    });

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.payload);
    assert.equal(body.status, "ready");
    assert.equal(body.checks.database, "skipped");
    assert.equal(body.checks.redis, "skipped");

    await app.close();
  });

  test("Cabeçalhos de segurança (Helmet) e Rate Limiting devem estar presentes", async () => {
    const app = await buildApp({ enablePrisma: false, enableRedis: false, logger: false });

    const response = await app.inject({
      method: "GET",
      url: "/health/live",
    });

    assert.equal(response.statusCode, 200);
    // Helmet headers
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["x-frame-options"], "SAMEORIGIN");
    // Rate limit headers
    assert.ok(response.headers["x-ratelimit-limit"]);
    assert.ok(response.headers["x-ratelimit-remaining"]);

    await app.close();
  });
});
