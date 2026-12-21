// Small, dependency-free security helpers shared by the routes.
const crypto = require("crypto");

// Constant-time string comparison. Plain `===` on secrets leaks how many
// leading characters matched through response timing.
function secureCompare(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Still burn comparable time so length differences aren't free to probe.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// n random decimal digits from the CSPRNG. Math.random() is predictable and
// must not be used for OTPs, PINs or integration codes.
function randomDigits(n) {
  let out = "";
  for (let i = 0; i < n; i += 1) out += crypto.randomInt(0, 10).toString();
  // Keep the first digit non-zero so codes never look shorter than they are.
  if (out[0] === "0") out = crypto.randomInt(1, 10).toString() + out.slice(1);
  return out;
}

// Roles a person may pick for themselves at sign-up. superadmin and org_user
// are only ever granted by an existing admin.
const SELF_SERVICE_ROLES = new Set(["solo", "org_admin"]);

function selfServiceRole(requested) {
  return SELF_SERVICE_ROLES.has(requested) ? requested : "solo";
}

// OTPs and temp passwords are only echoed back to the caller outside
// production, as a dev aid when no email transport is configured.
function exposeSecretsInResponses() {
  return process.env.NODE_ENV !== "production";
}

module.exports = { secureCompare, randomDigits, selfServiceRole, exposeSecretsInResponses };
