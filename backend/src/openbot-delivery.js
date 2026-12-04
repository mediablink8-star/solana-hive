export function isTransientOpenBotError(error) {
  if (error?.permanent === true) return false;
  if (error?.transient === true) return true;
  const status = Number(error?.status);
  if (status === 408 || status === 429 || status >= 500) return true;
  return error?.name === "AbortError" || error?.name === "TimeoutError" || /timeout|timed out|fetch failed|network/i.test(String(error?.message || ""));
}

export async function runOpenBotDelivery(message, deps) {
  const { beforeSubmit = async () => ({ startedAt:message.providerSubmissionStartedAt || new Date().toISOString() }), submit, poll, rememberDelivery, result, retry, fail, wait, now = Date.now,
    timeoutMs = 5 * 60 * 1000, answerGraceMs = 45 * 1000, pollIntervalMs = 2000 } = deps;
  let deliveryId = message.deliveryId || null;
  try {
    if (!deliveryId) {
      if (message.providerSubmissionStartedAt) {
        throw Object.assign(new Error("OpenBot submission outcome is unknown; refusing to dispatch the same message again without a saved delivery ID."), {
          permanent:true,
          ambiguousSubmission:true,
        });
      }
      const submission = await beforeSubmit(message);
      const startedAt = Date.parse(submission?.startedAt || "");
      if (!Number.isFinite(startedAt) || now() - startedAt >= 24 * 60 * 60 * 1000) {
        throw Object.assign(new Error("OpenBot retry window expired without a saved delivery ID; refusing to risk duplicate dispatch."), { permanent:true });
      }
      let receipt;
      try {
        receipt = await submit(message);
      } catch (error) {
        if (isTransientOpenBotError(error) && Number(error?.status) !== 429) {
          throw Object.assign(new Error("OpenBot submission timed out or failed after dispatch began; its outcome is unknown, so the relay will not submit it again."), {
            permanent:true,
            ambiguousSubmission:true,
          });
        }
        throw error;
      }
      deliveryId = receipt?.deliveries?.[0]?.id;
      if (!deliveryId) throw Object.assign(new Error("OpenBot accepted the message without returning a delivery ID; its outcome is unknown, so the relay will not submit it again."), {
        permanent:true,
        ambiguousSubmission:true,
      });
      await rememberDelivery(message, deliveryId);
    }
    const deadline = now() + timeoutMs;
    let completedWithoutAnswerAt = null;
    while (now() < deadline) {
      const delivery = await poll(message, deliveryId);
      if (delivery?.status === "completed") {
        const answer = typeof delivery.answer === "string" ? delivery.answer.trim() : "";
        if (answer) {
          await result(message, deliveryId, "completed", answer);
          return "completed";
        }
        if (delivery.error) throw Object.assign(new Error(delivery.error), { permanent: true });
        if (completedWithoutAnswerAt === null) completedWithoutAnswerAt = now();
        if (now() - completedWithoutAnswerAt >= answerGraceMs) throw Object.assign(new Error("OpenBot delivery completed without answer text."), { permanent: true });
      } else if (["failed", "interrupted", "cancelled"].includes(delivery?.status)) {
        throw Object.assign(new Error(delivery.error || `OpenBot delivery ended as ${delivery.status}.`), { permanent: true });
      }
      await wait(pollIntervalMs);
    }
    throw Object.assign(new Error("OpenBot delivery is still processing after the relay wait window."), { transient: true });
  } catch (error) {
    if (isTransientOpenBotError(error)) {
      await retry(message, error);
      return "retrying";
    }
    await fail(message, deliveryId, error);
    return "failed";
  }
}
