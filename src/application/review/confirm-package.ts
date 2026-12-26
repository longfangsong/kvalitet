import type { Candidate } from "../../domain/finding.ts";
import { lastRelease } from "../../infra/package-registry.ts";

const STILL_MAINTAINED_MS = 2 * 365 * 24 * 60 * 60_000;

/**
 * Whether a recommended package is real and still released: models invent package names.
 * Rejects when the registry cannot be asked.
 */
export async function isPackageConfirmed({ package: recommended }: Candidate): Promise<boolean> {
  if (recommended === undefined) return false;
  const released = await lastRelease(recommended.registry, recommended.name);
  return released !== undefined && Date.now() - released.getTime() < STILL_MAINTAINED_MS;
}
