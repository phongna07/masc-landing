import type { AppRouter } from "@masc-landing/api/routers/index";
import { localize, type CustomField } from "@masc-landing/api/rounds";
import type { inferRouterOutputs } from "@trpc/server";
import type { Cell, SheetData } from "write-excel-file/browser";

type ExportTeams = inferRouterOutputs<AppRouter>["admin"]["exportTeams"];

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

function booleanCell(value: boolean): Cell {
  return { value, type: Boolean };
}

function dateCell(value: string | Date, format: string): Cell {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : { value: date, type: Date, format };
}

function birthdateCell(value: string): Cell {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return { value: date, type: Date, format: "yyyy-mm-dd" };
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

export async function exportTeamsToExcel(roundName: string, teams: ExportTeams, customFields: CustomField[], locale: string) {
  const memberSlots = Math.max(1, ...teams.map((team) => team.members.length));
  const usesTracks = teams.some((team) => team.preferences.length > 0 || team.assignedTrack);
  const hasContacts = teams.some((team) => team.members.some((member) => member.phone || member.facebookProfileUrl));
  const teamFieldKeys = [...new Set([...customFields.filter((field) => field.scope === "team").map((field) => field.key),
    ...teams.flatMap((team) => Object.keys(team.answers))])];
  const memberFieldKeys = [...new Set([...customFields.filter((field) => field.scope === "member").map((field) => field.key),
    ...teams.flatMap((team) => team.members.flatMap((member) => Object.keys(member.answers)))])];
  const fieldLabel = (key: string) => localize(customFields.find((field) => field.key === key)?.label, locale) || key;
  const headers = [
    "Team ID", "Team Name", "Round", "Registration Status", "Is Eliminated", "Registered At", "Admission Method",
    "Source Round", "Source Team ID", "Source Team Name", "Captain Phone", "Awareness Source",
    "Awareness Source Detail",
  ];
  const columns = [
    { width: 38 }, { width: 28 }, { width: 22 }, { width: 20 }, { width: 16 }, { width: 22 }, { width: 22 },
    { width: 12 }, { width: 38 }, { width: 28 }, { width: 18 }, { width: 30 }, { width: 36 },
  ];
  if (usesTracks) {
    headers.push("Preference Status", "Preferences", "Assigned Track");
    columns.push({ width: 20 }, { width: 54 }, { width: 32 });
  }
  for (const key of teamFieldKeys) {
    headers.push(fieldLabel(key));
    columns.push({ width: 30 });
  }
  for (let slot = 1; slot <= memberSlots; slot += 1) {
    headers.push(`Member ${slot} Role`, `Member ${slot} Name`, `Member ${slot} Email`,
      `Member ${slot} Birthdate`, `Member ${slot} University`);
    columns.push({ width: 16 }, { width: 26 }, { width: 32 }, { width: 18 }, { width: 32 });
    if (hasContacts) {
      headers.push(`Member ${slot} Phone`, `Member ${slot} Facebook Profile`);
      columns.push({ width: 20 }, { width: 42 });
    }
    for (const key of memberFieldKeys) {
      headers.push(`Member ${slot} ${fieldLabel(key)}`);
      columns.push({ width: 26 });
    }
  }

  const sheetData: SheetData = [
    headers.map(headerCell),
    ...teams.map((team) => {
      const row: Cell[] = [
        textCell(team.id),
        textCell(team.name),
        textCell(roundName),
        textCell(statusLabels[team.status]),
        booleanCell(team.isEliminated),
        dateCell(team.createdAt, "yyyy-mm-dd hh:mm"),
        textCell(admissionKindLabels[team.admissionKind]),
        textCell(team.sourceRound),
        textCell(team.sourceTeamId),
        textCell(team.sourceTeamName),
        textCell(team.captainPhone),
        textCell(team.awarenessSource ? awarenessSourceLabels[team.awarenessSource] : null),
        textCell(team.awarenessSourceDetail),
      ];
      if (usesTracks) row.push(
        textCell(preferenceStatusLabels[team.preferenceStatus]),
        textCell(team.preferences.map((preference, index) => `${index + 1}. ${preference.name}`).join(" | ")),
        textCell(team.assignedTrack?.name),
      );
      for (const key of teamFieldKeys) row.push(textCell(team.answers[key]));
      for (let index = 0; index < memberSlots; index += 1) {
        const member = team.members[index];
        row.push(
          textCell(member ? member.isCaptain ? "Captain" : "Member" : null),
          textCell(member?.fullName),
          textCell(member?.email),
          member ? birthdateCell(member.birthdate) : null,
          textCell(member?.universityName),
        );
        if (hasContacts) row.push(textCell(member?.phone), textCell(member?.facebookProfileUrl));
        for (const key of memberFieldKeys) row.push(textCell(member?.answers[key]));
      }
      return row;
    }),
  ];

  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const safeName = roundName.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Teams";
  await writeExcelFile(sheetData, {
    sheet: safeName,
    columns,
    stickyRowsCount: 1,
    stickyColumnsCount: 2,
    orientation: "landscape",
  }).toFile(`masc-teams-${safeName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${localDateStamp()}.xlsx`);
}
