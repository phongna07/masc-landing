import assert from "node:assert/strict";
import { test } from "node:test";

import { formatFileSize } from "./format-file-size.ts";

test("file sizes use the nearest unit and the reader's number format", () => {
	assert.equal(formatFileSize(0, "en"), "0 B");
	assert.equal(formatFileSize(1023, "en"), "1023 B");
	assert.equal(formatFileSize(1024, "en"), "1 KB");
	assert.equal(formatFileSize(10 * 1024 * 1024, "vi"), "10 MB");
	assert.equal(formatFileSize(12.44 * 1024 * 1024, "en"), "12.4 MB");
	assert.equal(formatFileSize(12.44 * 1024 * 1024, "vi"), "12,4 MB");
	assert.equal(formatFileSize(3 * 1024 ** 4, "en"), "3,072 GB");
});
