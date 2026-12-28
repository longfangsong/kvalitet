import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { readConfig, writeConfig } from "./config.ts";

test("reads a repository config with defaults", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kvalitet-config-"));
  const file = path.join(dir, "config.json");
  writeFileSync(
    file,
    JSON.stringify({
      model: "provider/model",
      rules: {
        "naming/public-contract": {
          confirmation: { kind: "nominate-vote", nominations: 3, votes: 3, needed: 2 },
          options: { max: 3 },
        },
      },
    }),
  );
  const config = readConfig(file);
  assert.equal(config?.model, "provider/model");
  assert.equal(config?.rules["naming/public-contract"]?.enabled, true);
  assert.equal(config?.rules["naming/public-contract"]?.confirmation?.kind, "nominate-vote");
});

test("returns undefined when the file is missing", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kvalitet-config-"));
  assert.equal(readConfig(path.join(dir, "missing.json")), undefined);
});

test("writes and reads back", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kvalitet-config-"));
  const file = path.join(dir, "nested", "config.json");
  writeConfig(file, { model: "provider/model", rules: { "naming/x": { enabled: false } } });
  assert.deepEqual(readConfig(file), { model: "provider/model", rules: { "naming/x": { enabled: false } } });
});

test("rejects a malformed confirmation", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kvalitet-config-"));
  const file = path.join(dir, "config.json");
  writeFileSync(file, JSON.stringify({ rules: { x: { confirmation: { kind: "single", votes: 5 } } } }));
  assert.throws(() => readConfig(file), /config\.json/);
});
