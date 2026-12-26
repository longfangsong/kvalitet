import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** Where the CLI keeps things: what belongs to the codebase goes with it, everything else stays out of it. */
export type Places = {
  layerMap: string;
  exemptions: string;
  /** One per kind of evaluation; a change review also depends on its base. */
  workDir: (kind: string) => string;
  latestReport: (kind: string) => string;
  archivedReport: (kind: string, finishedAt: string) => string;
  labels: string;
};

export function placesFor(root: string, stateDir: string | undefined): Places {
  const real = realpathSync(root);
  const id = `${path.basename(real)}-${createHash("sha256").update(real).digest("hex").slice(0, 8)}`;
  const base = stateDir ?? path.join(process.env["XDG_STATE_HOME"] ?? path.join(homedir(), ".local", "state"), "kvalitet");
  const state = path.join(path.resolve(base), id);
  return {
    layerMap: path.join(real, ".kvalitet", "layer-map.json"),
    exemptions: path.join(real, ".kvalitet", "exemptions.json"),
    workDir: (kind) => path.join(state, "work", kind),
    latestReport: (kind) => path.join(state, `latest-${kind}.json`),
    archivedReport: (kind, finishedAt) => path.join(state, "history", `${finishedAt.replaceAll(":", "-")}-${kind}.json`),
    labels: path.join(state, "labels.json"),
  };
}
