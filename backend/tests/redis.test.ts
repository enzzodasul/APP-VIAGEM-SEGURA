import { test } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { redisPlugin } from "../src/plugins/redis.js";
import { env } from "../src/config/env.js";

test("redisPlugin: decorates redis as null when REDIS_ENABLED is false", async () => {
  const originalEnabled = env.REDIS_ENABLED;
  (env as { REDIS_ENABLED: boolean }).REDIS_ENABLED = false;

  const app = Fastify({ logger: false });
  await app.register(redisPlugin);
  await app.ready();

  assert.equal(app.redis, null);

  await app.close();
  (env as { REDIS_ENABLED: boolean }).REDIS_ENABLED = originalEnabled;
});

test("redisPlugin: handles unavailable Redis gracefully without crashing or hanging", async () => {
  const originalEnabled = env.REDIS_ENABLED;
  const originalUrl = env.REDIS_URL;

  (env as { REDIS_ENABLED: boolean }).REDIS_ENABLED = true;
  (env as { REDIS_URL: string }).REDIS_URL = "redis://127.0.0.1:59999";

  const app = Fastify({ logger: false });
  await app.register(redisPlugin);
  await app.ready();

  assert.equal(app.redis, null);

  await app.close();
  (env as { REDIS_ENABLED: boolean }).REDIS_ENABLED = originalEnabled;
  (env as { REDIS_URL: string }).REDIS_URL = originalUrl;
});
