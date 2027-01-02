import { Worker } from "@notionhq/workers"
import { j } from "@notionhq/workers/schema-builder"
import { publishingTime } from "./timing.js"

const socialPostsDataSource = "448f0934-5b6f-811a-babe-000bd679e3e9"
const draftTestPage = "448f0934-5b6f-8179-8824-f8eb3e8ac45e"

const worker = new Worker()
export default worker

worker.tool("readSocialSubmission", {
	title: "Read Social Submission",
	description: "Returns the publishing time and a fresh original image URL for one Rope Burn Social Posts row. Inspect mode and test rows verify media accessibility without returning the URL.",
	schema: j.object({
		pageId: j.string().describe("The UUID of a single Rope Burn Social Posts record."),
		inspectOnly: j.boolean().describe("Set true to test media access without returning the download URL."),
	}),
	execute: async ({ pageId, inspectOnly }, { notion }) => {
		const page = await notion.pages.retrieve({ page_id: pageId })
		if (!("properties" in page) || page.parent.type !== "data_source_id" || page.parent.data_source_id !== socialPostsDataSource) {
			throw new Error("Select one record from Rope Burn Social Posts.")
		}

		const graphic = page.properties.Graphic
		const testFlag = page.properties["Test only"]
		const caption = page.properties.Caption
		if (testFlag?.type !== "checkbox" || caption?.type !== "rich_text") {
			throw new Error("Social Posts is missing the expected Test only or Caption property.")
		}
		const captionText = caption.rich_text.map(({ plain_text }) => plain_text).join("")
		const test = testFlag.checkbox || page.id === draftTestPage || captionText.startsWith("DRAFT TEST ONLY")
		const timing = publishingTime(page.created_time)
		if (graphic?.type !== "files" || graphic.files.length !== 1) {
			throw new Error("Graphic must have exactly one Notion-hosted PNG or JPEG.")
		}
		const file = graphic.files[0]
		if (file.type !== "file" || !/\.(png|jpe?g)$/i.test(file.name) || new URL(file.file.url).protocol !== "https:") {
			throw new Error("Upload the original PNG or JPEG as a Notion-hosted file.")
		}

		if (test || inspectOnly) {
			// Verify the signed URL works without Notion credentials or a browser session.
			const response = await fetch(file.file.url, { headers: { Range: "bytes=0-15" }, redirect: "error", signal: AbortSignal.timeout(10_000) }).catch(() => null)
			if (!response?.ok) throw new Error(`Notion's signed image download failed (${response?.status ?? "network error"}).`)
			const contentType = response.headers.get("content-type")
			await response.body?.cancel()
			return { ...timing, test, fileName: file.name, contentType, downloadable: true }
		}

		return { ...timing, test, fileName: file.name, downloadUrl: file.file.url }
	},
})
