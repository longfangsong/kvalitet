import assert from "node:assert/strict";
import test from "node:test";
import { resolveLocation, type Codebase } from "./codebase.ts";

const names = ["Client.run", "Client.stop", "Server.stop", "run_all"];
const codebase = {
  symbols: names.map((name) => ({ location: `src/a.rs#${name}`, file: "src/a.rs" })),
} as unknown as Codebase;

test("a loosely written location resolves only when it means exactly one symbol", () => {
  const resolved = (location: string) => resolveLocation(codebase, location);
  assert.equal(resolved("src/a.rs#run"), "src/a.rs#Client.run");
  assert.equal(resolved("src/a.rs#Client::run"), "src/a.rs#Client.run");
  assert.equal(resolved(" src/a.rs#run_all "), "src/a.rs#run_all");
  assert.equal(resolved("src/a.rs#stop"), "src/a.rs#stop", "two types have it");
  assert.equal(resolved("src/a.rs#nothing"), "src/a.rs#nothing");
  assert.equal(resolved("src/b.rs#run"), "src/b.rs#run");
  assert.equal(resolved("src/a.rs"), "src/a.rs");
});
