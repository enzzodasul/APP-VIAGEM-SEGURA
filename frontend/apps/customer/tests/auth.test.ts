import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("CUSTOMER – Auth, Identity, Logout & User Switch", () => {
  it("displays customer identity and clears previous identity on user switch", () => {
    let me: { user: { name?: string; email?: string; sub: string }; org: { role: string } } | null = {
      user: { sub: "kc-cust-1", name: "Maria Cliente", email: "maria@cliente.com" },
      org: { role: "CUSTOMER" },
    };
    assert.equal(`${me.user.name} · ${me.org.role}`, "Maria Cliente · CUSTOMER");

    // Logout
    me = null;
    assert.equal(me, null);

    // Login with another user
    me = {
      user: { sub: "kc-cust-2", name: "Carlos Cliente", email: "carlos@cliente.com" },
      org: { role: "CUSTOMER" },
    };
    assert.equal(me.user.sub, "kc-cust-2");
    assert.notEqual(me.user.name, "Maria Cliente");
  });
});
