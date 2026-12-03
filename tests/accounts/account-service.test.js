import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccountService } from "../../src/features/accounts/account-service.js";
function fake({ confirmed = true, role = "client", missing = false } = {}) {
  const authUser = {
    id: "id-1",
    email: "user@example.test",
    user_metadata: { role: "inspector" },
  };
  const calls = [];
  const client = {
    auth: {
      signUp: async (input) => {
        calls.push(input);
        return {
          data: {
            user: authUser,
            session: confirmed ? { user: authUser } : null,
          },
        };
      },
      signInWithPassword: async (input) => {
        calls.push(input);
        return { data: { user: authUser } };
      },
      getSession: async () => ({ data: { session: { user: authUser } } }),
      getUser: async () => ({ data: { user: authUser } }),
      signOut: async () => ({}),
    },
    from(table) {
      assert.equal(table, "profiles");
      return {
        select() {
          return {
            eq(column, id) {
              assert.equal(column, "id");
              assert.equal(id, authUser.id);
              return {
                single: async () => ({
                  data: missing
                    ? null
                    : { id, full_name: "Test User", role, company: "" },
                }),
              };
            },
          };
        },
      };
    },
  };
  return {
    client,
    calls,
    service: createAccountService(client, "http://127.0.0.1:5173"),
  };
}
test("signup waits for email confirmation without reading a profile", async () => {
  const f = fake({ confirmed: false });
  f.client.from = () => {
    throw Error("must not read profile");
  };
  assert.deepEqual(
    await f.service("signup", {
      name: "Test User",
      email: " USER@example.test ",
      password: "long-test-password",
      role: "inspector",
      company: "Test Co",
    }),
    { user: null, confirmationRequired: true },
  );
  assert.equal(
    f.calls[0].options.emailRedirectTo,
    "http://127.0.0.1:5173/auth/callback",
  );
  assert.equal(f.calls[0].email, "user@example.test");
  assert.equal(f.calls[0].options.data.role, "inspector");
});
test("login uses protected profile role, ignoring supplied and metadata roles", async () => {
  const f = fake();
  assert.equal(
    (
      await f.service("login", {
        email: "user@example.test",
        password: "test",
        role: "inspector",
      })
    ).user.role,
    "client",
  );
  assert.equal(f.calls[0].role, undefined);
});
test("both roles restore sessions and sign out", async () => {
  for (const role of ["client", "inspector"]) {
    const f = fake({ role });
    assert.equal((await f.service("me")).user.role, role);
    assert.deepEqual(await f.service("logout"), { ok: true });
  }
});
test("missing profiles and unsupported roles fail closed", async () => {
  await assert.rejects(
    fake({ missing: true }).service("me"),
    /profile is not ready/,
  );
  await assert.rejects(
    fake({ role: "admin" }).service("me"),
    /role is not valid/,
  );
});
test("signup rejects invalid role and short passwords", async () => {
  const f = fake();
  await assert.rejects(f.service("signup", { role: "admin" }), /Choose/);
  await assert.rejects(
    f.service("signup", {
      role: "client",
      name: "Test User",
      password: "short",
    }),
    /10 characters/,
  );
  assert.equal(f.calls.length, 0);
});
test("unauthenticated session and provider errors are handled", async () => {
  const f = fake();
  f.client.auth.getSession = async () => ({ data: { session: null } });
  assert.deepEqual(await f.service("me"), { user: null });
  f.client.auth.signInWithPassword = async () => ({
    error: new Error("Invalid login credentials"),
  });
  await assert.rejects(
    f.service("login", { email: "user@example.test", password: "wrong" }),
    /Invalid login/,
  );
});
