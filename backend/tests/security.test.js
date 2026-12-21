const test = require("node:test");
const assert = require("node:assert/strict");
const { secureCompare, randomDigits, selfServiceRole, exposeSecretsInResponses } = require("../lib/security");

test("secureCompare matches only identical strings", () => {
  assert.equal(secureCompare("abc", "abc"), true);
  assert.equal(secureCompare("abc", "abd"), false);
  assert.equal(secureCompare("abc", "abcd"), false);
  assert.equal(secureCompare(undefined, "abc"), false);
  assert.equal(secureCompare("abc", undefined), false);
});

test("randomDigits returns n digits with a non-zero first digit", () => {
  for (let i = 0; i < 200; i += 1) {
    const value = randomDigits(6);
    assert.match(value, /^[1-9]\d{5}$/);
  }
});

test("randomDigits is not constant", () => {
  const seen = new Set(Array.from({ length: 50 }, () => randomDigits(6)));
  assert.ok(seen.size > 40);
});

test("selfServiceRole never grants superadmin or org_user", () => {
  assert.equal(selfServiceRole("superadmin"), "solo");
  assert.equal(selfServiceRole("org_user"), "solo");
  assert.equal(selfServiceRole(undefined), "solo");
  assert.equal(selfServiceRole("org_admin"), "org_admin");
  assert.equal(selfServiceRole("solo"), "solo");
});

test("secrets are never exposed in production responses", () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  assert.equal(exposeSecretsInResponses(), false);
  process.env.NODE_ENV = "development";
  assert.equal(exposeSecretsInResponses(), true);
  process.env.NODE_ENV = previous;
});
