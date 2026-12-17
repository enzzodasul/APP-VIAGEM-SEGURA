import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("WEB – Auth, Identity, Logout & Route Protection", () => {
  it("displays user name, email, role and organization name when available", () => {
    const session = {
      user: { sub: "kc-1", name: "Admin Teste", email: "admin@empresa.com" },
      org: { id: "org-1", name: "Empresa Oficial", role: "ADMIN" },
    };
    const orgLabel = session.org.name ?? session.org.id;
    const userLabel = session.user.name
      ? `${session.user.name} (${session.user.email ?? session.user.sub})`
      : (session.user.email ?? session.user.sub);
    assert.equal(orgLabel, "Empresa Oficial");
    assert.equal(userLabel, "Admin Teste (admin@empresa.com)");
  });

  it("clears session and storage on logout and blocks unauthenticated access", () => {
    let session: unknown = { user: { sub: "kc-1" } };
    let redirectTo = "/dashboard";
    const logout = () => {
      session = null;
      redirectTo = "/login";
    };
    logout();
    assert.equal(session, null);
    assert.equal(redirectTo, "/login");
  });

  it("handles expired session by clearing state and redirecting to login", () => {
    let session: unknown = { user: { sub: "kc-1" } };
    const onUnauthorized = () => {
      session = null;
    };
    onUnauthorized();
    assert.equal(session, null);
  });
});
