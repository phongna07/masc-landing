"use client";

import type { AppRouter } from "@masc-landing/api/routers/index";
import type { RoundId } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@masc-landing/ui/components/dialog";
import { Input } from "@masc-landing/ui/components/input";
import { Label } from "@masc-landing/ui/components/label";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { PencilIcon, UserMinusIcon, UserPlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";

type Member = inferRouterOutputs<AppRouter>["admin"]["getTeam"]["members"][number];
type Team = { round: RoundId; teamId: string };

const fields = [
	{ name: "fullName", label: "name", type: "text", required: true, maxLength: 120 },
	{ name: "email", label: "email", type: "email", required: true, maxLength: 254 },
	{ name: "birthdate", label: "birthdate", type: "date", required: true },
	{ name: "universityName", label: "university", type: "text", required: true, maxLength: 160 },
	{ name: "phone", label: "phone", type: "tel", required: false, maxLength: 40 },
	{ name: "facebookProfileUrl", label: "facebookProfile", type: "url", required: false, maxLength: 2048 },
] as const;
type FieldName = (typeof fields)[number]["name"];
type Details = Record<FieldName, string>;
const optionalFields = new Set<FieldName>(["phone", "facebookProfileUrl"]);
const knownErrors = ["EMAIL_ALREADY_REGISTERED", "MEMBER_HAS_SUBMISSIONS", "TEAM_FULL"] as const;

function useRosterFeedback({ round, teamId }: Team, onDone?: () => void) {
	const queryClient = useQueryClient();
	const t = useTranslations("Admin.teams.roster");
	return {
		onSuccess: async () => {
			onDone?.();
			toast.success(t("saved"));
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: trpc.admin.getTeam.queryKey({ round, teamId }) }),
				queryClient.invalidateQueries({ queryKey: trpc.admin.listTeams.queryKey() }),
				queryClient.invalidateQueries({ queryKey: trpc.admin.getTeamStats.queryKey({ round }) }),
			]);
		},
		onError: (error: { message: string }) => {
			const known = knownErrors.find((message) => message === error.message);
			toast.error(t(known ? `errors.${known}` : "errors.failed"));
		},
	};
}

/** Adds a member, or edits one when `member` is given. Only the changed fields are sent and logged. */
export function MemberDialog({ team, member, captainPhone }: { team: Team; member?: Member; captainPhone?: string }) {
	const t = useTranslations("Admin");
	const [open, setOpen] = useState(false);
	const initial: Details = {
		fullName: member?.fullName ?? "", email: member?.email ?? "", birthdate: member?.birthdate ?? "",
		universityName: member?.universityName ?? "",
		phone: (member?.isCaptain ? captainPhone : member?.phone) ?? "", facebookProfileUrl: member?.facebookProfileUrl ?? "",
	};
	const [details, setDetails] = useState(initial);
	const feedback = useRosterFeedback(team, () => setOpen(false));
	const update = useMutation(trpc.admin.updateTeamMember.mutationOptions(feedback));
	const add = useMutation(trpc.admin.addTeamMember.mutationOptions(feedback));
	const pending = update.isPending || add.isPending;
	const changed = fields.filter(({ name }) => details[name].trim() !== initial[name]).map(({ name }) => name);
	const value = (name: FieldName) => details[name].trim() || null;
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (pending || !changed.length) return;
		if (member) {
			update.mutate({ ...team, memberId: member.id, personalDetails: Object.fromEntries(changed.map((name) => [name, value(name)])) });
		} else {
			add.mutate({ ...team, personalDetails: { fullName: details.fullName, email: details.email, birthdate: details.birthdate,
				universityName: details.universityName, phone: value("phone"), facebookProfileUrl: value("facebookProfileUrl") } });
		}
	};
	return <>
		<Button size="sm" variant="outline" aria-label={member ? t("teams.roster.editMember", { name: member.fullName }) : undefined}
			onClick={() => { setDetails(initial); setOpen(true); }}>
			{member ? <PencilIcon aria-hidden="true" /> : <UserPlusIcon aria-hidden="true" />}{t(member ? "teams.roster.edit" : "teams.roster.add")}</Button>
		<Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
			<DialogContent className="p-6">
				<DialogHeader><DialogTitle>{t(member ? "teams.roster.editTitle" : "teams.roster.addTitle")}</DialogTitle>
					<DialogDescription>{t("teams.roster.formDescription")}</DialogDescription></DialogHeader>
				<form className="admin-management-form mt-6 grid gap-5" onSubmit={submit}>
					{fields.map((field) => {
						const id = `member-${field.name}`;
						const fixed = field.name === "email" && member?.isCaptain;
						return <div className="grid gap-2" key={field.name}>
							<Label htmlFor={id}>{t(`fields.${field.label}`)}{optionalFields.has(field.name) && !(member?.isCaptain && field.name === "phone")
								? ` (${t("teams.roster.optional")})` : ""}</Label>
							<Input id={id} type={field.type} autoComplete="off" disabled={pending || fixed}
								required={field.required || (field.name === "phone" && member?.isCaptain)}
								maxLength={"maxLength" in field ? field.maxLength : undefined}
								aria-describedby={field.name === "email" ? `${id}-hint` : undefined} value={details[field.name]}
								onChange={(event) => setDetails({ ...details, [field.name]: event.target.value })} />
							{field.name === "email" && <p className="field-hint" id={`${id}-hint`}>{t(fixed ? "teams.roster.captainEmailHint" : "teams.roster.emailHint")}</p>}
						</div>;
					})}
					<DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>{t("actions.cancel")}</Button>
						<Button type="submit" disabled={pending || !changed.length}>{t(pending ? "teams.roster.saving" : "teams.roster.save")}</Button></DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	</>;
}

export function RemoveMemberButton({ team, member }: { team: Team; member: Member }) {
	const t = useTranslations("Admin");
	const remove = useMutation(trpc.admin.removeTeamMember.mutationOptions(useRosterFeedback(team)));
	return <ConfirmationDialog
		trigger={<Button size="sm" variant="destructive" disabled={remove.isPending}
			aria-label={t("teams.roster.removeMember", { name: member.fullName })}><UserMinusIcon aria-hidden="true" />{t("teams.roster.remove")}</Button>}
		title={t("teams.roster.removeTitle", { name: member.fullName })} description={t("teams.roster.removeDescription")}
		confirmLabel={t("teams.roster.remove")} cancelLabel={t("actions.cancel")} icon={<UserMinusIcon />} tone="destructive"
		onConfirm={() => remove.mutate({ ...team, memberId: member.id })} />;
}

export function RenameTeamButton({ team, name }: { team: Team; name: string }) {
	const t = useTranslations("Admin");
	const [draft, setDraft] = useState<string | null>(null);
	const rename = useMutation(trpc.admin.renameTeam.mutationOptions(useRosterFeedback(team, () => setDraft(null))));
	return <>
		<Button size="sm" variant="outline" onClick={() => setDraft(name)}><PencilIcon aria-hidden="true" />{t("teams.roster.rename")}</Button>
		<Dialog open={draft !== null} onOpenChange={(open) => { if (!open && !rename.isPending) setDraft(null); }}>
			<DialogContent className="p-6">
				<DialogHeader><DialogTitle>{t("teams.roster.rename")}</DialogTitle><DialogDescription>{t("teams.roster.formDescription")}</DialogDescription></DialogHeader>
				<form className="admin-management-form mt-6 grid gap-5" onSubmit={(event) => {
					event.preventDefault();
					if (draft?.trim() && !rename.isPending) rename.mutate({ ...team, teamName: draft });
				}}>
					<div className="grid gap-2"><Label htmlFor="team-name">{t("fields.team")}</Label>
						<Input id="team-name" required maxLength={100} autoComplete="off" disabled={rename.isPending} value={draft ?? ""}
							onChange={(event) => setDraft(event.target.value)} /></div>
					<DialogFooter><Button type="button" variant="outline" disabled={rename.isPending} onClick={() => setDraft(null)}>{t("actions.cancel")}</Button>
						<Button type="submit" disabled={rename.isPending || !draft?.trim() || draft.trim() === name}>{t(rename.isPending ? "teams.roster.saving" : "teams.roster.save")}</Button></DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	</>;
}
