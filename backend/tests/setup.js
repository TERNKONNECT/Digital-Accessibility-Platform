// Test environment. Must be required before anything that loads dotenv or
// the models: dotenv never overrides a variable that is already set, so these
// win over a developer's .env (no real DB, no real email, no real secrets).
process.env.NODE_ENV = "test";
process.env.DB_DIALECT = "sqlite";
process.env.DATABASE_STORAGE = ":memory:";
process.env.JWT_SECRET = "test-jwt-secret";
process.env.INTELLIGENCE_SERVICE_KEY = "test-service-key";
process.env.PAYSTACK_SECRET_KEY = "test-paystack-secret";
process.env.RESEND_API_KEY = "";
process.env.CORS_ORIGIN = "*";

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const app = require("../app");
const models = require("../models");

let server;
let baseUrl;

async function start() {
  await models.sequelize.sync({ force: true });
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
  return baseUrl;
}

async function stop() {
  if (server) await new Promise((resolve) => server.close(resolve));
  await models.sequelize.close();
}

async function request(method, path, { body, token, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
}

let counter = 0;
async function createUser(overrides = {}) {
  counter += 1;
  return models.User.create({
    name: `User ${counter}`,
    email: `user${counter}@example.test`,
    password: await bcrypt.hash("password123", 4),
    role: "solo",
    emailVerified: true,
    ...overrides,
  });
}

function loginToken(user) {
  return jwt.sign({ id: user.id, role: user.role, organizationId: user.organizationId }, process.env.JWT_SECRET, { expiresIn: "1h" });
}

module.exports = { start, stop, request, createUser, loginToken, models };
