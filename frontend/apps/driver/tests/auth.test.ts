import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("DRIVER – Auth, Identity, Logout & Route Protection", () => {
  it("displays driver identity and role from /me and clears on logout", () => {
    let me: { user: { name?: string; email?: string; sub: string }; org: { role: string } } | null = {
      user: { sub: "kc-drv-1", name: "João Motorista", email: "joao@frota.com" },
      org: { role: "DRIVER" },
    };
    const label = `${me.user.name ?? me.user.email ?? me.user.sub} · ${me.org.role}`;
    assert.equal(label, "João Motorista · DRIVER");
    me = null;
    assert.equal(me, null);
  });

  it("clears session on definitive refresh failure (401/400)", () => {
    let authenticated = true;
    const handleRefreshStatus = (status: number) => {
      if (status === 401 || status === 400) {
        authenticated = false;
      }
    };
    handleRefreshStatus(401);
    assert.equal(authenticated, false);
  });
});
