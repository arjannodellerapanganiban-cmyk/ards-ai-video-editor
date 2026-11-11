import { pino, type Logger } from "pino";

export function createLogger(level: string): Logger {
  return pino({ name: "ards-worker", level, redact: ["*.ADMIN_TOKEN", "*.ANTHROPIC_API_KEY"] });
}

/**
 * Logs the first error immediately, then at most once per interval with a
 * count of suppressed repeats. Prevents log floods when Redis is down
 * (BullMQ emits an error on every reconnect attempt).
 */
export function throttledErrorLogger(
  log: (err: unknown, suppressed: number) => void,
  intervalMs = 30_000,
  now: () => number = Date.now,
): (err: unknown) => void {
  let lastAt = Number.NEGATIVE_INFINITY;
  let suppressed = 0;
  return (err) => {
    const t = now();
    if (t - lastAt >= intervalMs) {
      log(err, suppressed);
      lastAt = t;
      suppressed = 0;
    } else {
      suppressed++;
    }
  };
}
