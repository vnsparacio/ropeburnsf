import { deepStrictEqual } from "node:assert/strict"
import { test } from "node:test"
import { publishingTime } from "./src/timing.js"

test("submissions immediately before 1 p.m. Pacific use share now", () => {
	deepStrictEqual(publishingTime("2027-03-13T20:59:59.999Z"), {
		mode: "shareNow",
		publishAt: "2027-03-13T20:59:59.999Z",
		dueAt: null,
	})
})

test("a submission at exactly 1 p.m. defers across the spring time change", () => {
	deepStrictEqual(publishingTime("2027-03-13T21:00:00Z"), {
		mode: "customScheduled",
		publishAt: "2027-03-14T16:30:00.000Z",
		dueAt: "2027-03-14T16:30:00.000Z",
	})
})

test("a submission after 1 p.m. defers across the fall time change", () => {
	deepStrictEqual(publishingTime("2027-11-06T20:01:00Z"), {
		mode: "customScheduled",
		publishAt: "2027-11-07T17:30:00.000Z",
		dueAt: "2027-11-07T17:30:00.000Z",
	})
})

test("the next calendar day may be in a new year", () => {
	deepStrictEqual(publishingTime("2027-12-31T23:00:00Z"), {
		mode: "customScheduled",
		publishAt: "2028-01-01T17:30:00.000Z",
		dueAt: "2028-01-01T17:30:00.000Z",
	})
})
