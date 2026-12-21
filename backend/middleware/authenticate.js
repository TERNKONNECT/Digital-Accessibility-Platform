const jwt = require("jsonwebtoken");

// Dashboard auth. Accepts only the login JWT minted by /api/auth/login.
// The voice-session JWTs from /api/auth/session are signed with the same
// secret for the Intelligence service; they carry a `scope` and no `id`,
// and must never unlock dashboard routes.
module.exports = (req, res, next) => {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) return res.status(401).json({ error: "Access denied, token missing" });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded.scope || !decoded.id) {
      return res.status(401).json({ error: "Invalid token" });
    }
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: "Invalid token" });
  }
};
