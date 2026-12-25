import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createTestDatabase } from "@masc-landing/db/test-database";

// Runs the real Better Auth configuration against the migrated schema, so an upgrade that needs a
// schema change fails here instead of breaking sign-in.
const { client, database } = await createTestDatabase();
const origin = "http://localhost:3000";
Object.assign(process.env, { GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret" });
mock.module("@masc-landing/db", { namedExports: { createDb: () => database } });
mock.module("@masc-landing/env/server", {
	namedExports: { env: { CORS_ORIGIN: origin, BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-0123" } },
});
// The session cookie is set on the response; Next.js request storage does not exist here.
mock.module("better-auth/next-js", { namedExports: { nextCookies: () => ({ id: "next-cookies" }) } });

const { auth, getFreshSession, getSession } = await import("./index");

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
function googleIdToken() {
	const now = Math.floor(Date.now() / 1000);
	return `${encode({ alg: "RS256", kid: "test" })}.${encode({
		iss: "https://accounts.google.com", aud: "client", sub: "google-1", email: "member@example.com",
		email_verified: true, name: "Member", iat: now, exp: now + 3600,
	})}.signature`;
}

const cookiesFrom = (response: Response) =>
	response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

test("a visitor signs in with Google, stays signed in and signs out", async () => {
	mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
		const url = String(input instanceof Request ? input.url : input);
		assert.ok(url.startsWith("https://oauth2.googleapis.com/token"), `Unexpected request to ${url}`);
		return Response.json({ access_token: "access", id_token: googleIdToken(), expires_in: 3600, token_type: "Bearer", scope: "openid email" });
	});

	assert.equal(await getSession(new Headers()), null);

	const start = await auth.handler(new Request(`${origin}/api/auth/sign-in/social`, {
		method: "POST",
		headers: { "content-type": "application/json", origin },
		body: JSON.stringify({ provider: "google", callbackURL: "/dashboard" }),
	}));
	assert.equal(start.status, 200);
	const { url } = await start.json() as { url: string };
	const state = new URL(url).searchParams.get("state");

	const callback = await auth.handler(new Request(`${origin}/api/auth/callback/google?code=code&state=${state}`, {
		headers: { cookie: cookiesFrom(start) },
	}));
	assert.equal(callback.status, 302);
	assert.equal(new URL(callback.headers.get("location")!, origin).pathname, "/dashboard");

	const headers = new Headers({ cookie: cookiesFrom(callback), origin });
	assert.equal((await getSession(headers))?.user.email, "member@example.com");
	assert.equal((await getFreshSession(headers))?.user.email, "member@example.com");
	const accounts = await client.query("SELECT provider_id, password FROM account");
	assert.deepEqual(accounts.rows, [{ provider_id: "google", password: null }]);

	assert.equal((await auth.handler(new Request(`${origin}/api/auth/sign-out`, { method: "POST", headers }))).status, 200);
	assert.equal(await getFreshSession(headers), null);
});
