/**
 * El panel es local (corre dentro de opensoma Studio): sin usuarios ni roles.
 */
export type PackAction =
  | "pack:list"
  | "pack:view"
  | "pack:create"
  | "pack:edit"
  | "pack:delete";

export function can(_action: PackAction): boolean {
  return true;
}

export function assertCan(_action: PackAction): void {
  // no-op en local
}
