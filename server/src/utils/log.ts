// Structured, deliberately allowlisted logs: never include errors, request paths,
// query strings, bodies, email addresses, tokens, or provider responses.
export function log(
  level: "info" | "warn" | "error",
  event: string,
  requestId?: string,
) {
  const record = {
    time: new Date().toISOString(),
    level,
    event,
    ...(requestId ? { requestId } : {}),
  };
  if (level === "error") console.error(JSON.stringify(record));
  else if (level === "warn") console.warn(JSON.stringify(record));
  else console.info(JSON.stringify(record));
}
