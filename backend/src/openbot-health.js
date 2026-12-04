export function buildOpenBotHealth({ relayKey, chatKey, lastSeenAt, now = Date.now() }) {
  const relayConfigured = typeof relayKey === "string" && relayKey.length >= 32;
  const chatConfigured = typeof chatKey === "string" && chatKey.length >= 32;
  const lastSeenTime = Date.parse(lastSeenAt || "");
  const connected = Number.isFinite(lastSeenTime) && now - lastSeenTime >= 0 && now - lastSeenTime < 45000;

  return {
    // Keep `configured` as the existing readiness flag, scoped to the relay.
    // Chat access is an independent capability and must not hide relay readiness.
    configured: relayConfigured,
    relayConfigured,
    chatConfigured,
    connected,
    lastSeenAt: lastSeenAt || null,
  };
}
