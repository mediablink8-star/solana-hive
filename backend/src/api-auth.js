import { timingSafeEqual } from "node:crypto";

export function safeSecretEqual(supplied, expected) {
  const a = Buffer.from(typeof supplied === "string" ? supplied : "");
  const b = Buffer.from(typeof expected === "string" ? expected : "");
  return b.length >= 32 && a.length === b.length && timingSafeEqual(a, b);
}

export function createApiKeyMiddleware(getSecret) {
  if (typeof getSecret !== "function") throw new TypeError("An API secret provider is required");
  return function requireApiKey(req, res, next) {
    const secret = getSecret();
    if (typeof secret !== "string" || secret.length < 32) {
      return res.status(503).json({ error:"API authentication is not configured. Set an API_SECRET of at least 32 characters on the backend." });
    }
    const header = typeof req.headers?.authorization === "string" ? req.headers.authorization : "";
    const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!safeSecretEqual(supplied, secret)) return res.status(401).json({ error:"Unauthorized" });
    return next();
  };
}
