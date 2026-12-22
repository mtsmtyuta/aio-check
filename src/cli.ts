#!/usr/bin/env node
import { parseArgs } from "node:util"
import type { CheckResult } from "./analyze.js"
import { check } from "./check.js"
import { describe, formatReport } from "./format.js"
import { type Lang, messages } from "./messages.js"
import { VERSION } from "./version.js"

const HELP = `aio-check ${VERSION}
Checks whether AI search (ChatGPT, Claude, Perplexity) and search engines can read a site.
Reads the top page, robots.txt and llms.txt once each. Fixed rules, no AI, no API key.

Usage
  aio-check <domain or URL> [more sites...] [options]

Options
  --json            Print JSON instead of text
  --lang <ja|en>    Language of the report (default: from LANG, else en)
  --allow-private   Allow localhost, private addresses and custom ports
                    (e.g. aio-check http://localhost:3000 --allow-private)
  --no-fail         Exit with 0 even when something needs attention
  --timeout <ms>    Time limit per file (default: 8000)
  -h, --help        Show this help
  -v, --version     Show the version

Exit code
  0  nothing needs attention
  1  at least one check needs attention
  2  a site could not be checked, or the arguments were wrong
`

function defaultLang(): Lang {
	const env = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || ""
	return env.toLowerCase().startsWith("ja") ? "ja" : "en"
}

async function main(): Promise<number> {
	let parsed: ReturnType<typeof parse>
	try {
		parsed = parse()
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error))
		console.error("Run aio-check --help for usage.")
		return 2
	}
	const { values, positionals } = parsed
	if (values.version) {
		console.log(VERSION)
		return 0
	}
	if (values.help || positionals.length === 0) {
		console.log(HELP)
		return values.help ? 0 : 2
	}
	if (values.lang !== undefined && values.lang !== "ja" && values.lang !== "en") {
		console.error("--lang must be ja or en.")
		return 2
	}
	const lang: Lang = values.lang ?? defaultLang()
	const timeoutMs = values.timeout === undefined ? undefined : Number(values.timeout)
	if (timeoutMs !== undefined && !(Number.isFinite(timeoutMs) && timeoutMs > 0)) {
		console.error("--timeout must be a positive number of milliseconds.")
		return 2
	}
	const color = !values.json && Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
	const t = messages[lang]

	let failed = false
	let hasIssue = false
	const json: unknown[] = []
	for (const [index, target] of positionals.entries()) {
		const outcome = await check(target, { allowPrivate: values["allow-private"], timeoutMs })
		if (!outcome.ok) {
			failed = true
			const message = outcome.reason === "invalid_target" ? t.invalidTarget : t.unreachable
			if (values.json) json.push({ target, ok: false, reason: outcome.reason, message })
			else console.error(`${target}: ${message}`)
			continue
		}
		if (outcome.results.some((r: CheckResult) => r.status === "issue")) hasIssue = true
		if (values.json) {
			json.push({
				target,
				ok: true,
				host: outcome.host,
				origin: outcome.origin,
				results: outcome.results.map((r) => describe(r, lang)),
			})
		} else {
			if (index > 0) console.log("\n")
			console.log(formatReport(outcome.host, outcome.results, { lang, color }))
		}
	}
	if (values.json) console.log(JSON.stringify(json.length === 1 ? json[0] : json, null, 2))
	if (failed) return 2
	return hasIssue && !values["no-fail"] ? 1 : 0
}

function parse() {
	return parseArgs({
		allowPositionals: true,
		options: {
			json: { type: "boolean" },
			lang: { type: "string" },
			"allow-private": { type: "boolean" },
			"no-fail": { type: "boolean" },
			timeout: { type: "string" },
			help: { type: "boolean", short: "h" },
			version: { type: "boolean", short: "v" },
		},
	})
}

main().then(
	(code) => {
		process.exitCode = code
	},
	(error) => {
		console.error(error)
		process.exitCode = 2
	},
)
