// Turns results into text for a terminal, or into plain sentences for your own UI.

import type { CheckResult, CheckStatus } from "./analyze.js"
import { fill, type Lang, messages } from "./messages.js"

export interface DescribedResult extends CheckResult {
	/** Name of the check */
	label: string
	/** One line saying what was found */
	title: string
	/** Why it matters and what to do. Empty when the status is ok. */
	body: string
}

/** Adds the wording for one result in the given language. */
export function describe(result: CheckResult, lang: Lang = "en"): DescribedResult {
	const copy = messages[lang].checks[result.id]
	const detail = result.detail ?? ""
	const values = { bots: detail, chars: detail, types: detail }
	return result.status === "ok"
		? { ...result, label: copy.label, title: fill(copy.ok, values), body: "" }
		: { ...result, label: copy.label, title: copy.title, body: fill(copy.body, values) }
}

const MARK: Record<CheckStatus, string> = { issue: "✗", note: "!", ok: "✓" }
const COLOR: Record<CheckStatus, string> = { issue: "31", note: "33", ok: "32" }

export interface FormatOptions {
	lang?: Lang
	/** ANSI colors. Default false. */
	color?: boolean
}

/** The report the CLI prints: a summary line, then issues, notes and passed checks. */
export function formatReport(
	host: string,
	results: CheckResult[],
	options: FormatOptions = {},
): string {
	const lang = options.lang ?? "en"
	const t = messages[lang]
	const paint = (code: string, text: string) =>
		options.color ? `\u001b[${code}m${text}\u001b[0m` : text
	const count = (status: CheckStatus) => results.filter((r) => r.status === status).length

	const lines = [
		paint("1", host),
		fill(t.summary, {
			issues: String(count("issue")),
			notes: String(count("note")),
			oks: String(count("ok")),
		}),
		"",
	]
	for (const status of ["issue", "note", "ok"] as const) {
		for (const result of results.filter((r) => r.status === status)) {
			const d = describe(result, lang)
			const mark = paint(COLOR[status], MARK[status])
			if (status === "ok") {
				lines.push(`${mark} ${d.label}: ${d.title}`)
			} else {
				lines.push(`${mark} ${paint("1", d.title)}`, `  ${d.body}`, "")
			}
		}
	}
	lines.push("", paint("2", t.scope), paint("2", `${t.more} ${t.moreUrl}`))
	return lines.join("\n")
}
