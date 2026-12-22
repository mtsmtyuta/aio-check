import assert from "node:assert/strict"
import { describe, test } from "node:test"
import {
	analyze,
	isPublicAddress,
	looksLikeTextFile,
	parseTarget,
	readPage,
	readRobots,
	topIssues,
} from "../dist/index.js"

describe("parseTarget", () => {
	test("accepts a bare domain or a URL and reduces it to the origin", () => {
		assert.deepEqual(parseTarget("example.co.jp"), {
			ok: true,
			origin: "https://example.co.jp",
			host: "example.co.jp",
		})
		assert.deepEqual(parseTarget(" https://Example.com/shop?a=1#x "), {
			ok: true,
			origin: "https://example.com",
			host: "example.com",
		})
		assert.equal(parseTarget("http://example.com").origin, "http://example.com")
	})

	test("refuses anything that could reach an internal address", () => {
		for (const input of [
			"",
			"localhost",
			"http://localhost:3000",
			"http://127.0.0.1",
			"http://2130706433",
			"http://0x7f.0.0.1",
			"http://[::1]",
			"http://169.254.169.254/latest/meta-data",
			"https://example.com:8443",
			"https://user:pass@example.com",
			"ftp://example.com",
			"file:///etc/passwd",
			"http://intranet",
			"http://db.internal",
			"http://printer.local",
			"example.com evil.com",
			"javascript:alert(1)",
		]) {
			assert.deepEqual(parseTarget(input), { ok: false }, input)
		}
	})

	test("allowPrivate accepts local hosts and ports, but still no credentials or other schemes", () => {
		assert.deepEqual(parseTarget("http://localhost:3000/page", { allowPrivate: true }), {
			ok: true,
			origin: "http://localhost:3000",
			host: "localhost:3000",
		})
		assert.equal(parseTarget("http://127.0.0.1:8080", { allowPrivate: true }).ok, true)
		assert.equal(parseTarget("https://staging.internal", { allowPrivate: true }).ok, true)
		for (const input of ["https://user:pass@localhost", "file:///etc/passwd", "ftp://localhost"]) {
			assert.deepEqual(parseTarget(input, { allowPrivate: true }), { ok: false }, input)
		}
	})
})

describe("isPublicAddress", () => {
	test("true only for public addresses", () => {
		assert.equal(isPublicAddress("93.184.216.34"), true)
		assert.equal(isPublicAddress("2606:2800:220:1:248:1893:25c8:1946"), true)
		for (const address of [
			"127.0.0.1",
			"10.1.2.3",
			"172.16.0.1",
			"172.31.255.255",
			"192.168.1.1",
			"169.254.169.254",
			"100.64.0.1",
			"0.0.0.0",
			"224.0.0.1",
			"::1",
			"::",
			"fe80::1",
			"fd00::1",
			"::ffff:127.0.0.1",
			"::ffff:10.0.0.1",
			"2001:db8::1",
			"64:ff9b::7f00:1",
		]) {
			assert.equal(isPublicAddress(address), false, address)
		}
		assert.equal(isPublicAddress("::ffff:93.184.216.34"), true)
		assert.equal(isPublicAddress("172.32.0.1"), true)
	})
})

describe("readRobots", () => {
	test("counts AI search crawlers and training crawlers separately", () => {
		const robots = [
			"User-agent: GPTBot",
			"User-agent: OAI-SearchBot",
			"Disallow: /",
			"",
			"User-agent: perplexitybot # comment",
			"Disallow: /",
			"",
			"User-agent: *",
			"Disallow: /cart",
			"Sitemap: https://example.com/sitemap.xml",
		].join("\n")
		assert.deepEqual(readRobots(robots), {
			blocksAll: false,
			searchBotsBlocked: ["OAI-SearchBot", "PerplexityBot"],
			trainingBotsBlocked: ["GPTBot"],
			hasSitemap: true,
		})
	})

	test("a crawler allowed in its own group is not blocked by a * block", () => {
		const summary = readRobots("User-agent: *\nDisallow: /\n\nUser-agent: ClaudeBot\nAllow: /\n")
		assert.equal(summary.blocksAll, true)
		assert.equal(summary.trainingBotsBlocked.includes("ClaudeBot"), false)
		assert.equal(summary.searchBotsBlocked.includes("OAI-SearchBot"), true)
		assert.equal(summary.hasSitemap, false)
	})

	test("path-level rules and an empty Disallow do not count", () => {
		const summary = readRobots("User-agent: *\nDisallow:\n\nUser-agent: GPTBot\nDisallow: /admin/\n")
		assert.equal(summary.blocksAll, false)
		assert.deepEqual(summary.trainingBotsBlocked, [])
		assert.deepEqual(summary.searchBotsBlocked, [])
	})
})

describe("readPage", () => {
	const html = `<!doctype html><html><head>
		<meta charset="utf-8">
		<meta content="店の説明です" name="description">
		<meta property='og:image' content='https://example.com/og.png'>
		<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization"},{"@type":["WebSite","Thing"]}]}</script>
		<style>body{color:red}</style><script>var hidden = "見えない文字"</script>
		</head><body><h1>見出し</h1><p>本文 です。</p><!-- コメント --></body></html>`

	test("reads meta tags, JSON-LD types and the amount of text", () => {
		assert.deepEqual(readPage(html), {
			jsonLdTypes: ["Organization", "Thing", "WebSite"],
			textChars: "見出し本文です。".length,
			hasDescription: true,
			hasOgImage: true,
			noindex: false,
		})
	})

	test("noindex, and an empty description", () => {
		const page = readPage(
			'<meta name="robots" content="NOINDEX, nofollow"><meta name="description" content=" ">',
		)
		assert.equal(page.noindex, true)
		assert.equal(page.hasDescription, false)
	})
})

test("looksLikeTextFile: HTML means the file is not there", () => {
	assert.equal(looksLikeTextFile("User-agent: *\nDisallow:"), true)
	assert.equal(looksLikeTextFile("<!DOCTYPE html><html><body>404</body></html>"), false)
	assert.equal(looksLikeTextFile("  \n"), false)
})

describe("analyze", () => {
	const goodHtml = `<html><head><meta name="description" content="説明">
		<meta property="og:image" content="/og.png">
		<script type="application/ld+json">{"@type":"Organization"}</script></head>
		<body>${"本文".repeat(150)}</body></html>`

	test("a site with no problems has no issues", () => {
		const results = analyze({
			html: goodHtml,
			robots: "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml",
			hasLlmsTxt: true,
		})
		assert.equal(results.every((r) => r.status === "ok"), true)
		assert.deepEqual(topIssues(results), [])
	})

	test("picks up to three issues, most important first", () => {
		const results = analyze({
			html: "<html><body><div id='app'></div></body></html>",
			robotsHeader: "noindex",
			robots: "User-agent: ChatGPT-User\nDisallow: /\n\nUser-agent: CCBot\nDisallow: /\n",
			hasLlmsTxt: false,
		})
		assert.deepEqual(topIssues(results).map((r) => r.id), ["noindex", "aiBots", "text"])
		assert.equal(results.find((r) => r.id === "aiBots")?.detail, "ChatGPT-User")
		assert.deepEqual(results.find((r) => r.id === "trainingBots"), {
			id: "trainingBots",
			status: "note",
			detail: "CCBot",
		})
		assert.equal(results.find((r) => r.id === "llmsTxt")?.status, "note")
		assert.equal(results.length, 10)
	})

	test("a site-wide block is not reported again per crawler", () => {
		const results = analyze({ html: goodHtml, robots: "User-agent: *\nDisallow: /", hasLlmsTxt: true })
		assert.deepEqual(results.filter((r) => r.status !== "ok").map((r) => r.id), ["robotsAll", "sitemap"])
	})

	test("without robots.txt, only the sitemap location is reported", () => {
		const results = analyze({ html: goodHtml, robots: null, hasLlmsTxt: true })
		assert.deepEqual(results.filter((r) => r.status !== "ok").map((r) => r.id), ["sitemap"])
	})
})
