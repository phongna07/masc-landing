import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { TRPCError } from "@trpc/server";
import { describeError, logError, withSafeErrors } from "./log";

const databaseError = Object.assign(new Error("Key (code)=(SECRET-ADMISSION-CODE) already exists for buyer@example.com"), { code: "23505" });
const wrapped = new Error("Failed query: insert ... params: SECRET-ADMISSION-CODE", { cause: databaseError });

test("error descriptions keep the cause, code and location but never a message", () => {
	const description = describeError(wrapped);
	assert.equal(description.error, "Error < Error");
	assert.equal(description.code, "23505");
	assert.match(description.location ?? "", /log\.test\.ts/);
	assert.doesNotMatch(JSON.stringify(description), /SECRET|buyer@example/);
	assert.equal(describeError("SECRET string").error, "string");
	assert.deepEqual([describeError(new Event("SECRET")).error, describeError(null).error], ["Event", "object"]);
});

test("failures are written as one searchable JSON line", () => {
	const write = mock.method(console, "error", () => {});
	try {
		logError("payment_failed", wrapped, { orderId: "order" });
		const line = String(write.mock.calls[0]?.arguments[0]);
		assert.equal(line.includes("\n"), false);
		assert.deepEqual({ event: JSON.parse(line).event, orderId: JSON.parse(line).orderId }, { event: "payment_failed", orderId: "order" });
		assert.doesNotMatch(line, /SECRET/);
	} finally { write.mock.restore(); }
});

test("expected errors pass through silently, unexpected ones are logged and hidden", async () => {
	const write = mock.method(console, "error", () => {});
	try {
		await assert.rejects(withSafeErrors("request", async () => { throw new TRPCError({ code: "CONFLICT", message: "soldOut" }); }), { message: "soldOut" });
		assert.equal(write.mock.callCount(), 0);
		await assert.rejects(withSafeErrors("request", async () => { throw wrapped; }), { code: "INTERNAL_SERVER_ERROR", message: "operationFailed" });
		assert.equal(write.mock.callCount(), 1);
	} finally { write.mock.restore(); }
});
