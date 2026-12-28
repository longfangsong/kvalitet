import { spawn } from "node:child_process";

export type ProcessOptions = { cwd?: string; input?: string; timeoutMs: number; env?: Record<string, string> };

/** Runs a program to its end and returns what it printed. Rejects when it fails, is missing, or takes too long. */
export function runProcess(command: string, args: readonly string[], options: ProcessOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      env: { ...process.env, ...options.env },
      stdio: "pipe",
      timeout: options.timeoutMs,
      killSignal: "SIGKILL",
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    // A program that exits without reading its input is judged by its exit code, not by the broken pipe.
    child.stdin.on("error", () => {});
    child.stdin.end(options.input ?? "");
    child.on("error", (error) => reject(new Error(`${command}: ${error.message}`)));
    child.on("close", (code, signal) => {
      if (code === 0) return resolve(Buffer.concat(stdout).toString("utf8"));
      const how = signal === null ? `exited with ${code}` : `was stopped by ${signal} (limit ${options.timeoutMs} ms)`;
      reject(new Error(`${command} ${how}: ${Buffer.concat(stderr).toString("utf8").trim().slice(-500)}`));
    });
  });
}
