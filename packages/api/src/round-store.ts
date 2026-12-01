import { db } from "@masc-landing/db";
import {
	roundAdmissionPaths,
	roundDeliverables,
	rounds,
	roundTracks,
} from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { asc, eq, inArray, isNull } from "drizzle-orm";

import { type AdmissionForm, parseAdmissionForm, type RoundId } from "./rounds";

export type RoundRow = typeof rounds.$inferSelect;
export type AdmissionPathRow = typeof roundAdmissionPaths.$inferSelect;
export type TrackRow = typeof roundTracks.$inferSelect;
export type DeliverableRow = typeof roundDeliverables.$inferSelect;

export type AdmissionPathConfig = Omit<AdmissionPathRow, "form"> & { form: AdmissionForm };

export type RoundConfig = RoundRow & {
	admissionPaths: AdmissionPathConfig[];
	/** The single non-promotion path (registration or application), if any. */
	registrationPath: AdmissionPathConfig | null;
	tracks: TrackRow[];
	/** Includes archived deliverables; use activeDeliverables for anything participants act on. */
	deliverables: DeliverableRow[];
};

async function loadConfigs(roundRows: RoundRow[]): Promise<RoundConfig[]> {
	if (!roundRows.length) return [];
	const ids = roundRows.map((round) => round.id);
	const [paths, tracks, deliverables] = await Promise.all([
		db.select().from(roundAdmissionPaths).where(inArray(roundAdmissionPaths.roundId, ids))
			.orderBy(asc(roundAdmissionPaths.displayOrder), asc(roundAdmissionPaths.createdAt)),
		db.select().from(roundTracks).where(inArray(roundTracks.roundId, ids))
			.orderBy(asc(roundTracks.displayOrder), asc(roundTracks.createdAt)),
		db.select().from(roundDeliverables)
			.where(inArray(roundDeliverables.roundId, ids))
			.orderBy(asc(roundDeliverables.displayOrder), asc(roundDeliverables.createdAt)),
	]);
	return roundRows.map((round) => {
		const admissionPaths = paths.filter((path) => path.roundId === round.id)
			.map((path) => ({ ...path, form: parseAdmissionForm(path.form) }));
		return {
			...round,
			admissionPaths,
			registrationPath: admissionPaths.find((path) => path.kind !== "promotion") ?? null,
			tracks: tracks.filter((track) => track.roundId === round.id),
			deliverables: deliverables.filter((deliverable) => deliverable.roundId === round.id),
		};
	});
}

export async function listRoundConfigs(options: { includeArchived?: boolean } = {}) {
	const rows = await db.select().from(rounds)
		.where(options.includeArchived ? undefined : isNull(rounds.archivedAt))
		.orderBy(asc(rounds.displayOrder), asc(rounds.createdAt));
	return loadConfigs(rows);
}

export async function findRoundConfig(roundId: RoundId) {
	const rows = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
	const [config] = await loadConfigs(rows);
	return config ?? null;
}

export async function requireRoundConfig(roundId: RoundId) {
	const config = await findRoundConfig(roundId);
	if (!config) throw new TRPCError({ code: "NOT_FOUND", message: "ROUND_NOT_FOUND" });
	return config;
}

export async function requireRoundRow(roundId: RoundId) {
	const [round] = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
	if (!round) throw new TRPCError({ code: "NOT_FOUND", message: "ROUND_NOT_FOUND" });
	return round;
}

export async function requireDeliverable(deliverableId: string) {
	const [deliverable] = await db.select().from(roundDeliverables)
		.where(eq(roundDeliverables.id, deliverableId)).limit(1);
	if (!deliverable) throw new TRPCError({ code: "NOT_FOUND", message: "DELIVERABLE_NOT_FOUND" });
	return deliverable;
}

export function usesTracks(round: Pick<RoundRow, "trackMode">) {
	return round.trackMode !== "none";
}

export function activeDeliverables(config: RoundConfig) {
	return config.deliverables.filter((deliverable) => deliverable.archivedAt === null);
}

export function activeTracks(config: RoundConfig) {
	return config.tracks.filter((track) => track.isActive);
}

/** Public view of a round for participants. */
export function publicRoundView(config: RoundConfig) {
	return {
		id: config.id,
		slug: config.slug,
		name: config.name,
		tagline: config.tagline,
		description: config.description,
		eliminationMessage: config.eliminationMessage,
		displayOrder: config.displayOrder,
		teamSizeMin: config.teamSizeMin,
		teamSizeMax: config.teamSizeMax,
		admissionOpen: config.admissionOpen,
		submissionOpen: config.submissionOpen,
		isEnded: config.isEnded,
		dashboardVisible: config.dashboardVisible,
		problemStatementPublished: config.problemStatementPublished,
		trackMode: config.trackMode,
		preferenceCount: config.preferenceCount,
		registrationPath: config.registrationPath ? {
			id: config.registrationPath.id,
			kind: config.registrationPath.kind,
			form: config.registrationPath.form,
		} : null,
		promotionSourceRoundIds: config.admissionPaths
			.filter((path) => path.kind === "promotion" && path.sourceRoundId)
			.map((path) => path.sourceRoundId!),
		tracks: activeTracks(config).map((track) => ({ id: track.id, name: track.name })),
		deliverables: activeDeliverables(config).map((deliverable) => ({
			id: deliverable.id,
			name: deliverable.name,
			acceptedFileTypes: deliverable.acceptedFileTypes,
			maxAttempts: deliverable.maxAttempts,
			maxFileSize: deliverable.maxFileSize,
			requiresTrack: deliverable.requiresTrack,
			isOpen: deliverable.isOpen,
		})),
	};
}
export type PublicRound = ReturnType<typeof publicRoundView>;

export async function listPublicRounds() {
	return (await listRoundConfigs()).map(publicRoundView);
}

/** Id, slug and name of every round (archived included), for labels and slug routing. */
export async function listRoundSummaries() {
	return db.select({ id: rounds.id, slug: rounds.slug, name: rounds.name, archivedAt: rounds.archivedAt })
		.from(rounds).orderBy(asc(rounds.displayOrder), asc(rounds.createdAt));
}
export type RoundSummary = Awaited<ReturnType<typeof listRoundSummaries>>[number];
