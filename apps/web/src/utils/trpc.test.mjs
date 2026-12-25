import assert from "node:assert/strict";
import { test } from "node:test";

import { getQueryClient } from "./trpc.ts";

test("the server never shares one user's cached data with another request", () => {
	const first = getQueryClient();
	first.setQueryData(["memberships"], ["Team A"]);
	assert.equal(getQueryClient().getQueryData(["memberships"]), undefined);
});

test("the browser keeps one cache", () => {
	globalThis.window = {};
	try { assert.equal(getQueryClient(), getQueryClient()); } finally { delete globalThis.window; }
});
