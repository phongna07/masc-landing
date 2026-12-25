import type { AppRouter } from "@masc-landing/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";

import type { authClient } from "@/lib/auth-client";

export type Session = typeof authClient.$Infer.Session;
export type Outputs = inferRouterOutputs<AppRouter>;
export type PublicRound = Outputs["registration"]["rounds"][number];
export type Membership = Outputs["registration"]["current"];
export type RegisteredMembership = Extract<Membership, { registered: true }>;
export type Memberships = Outputs["registration"]["memberships"];
export type SubmissionStatuses = Outputs["roundSubmission"]["statuses"];
export type UploadLimits = Outputs["uploadLimits"];
export type UserAnnouncements = Outputs["userAnnouncements"]["listMine"];
export type RegistrationPath = NonNullable<PublicRound["registrationPath"]>;
