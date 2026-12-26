import { z } from "zod";

const Crate = z.object({ crate: z.object({ updated_at: z.string() }) });
const NpmPackage = z.object({ "dist-tags": z.object({ latest: z.string() }), time: z.record(z.string(), z.string()) });

/**
 * When a package last had a release; undefined when there is no such package. Rejects when the
 * registry cannot tell. Nothing but the name is sent.
 */
export async function lastRelease(registry: "crates.io" | "npm", name: string): Promise<Date | undefined> {
  const url =
    registry === "npm"
      ? `https://registry.npmjs.org/${name.replace("/", "%2F")}`
      : `https://crates.io/api/v1/crates/${encodeURIComponent(name)}`;
  const response = await fetch(url, {
    headers: { "user-agent": "kvalitet", accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${registry} answered ${response.status} for ${name}`);
  const body: unknown = await response.json();
  if (registry === "crates.io") return new Date(Crate.parse(body).crate.updated_at);
  const { "dist-tags": tags, time } = NpmPackage.parse(body);
  return new Date(time[tags.latest] ?? 0);
}
