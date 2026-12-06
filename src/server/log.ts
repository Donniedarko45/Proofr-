import "server-only";

/**
 * Structured JSON logs (one line per event) so Vercel, Datadog or any log drain
 * can filter on fields. Never pass CV text, email bodies, passwords or keys here.
 */

type Level = "debug" | "info" | "warn" | "error";

export type LogFields = Record<string, string | number | boolean | null | undefined>;

type EventFields = { error?: unknown } & Record<string, unknown>;

export interface Logger {
  debug(msg: string, fields?: EventFields): void;
  info(msg: string, fields?: EventFields): void;
  warn(msg: string, fields?: EventFields): void;
  error(msg: string, fields?: EventFields): void;
  child(fields: LogFields): Logger;
}

function errorFields(error: unknown): LogFields {
  if (error instanceof Error) {
    return { error: error.message, errorName: error.name };
  }
  if (error === undefined) return {};
  return { error: String(error) };
}

function write(level: Level, base: LogFields, msg: string, fields?: EventFields) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  const { error, ...rest } = fields ?? {};
  const line = JSON.stringify({
    level,
    time: new Date().toISOString(),
    msg,
    ...base,
    ...rest,
    ...errorFields(error),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function createLogger(base: LogFields = {}): Logger {
  return {
    debug: (msg, fields) => write("debug", base, msg, fields),
    info: (msg, fields) => write("info", base, msg, fields),
    warn: (msg, fields) => write("warn", base, msg, fields),
    error: (msg, fields) => write("error", base, msg, fields),
    child: (fields) => createLogger({ ...base, ...fields }),
  };
}

export const log = createLogger({ service: "reach" });
