import type { AppRouter } from "@masc-landing/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";
import type { Cell, SheetData } from "write-excel-file/browser";

type RoundSubmissions = inferRouterOutputs<AppRouter>["admin"]["listRoundSubmissions"];

const statusLabels = {
	pending: "Pending review",
	approved: "Approved",
	rejected: "Rejected",
} as const;

const preferenceStatusLabels = {
	not_submitted: "Not submitted",
	submitted: "Submitted",
	assigned: "Assigned",
} as const;

const admissionKindLabels = {
	open_registration: "Registration",
	application: "Application",
	promotion: "Promotion",
} as const;

const awarenessSourceLabels = {
	masc_fanpage: "MASC Fanpage",
	masc_community_group: "MASC Community Group",
	other_facebook_group: "Another Facebook group",
	other_organization_fanpage: "Another organization or club's fanpage",
	media_ambassador: "Media ambassador",
} as const;

const headerStyle = {
	backgroundColor: "#6550ED",
	textColor: "#FFFFFF",
	fontWeight: "bold" as const,
	align: "center" as const,
	alignVertical: "center" as const,
	wrap: true,
};

function textCell(value: string | null | undefined): Cell {
	return value ? { value, type: String } : null;
}

function numberCell(value: number): Cell {
	return { value, type: Number, format: "#,##0" };
}

function booleanCell(value: boolean): Cell {
	return { value, type: Boolean };
}

function dateCell(value: string | Date): Cell {
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : { value: date, type: Date, format: "yyyy-mm-dd hh:mm" };
}

function headerCell(value: string): Cell {
	return { value, type: String, ...headerStyle };
}

function localDateStamp(date = new Date()) {
	const year = String(date.getFullYear());
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export async function exportRoundSubmissionsToExcel(label: string, submissions: RoundSubmissions) {
	const usesTracks = submissions.some((submission) => submission.team.preferences.length > 0 || submission.team.assignedTrack);
	const headers = [
		"Team Name", "Team ID", "Registration Status", "Admission Method", "Is Eliminated", "Team Registered At",
		"Captain Name", "Captain Email", "Captain Phone", "Awareness Source", "Awareness Source Detail",
		"Source Team ID", "Source Team Name",
	];
	const columns = [
		{ width: 28 }, { width: 38 }, { width: 20 }, { width: 20 }, { width: 16 }, { width: 22 },
		{ width: 26 }, { width: 32 }, { width: 20 }, { width: 30 }, { width: 36 }, { width: 38 }, { width: 28 },
	];
	if (usesTracks) {
		headers.push("Assigned Track", "Preference Status", "Track Preferences");
		columns.push({ width: 32 }, { width: 20 }, { width: 54 });
	}
	headers.push("Attempt", "Original Filename", "MIME Type", "File Size (Bytes)", "First Submitted At", "Last Submitted At",
		"Score", "Feedback Published");
	columns.push({ width: 10 }, { width: 38 }, { width: 26 }, { width: 18 }, { width: 22 }, { width: 22 }, { width: 10 }, { width: 18 });
	const sheetData: SheetData = [
		headers.map(headerCell),
		...submissions.map((submission) => {
			const team = submission.team;
			const row: Cell[] = [
				textCell(team.name),
				textCell(team.id),
				textCell(statusLabels[team.status]),
				textCell(admissionKindLabels[team.admissionKind]),
				booleanCell(team.isEliminated),
				dateCell(team.createdAt),
				textCell(team.captainName),
				textCell(team.captainEmail),
				textCell(team.captainPhone),
				textCell(team.awarenessSource ? awarenessSourceLabels[team.awarenessSource] : null),
				textCell(team.awarenessSourceDetail),
				textCell(team.sourceTeamId),
				textCell(team.sourceTeamName),
			];
			if (usesTracks) row.push(
				textCell(team.assignedTrack?.name),
				textCell(preferenceStatusLabels[team.preferenceStatus]),
				textCell(team.preferences.map((preference, index) => `${index + 1}. ${preference.name}`).join(" | ")),
			);
			row.push(
				numberCell(submission.attemptNumber),
				textCell(submission.originalFilename),
				textCell(submission.mimeType),
				numberCell(submission.fileSize),
				dateCell(submission.createdAt),
				dateCell(submission.updatedAt),
				submission.score === null ? null : { value: submission.score, type: Number },
				booleanCell(submission.feedbackPublished),
			);
			return row;
		}),
	];

	const { default: writeExcelFile } = await import("write-excel-file/browser");
	const safeName = label.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Submissions";
	await writeExcelFile(sheetData, {
		sheet: safeName,
		columns,
		stickyRowsCount: 1,
		stickyColumnsCount: 2,
		orientation: "landscape",
	}).toFile(`masc-submissions-${safeName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${localDateStamp()}.xlsx`);
}
