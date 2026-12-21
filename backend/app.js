// Express app: middleware and routes only. No database sync, no listen —
// server.js does the bootstrapping, so tests can load this module directly.
require("dotenv").config();
const express = require("express");
const cors = require("cors");

const path = require("path");
const app = express();
const allowedOrigins = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : ["*"];
app.use(cors({
  origin: function (origin, callback) {
    // Allow if no origin (server-to-server), if wildcard is set, if exactly matches an allowed origin, 
    // or if the request is coming from a Chrome extension.
    if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin) || origin.startsWith("chrome-extension://")) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Origin", "X-Requested-With", "Content-Type", "Accept", "Authorization"],
  credentials: true
}));
app.use(express.json({
  limit: "2mb",
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
// Dev convenience only: serves the sibling extension folder (generate_icons.html
// and friends). Never in production — the Lambda bundle doesn't contain it
// and it would expose the extension's built config.
if (process.env.NODE_ENV !== "production") {
  app.use("/extension", express.static(path.join(__dirname, "../../new-chrome-extension")));
}


// Basic health check
app.get("/health", (req, res) => res.json({ status: "ok" }));

const authRoutes = require("./routes/auth");
const pinRoutes = require("./routes/pin");
const toolsRoutes = require("./routes/tools");
const statsRoutes = require("./routes/stats");
const platformRoutes = require("./routes/platform");
const usageRoutes = require("./routes/usage");

const swaggerUi = require("swagger-ui-express");
const swaggerDocument = require("./swagger.json");

app.use("/api/auth", authRoutes);
app.use("/api/pin", pinRoutes);
app.use("/api/tools", toolsRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/platform", platformRoutes);
app.use("/api/usage", usageRoutes);

// Swagger Documentation (using CDNs to prevent blank pages on Vercel)
const CSS_URL = "https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/4.3.0/swagger-ui.min.css";
app.use(
  "/docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerDocument, {
    customCssUrl: CSS_URL,
    customJs: [
      "https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/4.3.0/swagger-ui-bundle.js",
      "https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/4.3.0/swagger-ui-standalone-preset.js",
    ],
  })
);

// Landing Page
app.get("/", (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>TernKonnect API</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; background-color: #f4f4f5; margin: 0; }
        .container { text-align: center; background: white; padding: 3rem; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
        h1 { color: #18181b; margin-bottom: 0.5rem; }
        p { color: #71717a; margin-bottom: 2rem; }
        .btn { background-color: #0ea5e9; color: white; padding: 0.75rem 1.5rem; border-radius: 6px; text-decoration: none; font-weight: 500; transition: background-color 0.2s; }
        .btn:hover { background-color: #0284c7; }
      </style>
    </head>
    <body>
      <div class="container">
        <h1>🚀 API is Live</h1>
        <p>TernKonnect Digital Accessibility Platform API is running successfully.</p>
        <a href="/docs" class="btn">View API Documentation</a>
      </div>
    </body>
    </html>
  `);
});

module.exports = app;
