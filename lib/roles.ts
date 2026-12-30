import type { Role } from "./contract.ts";

export const ROLE_NAMES: Record<Role, string> = {
  fan: "Azarkeş",
  gate: "Qapı nəzarətçisi",
  cashier: "Kassir",
  manager: "Menecer",
  admin: "Admin",
};
export const ROLES = Object.keys(ROLE_NAMES) as Role[];
