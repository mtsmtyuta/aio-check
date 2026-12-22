import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { analyze, CHECK_IDS, describe, formatReport, messages, VERSION } from "../dist/index.js"

test("VERSION matches package.json", () => {
	const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
	assert.equal(VERSION, pkg.version)
})

test("both languages have wording for every check and no placeholder is left unfilled", () => {
	const results = analyze({
		html: "<html></html>",
		robots: "User-agent: ChatGPT-User\nUser-agent: GPTBot\nDisallow: /",
		hasLlmsTxt: false,
	})
	const passing = analyze({
		html: `<html><head><meta name="description" content="x"><meta property="og:image" content="/a.png">
			<script type="application/ld+json">{"@type":"Organization"}</script></head><body>${"text ".repeat(100)}</body></html>`,
		robots: "Sitemap: https://example.com/sitemap.xml",
		hasLlmsTxt: true,
	})
	for (const lang of ["ja", "en"]) {
		assert.deepEqual(Object.keys(messages[lang].checks), [...CHECK_IDS])
		for (const result of [...results, ...passing]) {
			const d = describe(result, lang)
			assert.ok(d.label && d.title, `${lang} ${result.id}`)
			assert.doesNotMatch(d.title + d.body, /\{\w+\}/, `${lang} ${result.id}`)
		}
		const report = formatReport("example.com", results, { lang })
		assert.doesNotMatch(report, /\{\w+\}|\u001b/)
		assert.match(report, /ChatGPT-User/)
	}
})

test("CLI: wrong arguments exit with 2, --version prints the version", async () => {
	const cli = new URL("../dist/cli.js", import.meta.url).pathname
	const run = (args) =>
		new Promise((resolve) => {
			execFile(process.execPath, [cli, ...args], (error, stdout, stderr) =>
				resolve({ code: error ? error.code : 0, stdout, stderr }),
			)
		})
	assert.equal((await run(["--version"])).stdout.trim(), VERSION)
	assert.equal((await run([])).code, 2)
	assert.equal((await run(["localhost"])).code, 2)
	assert.equal((await run(["example.com", "--lang", "fr"])).code, 2)
	assert.equal((await run(["--nope"])).code, 2)
})
