const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { start, stop, request, createUser, loginToken, models } = require("./setup");

test.before(start);
test.after(stop);

test("register ignores a requested superadmin role", async () => {
  const res = await request("POST", "/api/auth/register", {
    body: { name: "Mallory", email: "mallory@example.test", password: "pw123456", role: "superadmin" },
  });
  assert.equal(res.status, 201);
  const user = await models.User.findOne({ where: { email: "mallory@example.test" } });
  assert.equal(user.role, "solo");
});

test("register still allows org_admin with an organization", async () => {
  const res = await request("POST", "/api/auth/register", {
    body: { name: "Olu", email: "olu@example.test", password: "pw123456", role: "org_admin", organizationName: "Olu Org" },
  });
  assert.equal(res.status, 201);
  const user = await models.User.findOne({ where: { email: "olu@example.test" } });
  assert.equal(user.role, "org_admin");
  assert.ok(user.organizationId);
});

test("register rejects missing fields", async () => {
  const res = await request("POST", "/api/auth/register", { body: { email: "x@example.test" } });
  assert.equal(res.status, 400);
});

test("login gives the same answer for unknown email and wrong password", async () => {
  await createUser({ email: "known@example.test" });
  const unknown = await request("POST", "/api/auth/login", { body: { email: "nobody@example.test", password: "x" } });
  const wrong = await request("POST", "/api/auth/login", { body: { email: "known@example.test", password: "wrong" } });
  assert.equal(unknown.status, 401);
  assert.equal(wrong.status, 401);
  assert.deepEqual(unknown.body, wrong.body);
});

test("login issues a dashboard token for valid credentials", async () => {
  await createUser({ email: "valid@example.test" });
  const res = await request("POST", "/api/auth/login", { body: { email: "valid@example.test", password: "password123" } });
  assert.equal(res.status, 200);
  const claims = jwt.verify(res.body.token, process.env.JWT_SECRET);
  assert.ok(claims.id);
});

async function userWithIntegration(plan = "Pro", trialSessionsUsed = 0) {
  const sub = await models.Subscription.create({ plan, targetEntity: "user", status: "active", trialSessionsUsed });
  const user = await createUser({ subscriptionId: sub.id });
  const integration = await models.ChromeIntegration.create({ userId: user.id, name: "ext", integrationCode: `ACCESS-EXT-${user.id.slice(0, 6)}` });
  return { user, integration };
}

test("session issues a scoped voice token with plan limits", async () => {
  const { user, integration } = await userWithIntegration("Pro");
  const res = await request("POST", "/api/auth/session", { body: { email: user.email, integrationCode: integration.integrationCode } });
  assert.equal(res.status, 200);
  const claims = jwt.verify(res.body.token, process.env.JWT_SECRET);
  assert.equal(claims.scope, "voice_session");
  assert.equal(claims.user_id, user.id);
  assert.equal(claims.integration_id, integration.id);
  assert.equal(claims.max_concurrent_sessions, 2);
  assert.equal(claims.max_session_seconds, 1800);
});

test("session rejects a wrong integration code", async () => {
  const { user } = await userWithIntegration("Pro");
  const res = await request("POST", "/api/auth/session", { body: { email: user.email, integrationCode: "ACCESS-EXT-000000" } });
  assert.equal(res.status, 400);
});

test("Starter sessions are capped and counted", async () => {
  const { user, integration } = await userWithIntegration("Starter", 30);
  const res = await request("POST", "/api/auth/session", { body: { email: user.email, integrationCode: integration.integrationCode } });
  assert.equal(res.status, 402);
  assert.equal(res.body.trialExhausted, true);
});

test("a voice-session token cannot open dashboard routes", async () => {
  const { user, integration } = await userWithIntegration("Pro");
  const session = await request("POST", "/api/auth/session", { body: { email: user.email, integrationCode: integration.integrationCode } });
  const me = await request("GET", "/api/auth/me", { token: session.body.token });
  assert.equal(me.status, 401);
});

test("a login token opens dashboard routes", async () => {
  const user = await createUser();
  const me = await request("GET", "/api/auth/me", { token: loginToken(user) });
  assert.equal(me.status, 200);
  assert.equal(me.body.id, user.id);
});

test("tokens signed with another algorithm or secret are rejected", async () => {
  const user = await createUser();
  const forged = jwt.sign({ id: user.id, role: "superadmin" }, "not-the-secret");
  const res = await request("GET", "/api/auth/me", { token: forged });
  assert.equal(res.status, 401);
});
