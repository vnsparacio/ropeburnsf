const pacificTime = new Intl.DateTimeFormat("en-US", {
	timeZone: "America/Los_Angeles",
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "numeric",
	minute: "numeric",
	hourCycle: "h23",
})

function pacificParts(time) {
	const fields = Object.fromEntries(pacificTime.formatToParts(time).map(({ type, value }) => [type, Number(value)]))
	return { year: fields.year, month: fields.month, day: fields.day, hour: fields.hour, minute: fields.minute }
}

export function publishingTime(submittedAt) {
	const submission = new Date(submittedAt)
	if (!Number.isFinite(submission.getTime())) throw new Error("Submitted at must be a valid timestamp.")

	const local = pacificParts(submission)
	if (local.hour < 13) return { mode: "shareNow", publishAt: submission.toISOString(), dueAt: null }

	// 17:30 UTC is either 09:30 or 10:30 Pacific on the destination day.
	const candidate = new Date(Date.UTC(local.year, local.month - 1, local.day + 1, 17, 30))
	const target = pacificParts(candidate)
	const offsetMinutes = target.hour * 60 + target.minute - (9 * 60 + 30)
	const dueAt = new Date(candidate.getTime() - offsetMinutes * 60_000).toISOString()
	return { mode: "customScheduled", publishAt: dueAt, dueAt }
}

