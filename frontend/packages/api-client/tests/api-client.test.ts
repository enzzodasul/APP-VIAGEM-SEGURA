import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ApiError, createApiClient } from "../src/index.js";

describe("@viagem-segura/api-client", () => {
  test("attaches Bearer token and parses typed JSON response", async () => {
    let capturedAuth: string | null = null;
    const client = createApiClient({
      baseUrl: "http://localhost:4000",
      getToken: () => "tok-123",
      fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        capturedAuth = headers.get("Authorization");
        return new Response(
          JSON.stringify({ user: { sub: "u1", email: "a@b.com", emailVerified: true }, org: { id: "o1", role: "ADMIN" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch,
    });

    const me = await client.getMe();
    assert.equal(capturedAuth, "Bearer tok-123");
    assert.equal(me.org.role, "ADMIN");
  });

  test("triggers onUnauthorized and throws ApiError on 401", async () => {
    let unauthCalled = false;
    const client = createApiClient({
      getToken: () => "expired",
      onUnauthorized: () => {
        unauthCalled = true;
      },
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "Token expired" }), {
          status: 401,
        })) as typeof fetch,
    });

    await assert.rejects(() => client.getMe(), (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.status, 401);
      assert.equal(err.code, "UNAUTHORIZED");
      return true;
    });
    assert.equal(unauthCalled, true);
  });

  test("handles invalid JSON responses safely", async () => {
    const client = createApiClient({
      getToken: () => null,
      fetchImpl: (async () => new Response("<html>bad gateway</html>", { status: 502 })) as typeof fetch,
    });

    await assert.rejects(() => client.getHealth(), (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.code, "INVALID_RESPONSE");
      return true;
    });
  });
});
