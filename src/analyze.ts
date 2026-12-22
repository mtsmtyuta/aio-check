// The checks themselves. Pure functions only: text in, results out (network code is in net.ts).
// Every check is a fixed rule. No generative AI is involved, so the same input always gives
// the same result. The scope is the top page HTML, robots.txt and llms.txt.

/* ───────────── Target URL ───────────── */

export type TargetResult = { ok: true; origin: string; host: string } | { ok: false }

export interface TargetOptions {
	/** Also accept localhost, IP addresses, internal host names and custom ports. */
	allowPrivate?: boolean
}

const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const BLOCKED_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home", ".corp", ".test"]

/**
 * Turns what the user typed (a URL or a bare domain) into the origin to check.
 * By default only public domain names over http(s) on the default port are accepted:
 * IP literals, credentials, ports and internal host names are refused, so the function is
 * safe to call with untrusted input on a server. `allowPrivate` lifts those limits for
 * checking a local or staging build.
 */
export function parseTarget(input: string, options: TargetOptions = {}): TargetResult {
	const raw = input.trim()
	if (!raw || raw.length > 300 || /\s/.test(raw)) return { ok: false }
	let url: URL
	try {
		url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
	} catch {
		return { ok: false }
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false }
	if (url.username || url.password) return { ok: false }
	if (options.allowPrivate) {
		if (!url.hostname) return { ok: false }
		return { ok: true, origin: url.origin, host: url.host }
	}
	if (url.port) return { ok: false }
	const host = url.hostname.toLowerCase().replace(/\.$/, "")
	if (!isPublicHostname(host)) return { ok: false }
	return { ok: true, origin: `${url.protocol}//${host}`, host }
}

/** Whether the host has the shape of a public domain name (no IP literals, no single-label names). */
export function isPublicHostname(host: string): boolean {
	if (host.length > 253 || !host.includes(".")) return false
	const labels = host.split(".")
	if (!labels.every((label) => HOST_LABEL.test(label))) return false
	// A numeric last label can be read as an IPv4 address (decimal, hex and short forms).
	const tld = labels[labels.length - 1]
	if (/^\d+$/.test(tld) || /^0x/i.test(tld)) return false
	if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return false
	return true
}

function isPublicIPv4(address: string): boolean {
	const parts = address.split(".").map((p) => Number(p))
	if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255))
		return false
	const [a, b, c] = parts
	if (a === 0 || a === 10 || a === 127) return false
	if (a === 100 && b >= 64 && b <= 127) return false // CGNAT
	if (a === 169 && b === 254) return false // link-local, including cloud metadata
	if (a === 172 && b >= 16 && b <= 31) return false
	if (a === 192 && b === 168) return false
	if (a === 192 && b === 0 && (c === 0 || c === 2)) return false
	if (a === 198 && (b === 18 || b === 19)) return false
	if (a === 198 && b === 51 && c === 100) return false
	if (a === 203 && b === 0 && c === 113) return false
	if (a >= 224) return false // multicast and reserved
	return true
}

/**
 * Whether a resolved address is a public internet address. Private, loopback and link-local
 * addresses return false, so a server running the check cannot be pointed at its own network.
 */
export function isPublicAddress(address: string): boolean {
	if (!address.includes(":")) return isPublicIPv4(address)
	const lower = address.toLowerCase().split("%")[0]
	const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
	if (mapped) return isPublicIPv4(mapped[1])
	// Only global unicast (2000::/3), minus documentation, 6to4 and NAT64 ranges.
	const first = Number.parseInt(lower.split(":")[0] || "0", 16)
	if (!(first >= 0x2000 && first <= 0x3fff)) return false
	if (lower.startsWith("2001:db8:") || lower.startsWith("2001:0db8:")) return false
	if (first === 0x2002) return false
	return true
}

/* ───────────── robots.txt ───────────── */

/** Crawlers that fetch pages to build AI search answers. Blocking them makes citations less likely. */
export const AI_SEARCH_BOTS = [
	"OAI-SearchBot",
	"ChatGPT-User",
	"Claude-SearchBot",
	"Claude-User",
	"PerplexityBot",
	"Perplexity-User",
] as const

/** Crawlers that collect model training data. Blocking them is a policy choice, so it is only a note. */
export const AI_TRAINING_BOTS = [
	"GPTBot",
	"ClaudeBot",
	"Google-Extended",
	"CCBot",
	"Bytespider",
] as const

export interface RobotsSummary {
	/** `User-agent: *` has `Disallow: /` */
	blocksAll: boolean
	/** AI search crawlers blocked from the whole site */
	searchBotsBlocked: string[]
	/** Training crawlers blocked from the whole site */
	trainingBotsBlocked: string[]
	hasSitemap: boolean
}

/**
 * Reads robots.txt. A crawler follows the group with its own name if there is one, and `*`
 * otherwise. Only `Disallow: /` (the whole site) counts as blocked; path-level rules do not.
 */
export function readRobots(robots: string): RobotsSummary {
	// Per group: is the whole site disallowed (an `Allow: /` in the same group cancels it)
	const groups = new Map<string, { disallowAll: boolean; allowAll: boolean }>()
	let agents: string[] = []
	let inRules = false
	for (const rawLine of robots.split(/\r?\n/)) {
		const line = rawLine.split("#")[0].trim()
		if (!line) continue
		const agent = line.match(/^user-agent\s*:\s*(.+)$/i)
		if (agent) {
			if (inRules) {
				agents = []
				inRules = false
			}
			const name = agent[1].trim().toLowerCase()
			agents.push(name)
			if (!groups.has(name)) groups.set(name, { disallowAll: false, allowAll: false })
			continue
		}
		const rule = line.match(/^(allow|disallow)\s*:\s*(.*)$/i)
		if (rule) {
			inRules = true
			const path = rule[2].trim()
			if (path === "/" || path === "/*") {
				for (const name of agents) {
					const group = groups.get(name)
					if (!group) continue
					if (rule[1].toLowerCase() === "disallow") group.disallowAll = true
					else group.allowAll = true
				}
			}
			continue
		}
		// Crawl-delay and other rules end the list of agents. Sitemap belongs to no group.
		if (!/^sitemap\s*:/i.test(line)) inRules = true
	}

	const blocked = (name: string): boolean => {
		const group = groups.get(name.toLowerCase()) ?? groups.get("*")
		return Boolean(group?.disallowAll && !group.allowAll)
	}
	const star = groups.get("*")
	return {
		blocksAll: Boolean(star?.disallowAll && !star.allowAll),
		searchBotsBlocked: AI_SEARCH_BOTS.filter(blocked),
		trainingBotsBlocked: AI_TRAINING_BOTS.filter(blocked),
		hasSitemap: /^\s*sitemap\s*:\s*\S+/im.test(robots),
	}
}

/** False when HTML came back (some sites answer missing paths with the top page). */
export function looksLikeTextFile(body: string): boolean {
	const head = body.slice(0, 500).toLowerCase()
	return body.trim().length > 0 && !head.includes("<html") && !head.includes("<!doctype")
}

/* ───────────── Top page HTML ───────────── */

export interface PageSummary {
	jsonLdTypes: string[]
	textChars: number
	hasDescription: boolean
	hasOgImage: boolean
	noindex: boolean
}

const metaTags = (html: string): string[] => html.match(/<meta\b[^>]*>/gi) ?? []
const attr = (tag: string, name: string): string | null => {
	const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))
	return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null
}

export function readPage(html: string): PageSummary {
	const types = new Set<string>()
	const scripts = html.matchAll(
		/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
	)
	for (const script of scripts) {
		for (const m of script[1].matchAll(/"@type"\s*:\s*(?:"([^"]+)"|\[([^\]]*)\])/g)) {
			if (m[1]) types.add(m[1])
			else for (const inner of m[2].matchAll(/"([^"]+)"/g)) types.add(inner[1])
		}
	}

	const text = html
		.replace(/<!--[\s\S]*?-->/g, " ")
		.replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&[a-z#0-9]+;/gi, " ")

	let hasDescription = false
	let hasOgImage = false
	let noindex = false
	for (const tag of metaTags(html)) {
		const name = attr(tag, "name")?.toLowerCase()
		const property = attr(tag, "property")?.toLowerCase()
		const content = attr(tag, "content")?.trim() ?? ""
		if (name === "description" && content) hasDescription = true
		if ((property === "og:image" || name === "og:image") && content) hasOgImage = true
		if ((name === "robots" || name === "googlebot") && /\bnoindex\b/i.test(content)) noindex = true
	}

	return {
		jsonLdTypes: [...types].sort(),
		textChars: text.replace(/\s+/g, "").length,
		hasDescription,
		hasOgImage,
		noindex,
	}
}

/* ───────────── Results ───────────── */

/** The checks, most important first. */
export const CHECK_IDS = [
	"noindex",
	"robotsAll",
	"aiBots",
	"text",
	"structuredData",
	"description",
	"sitemap",
	"ogImage",
	"trainingBots",
	"llmsTxt",
] as const
export type CheckId = (typeof CHECK_IDS)[number]

/** issue = worth fixing / note = depends on your policy, or low priority / ok = nothing to do */
export type CheckStatus = "issue" | "note" | "ok"

export interface CheckResult {
	id: CheckId
	status: CheckStatus
	/** The value the message refers to: crawler names, a character count, or JSON-LD types */
	detail?: string
}

export interface SiteInput {
	html: string
	/** X-Robots-Tag response header of the top page, if any */
	robotsHeader?: string
	/** robots.txt body, or null when it is missing or HTML came back */
	robots: string | null
	/** Whether llms.txt exists */
	hasLlmsTxt: boolean
}

/** Below this many characters of text in the initial HTML, the page may not be getting its content across. */
export const THIN_TEXT_CHARS = 200

export function analyze(input: SiteInput): CheckResult[] {
	const page = readPage(input.html)
	const robots = input.robots === null ? null : readRobots(input.robots)
	const noindex = page.noindex || /\bnoindex\b/i.test(input.robotsHeader ?? "")
	const searchBots = robots?.searchBotsBlocked ?? []
	const trainingBots = robots?.trainingBotsBlocked ?? []

	const results: Record<CheckId, CheckResult> = {
		noindex: { id: "noindex", status: noindex ? "issue" : "ok" },
		robotsAll: { id: "robotsAll", status: robots?.blocksAll ? "issue" : "ok" },
		// A site-wide block is reported by robotsAll, so it is not counted again per crawler.
		aiBots:
			searchBots.length > 0 && !robots?.blocksAll
				? { id: "aiBots", status: "issue", detail: searchBots.join(", ") }
				: { id: "aiBots", status: "ok" },
		text: {
			id: "text",
			status: page.textChars < THIN_TEXT_CHARS ? "issue" : "ok",
			detail: String(page.textChars),
		},
		structuredData:
			page.jsonLdTypes.length === 0
				? { id: "structuredData", status: "issue" }
				: { id: "structuredData", status: "ok", detail: page.jsonLdTypes.slice(0, 8).join(", ") },
		description: { id: "description", status: page.hasDescription ? "ok" : "issue" },
		sitemap: { id: "sitemap", status: robots?.hasSitemap ? "ok" : "issue" },
		ogImage: { id: "ogImage", status: page.hasOgImage ? "ok" : "issue" },
		trainingBots:
			trainingBots.length > 0 && !robots?.blocksAll
				? { id: "trainingBots", status: "note", detail: trainingBots.join(", ") }
				: { id: "trainingBots", status: "ok" },
		llmsTxt: { id: "llmsTxt", status: input.hasLlmsTxt ? "ok" : "note" },
	}
	return CHECK_IDS.map((id) => results[id])
}

/** The first things to fix: up to three issues, most important first. */
export const topIssues = (results: CheckResult[]): CheckResult[] =>
	results.filter((r) => r.status === "issue").slice(0, 3)
