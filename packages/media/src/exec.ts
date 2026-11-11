import { spawn } from "node:child_process";

export class CommandError extends Error {
  constructor(
    message: string,
    public readonly exitCode: number | null,
    public readonly stderr: string,
  ) {
    super(message);
    this.name = "CommandError";
  }
}

export interface RunOptions {
  signal?: AbortSignal | undefined;
  /** Called with each complete stdout line (used for ffmpeg -progress). */
  onStdoutLine?: ((line: string) => void) | undefined;
  /** Collect stdout into the result (avoid for large outputs). */
  captureStdout?: boolean;
}

const STDERR_TAIL = 4000;

/** Spawns a command without a shell (no injection), keeping only a bounded stderr tail. */
export function run(
  bin: string,
  args: string[],
  options: RunOptions = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      ...(options.signal ? { signal: options.signal } : {}),
    });
    let stdout = "";
    let stderr = "";
    let lineBuf = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (options.captureStdout) stdout += chunk;
      if (options.onStdoutLine) {
        lineBuf += chunk;
        let idx: number;
        while ((idx = lineBuf.indexOf("\n")) >= 0) {
          options.onStdoutLine(lineBuf.slice(0, idx).trim());
          lineBuf = lineBuf.slice(idx + 1);
        }
      }
    });
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-STDERR_TAIL);
    });
    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else
        reject(
          new CommandError(
            `${bin} exited with code ${code}: ${lastLines(stderr, 3)}`,
            code,
            stderr,
          ),
        );
    });
  });
}

export function lastLines(text: string, n: number): string {
  return text.trim().split("\n").slice(-n).join(" | ");
}
