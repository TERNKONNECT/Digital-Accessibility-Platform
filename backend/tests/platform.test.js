const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { start, stop, request, createUser, loginToken, models } = require("./setup");
const { canManageProfile } = require("../routes/platform");

test.before(start);
test.after(stop);

function sign(body, secret = "test-paystack-secret") {
  return crypto.createHmac("sha512", secret).update(body).digest("hex");
}

test("webhook rejects a missing or wrong signature", async () => {
  const body = JSON.stringify({ event: "charge.success", data: { reference: "ref-1" } });
  const missing = await request("POST", "/api/platform/payment/webhook", { body });
  const wrong = await request("POST", "/api/platform/payment/webhook", { body, headers: { "x-paystack-signature": sign(body, "guess") } });
  assert.equal(missing.status, 400);
  assert.equal(wrong.status, 401);
});

test("webhook rejects a signature made with the old placeholder secret", async () => {
  const saved = process.env.PAYSTACK_SECRET_KEY;
  delete process.env.PAYSTACK_SECRET_KEY;
  const body = JSON.stringify({ event: "charge.success", data: { reference: "ref-2" } });
  const res = await request("POST", "/api/platform/payment/webhook", {
    body,
    headers: { "x-paystack-signature": sign(body, "sk_test_placeholder_key") },
  });
  process.env.PAYSTACK_SECRET_KEY = saved;
  assert.equal(res.status, 503);
});

test("webhook accepts a correctly signed non-payment event", async () => {
  const body = JSON.stringify({ event: "transfer.success", data: {} });
  const res = await request("POST", "/api/platform/payment/webhook", { body, headers: { "x-paystack-signature": sign(body) } });
  assert.equal(res.status, 200);
});

test("save-icons refuses paths outside the whitelist", async () => {
  const res = await request("POST", "/api/platform/chrome/save-icons", {
    body: { size: "/../../../../tmp/pwned", dataUrl: "data:image/png;base64,AAAA" },
  });
  assert.equal(res.status, 400);
});

test("save-icons does not exist in production", async () => {
  const saved = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const res = await request("POST", "/api/platform/chrome/save-icons", { body: { size: "16", dataUrl: "data:image/png;base64,AAAA" } });
  process.env.NODE_ENV = saved;
  assert.equal(res.status, 404);
});

async function profileOwnedBy(user) {
  const integration = await models.ChromeIntegration.create({ userId: user.id, name: "ext", integrationCode: `ACCESS-EXT-${crypto.randomUUID()}` });
  return models.ChromeProfile.create({ chromeIntegrationId: integration.id, userId: user.id, profileId: crypto.randomUUID() });
}

test("profile activities are visible to the owner only", async () => {
  const owner = await createUser();
  const other = await createUser();
  const profile = await profileOwnedBy(owner);
  await models.ChromeProfileActivity.create({ chromeProfileId: profile.id, actionType: "click_element" });

  const mine = await request("GET", `/api/platform/chrome/profiles/${profile.id}/activities`, { token: loginToken(owner) });
  const theirs = await request("GET", `/api/platform/chrome/profiles/${profile.id}/activities`, { token: loginToken(other) });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.length, 1);
  assert.equal(theirs.status, 403);
});

test("payment status is visible to the payer only", async () => {
  const payer = await createUser();
  const other = await createUser();
  await models.PaymentHistory.create({ userId: payer.id, reference: "ref-own", amount: 79 });
  const mine = await request("GET", "/api/platform/payment/verify/ref-own", { token: loginToken(payer) });
  const theirs = await request("GET", "/api/platform/payment/verify/ref-own", { token: loginToken(other) });
  assert.equal(mine.status, 200);
  assert.equal(theirs.status, 404);
});

test("canManageProfile: owner and superadmin yes, others and ownerless no", () => {
  const profile = { integration: { userId: "a" }, userId: "a" };
  assert.equal(canManageProfile({ id: "a", role: "solo" }, profile), true);
  assert.equal(canManageProfile({ id: "b", role: "solo" }, profile), false);
  assert.equal(canManageProfile({ id: "b", role: "superadmin" }, profile), true);
  assert.equal(canManageProfile({ id: "b", role: "solo" }, { integration: null, userId: null }), false);
});

test("a superadmin can deactivate a trial profile without crashing", async () => {
  const admin = await createUser({ role: "superadmin" });
  const trial = await models.ChromeProfile.create({ profileId: crypto.randomUUID(), chromeIntegrationId: null, userId: null });
  const res = await request("PATCH", `/api/platform/chrome-profile/${trial.id}/status`, { token: loginToken(admin), body: { status: "inactive" } });
  assert.equal(res.status, 200);
});
