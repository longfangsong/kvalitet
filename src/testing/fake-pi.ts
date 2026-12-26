import { appendFileSync, chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** What to answer to a question that contains all of `when`; the first match counts. */
export type Reply = { when: string[]; answer?: unknown; fail?: boolean };

/** Puts a `pi` first on the PATH that gives prepared answers, and nominates or approves nothing by itself. */
export class FakePi {
  readonly #directory = mkdtempSync(path.join(tmpdir(), "kvalitet-fake-pi-"));

  constructor() {
    const program = `#!${process.execPath}
import { appendFileSync, readFileSync } from "node:fs";
const question = readFileSync(0, "utf8");
const replies = JSON.parse(readFileSync(${JSON.stringify(path.join(this.#directory, "replies.json"))}, "utf8"));
appendFileSync(${JSON.stringify(this.#log)}, JSON.stringify({ args: process.argv.slice(2), question }) + "\\n");
const reply = replies.find(({ when }) => when.every((part) => question.includes(part)));
if (reply?.fail) { console.error("model unavailable"); process.exit(1); }
const nothing = { candidates: [], groups: [], refutation: "", holds: false, fixIsHarmful: false, reason: "" };
const text = "Here you are:\\n\`\`\`json\\n" + JSON.stringify(reply?.answer ?? nothing) + "\\n\`\`\`";
console.log(JSON.stringify({ type: "session" }));
console.log(JSON.stringify({ type: "message_end", message: { role: "assistant", stopReason: "stop", content: [{ type: "text", text }] } }));
`;
    const file = path.join(this.#directory, "pi");
    writeFileSync(path.join(this.#directory, "package.json"), '{"type":"module"}');
    writeFileSync(file, program);
    chmodSync(file, 0o755);
    process.env["PATH"] = `${this.#directory}${path.delimiter}${process.env["PATH"]}`;
    this.reply([]);
  }

  get #log(): string {
    return path.join(this.#directory, "questions.jsonl");
  }

  /** Sets the answers from here on, and forgets the questions so far. */
  reply(replies: Reply[]): void {
    writeFileSync(path.join(this.#directory, "replies.json"), JSON.stringify(replies));
    writeFileSync(this.#log, "");
  }

  questions(): { args: string[]; question: string }[] {
    appendFileSync(this.#log, "");
    return readFileSync(this.#log, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
  }
}
