import { isDirectory } from "./codebase.ts";

/** Whether `location` lies inside the place a Check declared it examines. */
export function withinScope(location: string, scope: string): boolean {
  if (scope === "./") return true;
  if (isDirectory(scope)) return location.startsWith(scope);
  if (scope.includes("#")) return location === scope;
  return location === scope || location.startsWith(`${scope}#`);
}
