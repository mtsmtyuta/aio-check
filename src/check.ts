// Runs the check against a live site: three requests, then the rules in analyze.ts.

import {
	analyze,
	type CheckResult,
	looksLikeTextFile,
	parseTarget,
	type TargetOptions,
} from "./analyze.js"
import { type FetchOptions, fetchPublicText } from "./net.js"

export type CheckOptions = TargetOptions & Pick<FetchOptions, "timeoutMs" | "userAgent">

export type CheckOutcome =
	| { ok: true; host: string; origin: string; results: CheckResult[] }
	/** invalid_target = not a URL this tool accepts / unreachable = the top page did not answer with 2xx */
	| { ok: false; reason: "invalid_target" | "unreachable" }

/**
 * Checks one site. `target` is a URL or a bare domain; only its origin is used.
 * Reads the top page, /robots.txt and /llms.txt once each.
 */
export async function check(target: string, options: CheckOptions = {}): Promise<CheckOutcome> {
	const parsed = parseTarget(target, options)
	if (!parsed.ok) return { ok: false, reason: "invalid_target" }
	const { origin, host } = parsed
	const fetchOptions = {
		timeoutMs: options.timeoutMs,
		userAgent: options.userAgent,
		allowPrivate: options.allowPrivate,
	}
	const [top, robots, llms] = await Promise.allSettled([
		fetchPublicText(`${origin}/`, fetchOptions),
		fetchPublicText(`${origin}/robots.txt`, { ...fetchOptions, maxBytes: 300_000 }),
		fetchPublicText(`${origin}/llms.txt`, { ...fetchOptions, maxBytes: 50_000 }),
	])
	if (top.status !== "fulfilled" || top.value.status < 200 || top.value.status >= 300) {
		return { ok: false, reason: "unreachable" }
	}
	const robotsBody =
		robots.status === "fulfilled" &&
		robots.value.status === 200 &&
		looksLikeTextFile(robots.value.body)
			? robots.value.body
			: null
	const hasLlmsTxt =
		llms.status === "fulfilled" && llms.value.status === 200 && looksLikeTextFile(llms.value.body)
	const robotsHeader = top.value.headers["x-robots-tag"]
	return {
		ok: true,
		host,
		origin,
		results: analyze({
			html: top.value.body,
			robotsHeader: Array.isArray(robotsHeader) ? robotsHeader.join(", ") : robotsHeader,
			robots: robotsBody,
			hasLlmsTxt,
		}),
	}
}
