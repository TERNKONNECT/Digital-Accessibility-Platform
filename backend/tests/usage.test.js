const test = require("node:test");
const assert = require("node:assert/strict");
const { start, stop, request, createUser, models } = require("./setup");

test.before(start);
test.after(stop);

const KEY = { "X-Service-Key": "test-service-key" };

test("usage report requires the service key", async () => {
  const missing = await request("POST", "/api/usage/report", { body: { user_id: "u" } });
  const wrong = await request("POST", "/api/usage/report", { body: { user_id: "u" }, headers: { "X-Service-Key": "nope" } });
  assert.equal(missing.status, 401);
  assert.equal(wrong.status, 401);
});

test("usage report stores a voice_session row", async () => {
  const user = await createUser();
  const res = await request("POST", "/api/usage/report", {
    headers: KEY,
    body: { user_id: user.id, session_duration_seconds: 61.5, tool_call_count: 3, audio_seconds: 40 },
  });
  assert.equal(res.status, 201);
  const row = await models.UsageLog.findByPk(res.body.id);
  assert.equal(row.actionType, "voice_session");
  assert.equal(row.durationSeconds, 61.5);
  assert.equal(row.toolCallCount, 3);
});

test("usage report rejects negative or non-numeric values", async () => {
  const user = await createUser();
  const negative = await request("POST", "/api/usage/report", { headers: KEY, body: { user_id: user.id, audio_seconds: -5 } });
  const junk = await request("POST", "/api/usage/report", { headers: KEY, body: { user_id: user.id, tool_call_count: "lots" } });
  assert.equal(negative.status, 400);
  assert.equal(junk.status, 400);
});

test("a retried report with the same report_id is stored once", async () => {
  const user = await createUser();
  const body = { user_id: user.id, report_id: "session-1:1", session_duration_seconds: 10 };
  const first = await request("POST", "/api/usage/report", { headers: KEY, body });
  const second = await request("POST", "/api/usage/report", { headers: KEY, body });
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(second.body.duplicate, true);
  assert.equal(await models.UsageLog.count({ where: { reportId: "session-1:1" } }), 1);
});

test("usage reporting fails closed when no service key is configured", async () => {
  const saved = process.env.INTELLIGENCE_SERVICE_KEY;
  delete process.env.INTELLIGENCE_SERVICE_KEY;
  const res = await request("POST", "/api/usage/report", { headers: { "X-Service-Key": "" }, body: { user_id: "u" } });
  process.env.INTELLIGENCE_SERVICE_KEY = saved;
  assert.equal(res.status, 503);
});
