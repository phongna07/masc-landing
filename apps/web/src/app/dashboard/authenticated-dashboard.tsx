import { getRoundMemberships } from "@masc-landing/api/registration-memberships";
import { listPublicRounds } from "@masc-landing/api/round-store";
import { getRoundSubmissionStatuses } from "@masc-landing/api/routers/round-submission";
import { getUserAnnouncements } from "@masc-landing/api/routers/user-announcements";
import { getUploadLimits } from "@masc-landing/api/upload-limits";
import { env } from "@masc-landing/env/web";
import { redirectToLogin } from "@/lib/login-redirect";
import { seasonStatus } from "@/lib/season";
import { getServerSession } from "@/lib/server-session";

import Dashboard from "./dashboard";

export default async function AuthenticatedDashboard({ activeRound }: { activeRound: string | null }) {
  const session = await getServerSession();

  if (!session?.user) {
    const rounds = activeRound ? await listPublicRounds() : [];
    const slug = rounds.find((round) => round.id === activeRound)?.slug;
    return redirectToLogin(slug ? `/dashboard/${slug}` : "/dashboard");
  }

  const user = { id: session.user.id, email: session.user.email };
  const [rounds, memberships, submissionStatuses, uploadLimits, userAnnouncements] = await Promise.all([
    listPublicRounds(),
    getRoundMemberships(user),
    getRoundSubmissionStatuses(user),
    getUploadLimits(),
    getUserAnnouncements(user.id),
  ]);

  return <Dashboard session={session} activeRound={activeRound}
    initialRounds={rounds} initialMemberships={memberships}
    initialSubmissionStatuses={submissionStatuses} initialUploadLimits={uploadLimits}
    initialUserAnnouncements={userAnnouncements}
    showTicketSale={env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && !seasonStatus(Date.now()).ended} />;
}
