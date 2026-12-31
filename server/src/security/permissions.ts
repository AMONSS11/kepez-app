import type { Permission, Role } from "../../../lib/contract.ts";

const MANAGER: Permission[] = [
  "gate.scan",
  "bookings.read",
  "bookings.pay",
  "bookings.cancel",
  "matches.manage",
  "stadium.manage",
  "news.manage",
  "reports.read",
];

export const PERMISSIONS: Record<Role, Permission[]> = {
  fan: [],
  gate: ["gate.scan"],
  cashier: ["bookings.read", "bookings.pay"],
  manager: MANAGER,
  admin: [...MANAGER, "users.manage"],
};

export const isStaff = (role: Role) => role !== "fan";
