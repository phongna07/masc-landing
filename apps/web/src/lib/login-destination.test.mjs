import assert from "node:assert/strict";
import { test } from "node:test";

import { localPath, loginDestination } from "./login-destination.ts";

const offSite = ["/\\evil.example", "//evil.example", "/\t/evil.example", "/.//evil.example", "/x/..//evil.example", "https://evil.example", "evil.example", "", null];

test("return addresses never leave the site", () => {
	for (const value of offSite) {
		assert.equal(localPath(value), null, String(value));
		assert.equal(loginDestination(value), "/dashboard", String(value));
	}
	assert.equal(loginDestination("/%2e%2f%2fevil.example"), "/dashboard");
});

test("ordinary return addresses are kept", () => {
	assert.equal(localPath("/login?next=%2Ftickets%3Fcode%3DABC"), "/login?next=%2Ftickets%3Fcode%3DABC");
	assert.equal(localPath("/admin/submissions/final?deliverable=a#top"), "/admin/submissions/final?deliverable=a#top");
	assert.equal(loginDestination("/tickets?code=ABC"), "/tickets?code=ABC");
	assert.equal(loginDestination("/login?next=/x"), "/dashboard");
	assert.equal(loginDestination("/api/auth"), "/dashboard");
});
