const express = require("express");
const { UsageLog } = require("../models");
const { secureCompare } = require("../lib/security");

const router = express.Router();

// Service-to-service auth — this is digital-accessibility-intelligence
// reporting usage, never a user's browser, so it carries a static shared
// secret instead of a user JWT. Fails closed when the secret isn't set.
function authenticateService(req, res, next) {
  const expected = process.env.INTELLIGENCE_SERVICE_KEY;
  if (!expected) return res.status(503).json({ error: "Usage reporting is not configured" });
  if (!secureCompare(req.headers["x-service-key"], expected)) {
    return res.status(401).json({ error: "Invalid or missing service key" });
  }
  next();
}

function nonNegativeNumber(value) {
  if (value === undefined || value === null) return 0;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

router.post("/report", authenticateService, async (req, res) => {
  try {
    const { user_id, integration_id, report_id } = req.body || {};
    if (!user_id) return res.status(400).json({ error: "user_id is required" });

    const durationSeconds = nonNegativeNumber(req.body.session_duration_seconds);
    const toolCallCount = nonNegativeNumber(req.body.tool_call_count);
    const audioSeconds = nonNegativeNumber(req.body.audio_seconds);
    if ([durationSeconds, toolCallCount, audioSeconds].some(Number.isNaN)) {
      return res.status(400).json({ error: "usage values must be non-negative numbers" });
    }

    // A report that reached us but whose response was lost gets retried by
    // the sender; with a report_id we store it once and acknowledge the retry.
    if (report_id) {
      const existing = await UsageLog.findOne({ where: { reportId: String(report_id) } });
      if (existing) return res.status(200).json({ success: true, id: existing.id, duplicate: true });
    }

    const log = await UsageLog.create({
      userId: user_id,
      integrationId: integration_id || null,
      actionType: "voice_session",
      durationSeconds,
      toolCallCount: Math.round(toolCallCount),
      audioSeconds,
      reportId: report_id ? String(report_id) : null,
    });

    res.status(201).json({ success: true, id: log.id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
