import { z } from "zod";
import { runProcess } from "./process.ts";

export type PiSettings = { model: string; thinking: string; timeoutMs: number };

/** The person's own context files, skills and extensions stay out, so that a review does not depend on whose machine it runs on. */
const ISOLATED = [
  "--no-session",
  "--no-context-files",
  "--no-skills",
  "--no-extensions",
  "--no-prompt-templates",
  "--no-mcp",
  "--no-approve",
];
const READ_ONLY = ["--tools", "read,grep,find,ls"];

const MessageEnd = z.object({
  type: z.literal("message_end"),
  message: z.object({
    role: z.literal("assistant"),
    stopReason: z.string().optional(),
    errorMessage: z.string().nullish(),
    content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })),
  }),
});

/** Asks a model in a fresh context, with nothing but reading tools in `cwd`; returns its last message. */
export async function askPi(system: string, prompt: string, cwd: string, settings: PiSettings): Promise<string> {
  const args = ["-p", "--mode", "json", ...ISOLATED, ...READ_ONLY];
  // The prompt goes through stdin: it can be longer than an argument may be.
  const events = await runProcess(
    "pi",
    [...args, "--model", settings.model, "--thinking", settings.thinking, "--system-prompt", system],
    { cwd, input: prompt, timeoutMs: settings.timeoutMs },
  );
  const last = events
    .split("\n")
    .filter((line) => line.includes('"message_end"'))
    .flatMap((line) => MessageEnd.safeParse(parseJson(line)).data ?? [])
    .at(-1)?.message;
  if (last === undefined) throw new Error("pi ended without an answer");
  if (last.stopReason === "error" || last.stopReason === "aborted") {
    throw new Error(`pi: ${last.errorMessage ?? last.stopReason}`);
  }
  return last.content.flatMap(({ type, text }) => (type === "text" && text !== undefined ? [text] : [])).join("");
}

/** The JSON object in an answer that may have prose or a code fence around it. */
export function jsonIn(answer: string): unknown {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  return start === -1 || end < start ? undefined : parseJson(answer.slice(start, end + 1));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
