import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { db } from "@masc-landing/db";
import { session, verification } from "@masc-landing/db/schema/auth";
import { ticketRateLimits } from "@masc-landing/db/schema/tickets";
import { env } from "@masc-landing/env/server";
import { lt, sql } from "drizzle-orm";

import { deleteObject, s3, STAGING_PREFIX } from "./storage";

/** Only prefixes whose objects are always disposable belong here. Accepted files live elsewhere. */
const temporaryPrefixes = [STAGING_PREFIX, "sales-proofs/uploads/"];
const uploadLifetimeMs = 24 * 60 * 60 * 1000;
const maxDeletionsPerPrefix = 500;

/** Deletes uploads that were never accepted. */
export async function deleteAbandonedUploads(now = Date.now()) {
	let deleted = 0;
	for (const prefix of temporaryPrefixes) {
		const expired: string[] = [];
		let continuationToken: string | undefined;
		do {
			const page = await s3.send(new ListObjectsV2Command({
				Bucket: env.R2_BUCKET, Prefix: prefix, ContinuationToken: continuationToken,
			}));
			for (const object of page.Contents ?? []) {
				// Check the prefix again, so an unexpected listing can never remove an accepted file.
				if (object.Key?.startsWith(prefix) && object.LastModified && now - object.LastModified.getTime() > uploadLifetimeMs) {
					expired.push(object.Key);
				}
			}
			continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
		} while (continuationToken && expired.length < maxDeletionsPerPrefix);
		const batch = expired.slice(0, maxDeletionsPerPrefix);
		for (let index = 0; index < batch.length; index += 10) await Promise.all(batch.slice(index, index + 10).map(deleteObject));
		deleted += batch.length;
	}
	return deleted;
}

/** Deletes sign-in and rate-limit rows that no longer have any effect. */
export async function deleteExpiredRows() {
	const [sessions, verifications, rateLimits] = await Promise.all([
		db.delete(session).where(lt(session.expiresAt, sql`now() - interval '1 day'`)).returning({ id: session.id }),
		db.delete(verification).where(lt(verification.expiresAt, sql`now() - interval '1 day'`)).returning({ id: verification.id }),
		db.delete(ticketRateLimits).where(lt(ticketRateLimits.windowStart, sql`now() - interval '1 day'`)).returning({ key: ticketRateLimits.key }),
	]);
	return sessions.length + verifications.length + rateLimits.length;
}
