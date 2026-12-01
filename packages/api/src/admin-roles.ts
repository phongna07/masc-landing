import type { AdminRole } from "@masc-landing/db/schema/admin-emails";

export type { AdminRole } from "@masc-landing/db/schema/admin-emails";

export const adminAreas = [
  "overview",
  "announcements",
  "users",
  "teams",
  "mail",
  "rounds",
  "screening",
  "roundConfig",
  "activityLogs",
  "tickets",
  "salesLog",
  "checkIn",
  "entranceInfo",
  "manageAdmins",
] as const;

export type AdminArea = (typeof adminAreas)[number];

export const adminRoleConfig = {
  developer: {
    defaultRoute: "/admin",
    allowedAreas: adminAreas,
  },
  root: {
    defaultRoute: "/admin",
    allowedAreas: adminAreas.filter((area) => area !== "manageAdmins" && area !== "roundConfig"),
  },
  professional: {
    defaultRoute: "/admin/screening",
    allowedAreas: ["rounds", "screening"],
  },
  "entrance-staff": {
    defaultRoute: "/admin/check-in",
    allowedAreas: ["checkIn", "entranceInfo"],
  },
  "sales-collaborator": {
    defaultRoute: "/admin/sales-log",
    allowedAreas: ["salesLog"],
  },
} as const satisfies Record<
  AdminRole,
  { defaultRoute: string; allowedAreas: readonly AdminArea[] }
>;

export function canAccessAdminArea(role: AdminRole, area: AdminArea) {
  return (adminRoleConfig[role].allowedAreas as readonly AdminArea[]).includes(area);
}
