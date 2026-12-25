import { db } from "@masc-landing/db";
import { adminActivityLogs, adminEmails, user } from "@masc-landing/db/schema/index";
import { and, count, desc, eq, lt, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import { adminAreaProcedure } from "../../index";
import { searchCondition } from "../../search";
import { idSchema, pageInput } from "./shared";

const usersProcedure = adminAreaProcedure("users");
const activityLogsProcedure = adminAreaProcedure("activityLogs");
const activityLogPageSize = 25;
const userPageSize = 50;
const hiddenActivityLogProcedurePaths = [
	"admin.createTeamFileUrl",
	"admin.createScreeningFileUrl",
	"admin.createRoundPdfExportDownloadUrl",
	"admin.createRoundDownloadUrl",
	"admin.createRoundPreviewUrl",
	"admin.previewMailCampaign",
	"roundProblemStatement.createAdminDownloadUrl",
];

export const userProcedures = {
	listActivityLogs: activityLogsProcedure.input(z.object({
		cursor: z.object({ createdAt: z.coerce.date(), id: idSchema }).optional(),
	})).query(async ({ input }) => {
		const rows = await db.select().from(adminActivityLogs)
			.where(and(
				notInArray(adminActivityLogs.procedurePath, hiddenActivityLogProcedurePaths),
				input.cursor ? or(
					lt(adminActivityLogs.createdAt, input.cursor.createdAt),
					and(eq(adminActivityLogs.createdAt, input.cursor.createdAt), lt(adminActivityLogs.id, input.cursor.id)),
				) : undefined,
			))
			.orderBy(desc(adminActivityLogs.createdAt), desc(adminActivityLogs.id))
			.limit(activityLogPageSize + 1);
		const items = rows.slice(0, activityLogPageSize);
		const lastItem = items.at(-1);
		return {
			items,
			nextCursor: rows.length > activityLogPageSize && lastItem ? { createdAt: lastItem.createdAt, id: lastItem.id } : null,
		};
	}),
	listUsers: usersProcedure.input(pageInput).query(async ({ input }) => {
		const where = searchCondition(input.search, [user.name, user.email]);
		const [users, [matching]] = await Promise.all([db.select({
			id: user.id, name: user.name, email: user.email,
			emailVerified: user.emailVerified, image: user.image, adminRole: adminEmails.role,
			createdAt: user.createdAt, updatedAt: user.updatedAt,
		}).from(user)
			.leftJoin(adminEmails, eq(adminEmails.email, sql`lower(btrim(${user.email}))`))
			.where(where).orderBy(desc(user.createdAt), user.id).limit(userPageSize).offset(input.page * userPageSize),
			db.select({ total: count() }).from(user).where(where),
		]);
		return {
			items: users.map(({ adminRole, ...listedUser }) => ({ ...listedUser, role: adminRole ?? ("user" as const) })),
			total: matching?.total ?? 0,
			pageSize: userPageSize,
		};
	}),
	getUserStats: usersProcedure.query(async () => {
		const [stats] = await db.select({ totalUsers: count() }).from(user);
		return { totalUsers: Number(stats?.totalUsers ?? 0) };
	}),
};
