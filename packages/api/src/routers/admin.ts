import { router } from "../index";
import { adminManagementRouter } from "./admin-management";
import { mailProcedures } from "./admin/mail";
import { roundProcedures } from "./admin/rounds";
import { screeningProcedures } from "./admin/screening";
import { submissionProcedures } from "./admin/submissions";
import { teamProcedures } from "./admin/teams";
import { userProcedures } from "./admin/users";
import { roundConfigRouter } from "./round-config";

// The feature files share one flat router, so the "admin.<procedure>" names stay stable for the web
// app and for past activity-log entries.
export const adminRouter = router({
	manageAdmins: adminManagementRouter,
	roundConfig: roundConfigRouter,
	...roundProcedures,
	...userProcedures,
	...teamProcedures,
	...screeningProcedures,
	...mailProcedures,
	...submissionProcedures,
});
