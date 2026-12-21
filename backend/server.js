require("dotenv").config();
const http = require("http");
const path = require("path");
const fs = require("fs");
const app = require("./app");
const { sequelize } = require("./models");

const server = http.createServer(app);
const PORT = process.env.PORT || 9001;

const seedPath = path.join(__dirname, "seed.js");
let seedDatabase = null;
if (fs.existsSync(seedPath)) {
  seedDatabase = require("./seed");
}

sequelize.sync()
  .then(async () => {
    console.log("Database connected and synced");
    try {
      // Migrate currency and amount units to Naira (if not already migrated)
            const { SubscriptionPlan, PaymentHistory, Subscription } = require("./models");
      
      // Update legacy "paid" status to "successful" via raw query to bypass model enum validation
      await sequelize.query("UPDATE PaymentHistories SET status = 'successful' WHERE status = 'paid';").catch(() => {});

      // The kobo -> naira conversion below is NOT idempotent: it divides any
      // amount over 1000 by 100 on every boot, so a real ₦10,000 plan created
      // after the first migration would silently become ₦100 on the next cold
      // start. It only runs when explicitly requested for a one-off migration.
      const runAmountMigration = process.env.RUN_NGN_AMOUNT_MIGRATION === "true";
      const plans = runAmountMigration ? await SubscriptionPlan.findAll() : [];
      for (const plan of plans) {
        let updatedAmount = plan.amount;
        if (plan.amount > 1000) {
          updatedAmount = Math.round(plan.amount / 100);
        }
        await plan.update({ currency: "NGN", amount: updatedAmount });
      }
      const payments = runAmountMigration ? await PaymentHistory.findAll() : [];
      for (const p of payments) {
        let updatedAmount = p.amount;
        if (p.amount > 1000) {
          updatedAmount = Math.round(p.amount / 100);
        }
        await p.update({ currency: "NGN", amount: updatedAmount });
      }
      if (runAmountMigration) console.log("Database migration to NGN & Naira complete.");

      // Heal orphaned subscriptions where planId is null but plan matches an active SubscriptionPlan name
      const activePlans = await SubscriptionPlan.findAll({ where: { status: "active" } });
      const orphanedSubs = await Subscription.findAll({ where: { planId: null } });
      for (const sub of orphanedSubs) {
        const matchingPlan = activePlans.find(p => p.name.toLowerCase().trim() === sub.plan?.toLowerCase().trim());
        if (matchingPlan) {
          await sub.update({ planId: matchingPlan.id });
          console.log(`Healed orphaned subscription ${sub.id}: linked to active plan ${matchingPlan.name} (${matchingPlan.id})`);
        }
      }
    } catch (migErr) {
      console.error("Failed to run data migration to NGN:", migErr);
    }
    try {
      // Add the new voice-session usage columns if this table predates them.
      const { DataTypes } = require("sequelize");
      const qi = sequelize.getQueryInterface();
      const newColumns = {
        integrationId: { type: DataTypes.UUID, allowNull: true },
        durationSeconds: { type: DataTypes.FLOAT, defaultValue: 0 },
        toolCallCount: { type: DataTypes.INTEGER, defaultValue: 0 },
        audioSeconds: { type: DataTypes.FLOAT, defaultValue: 0 },
        // Idempotency key from the Intelligence service (session_id:seq), so a
        // retried usage report is stored once.
        reportId: { type: DataTypes.STRING, allowNull: true },
      };
      for (const [name, def] of Object.entries(newColumns)) {
        await qi.addColumn("UsageLogs", name, def).catch(() => {});
      }
    } catch (usageMigErr) {
      console.error("Failed to migrate UsageLogs columns:", usageMigErr);
    }
    try {
      const { DataTypes } = require("sequelize");
      await sequelize
        .getQueryInterface()
        .addColumn("Subscriptions", "trialSessionsUsed", { type: DataTypes.INTEGER, defaultValue: 0 })
        .catch(() => {});
    } catch (trialMigErr) {
      console.error("Failed to migrate Subscriptions.trialSessionsUsed column:", trialMigErr);
    }
    try {
      if (seedDatabase) {
        await seedDatabase();
      }
    } catch (seedErr) {
      console.error("Failed to seed database on startup:", seedErr);
    }
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch(err => {
    console.error("Unable to connect to the database:", err);
  });

module.exports = app;

