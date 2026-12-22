import assert from "node:assert/strict"
import http from "node:http"
import { after, before, describe, test } from "node:test"
import { check, fetchPublicText } from "../dist/index.js"
import { publicLookup } from "../dist/net.js"

test("does not connect to a name that resolves to a non-public address", async () => {
	const error = await new Promise((resolve) => {
		publicLookup("localhost", {}, (err) => resolve(err))
	})
	assert.equal(error?.message, "blocked_address")
})

test("does not fetch URLs whose host is not a public domain name", async () => {
	for (const url of ["http://127.0.0.1/", "http://localhost/", "https://example.com:8080/"]) {
		await assert.rejects(fetchPublicText(url), /blocked_url/, url)
	}
})

describe("check against a local server (allowPrivate)", () => {
	let server
	let origin
	before(async () => {
		server = http.createServer((req, res) => {
			if (req.url === "/") {
				res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" })
				res.end(`<html><head><meta name="description" content="A shop"></head><body>${"word ".repeat(100)}</body></html>`)
			} else if (req.url === "/robots.txt") {
				res.writeHead(302, { Location: "/robots-real.txt" })
				res.end()
			} else if (req.url === "/robots-real.txt") {
				res.writeHead(200, { "Content-Type": "text/plain" })
				res.end("User-agent: PerplexityBot\nDisallow: /\n")
			} else {
				// Missing paths answer with an HTML page and status 200, as some sites do.
				res.writeHead(200, { "Content-Type": "text/html" })
				res.end("<!doctype html><html><body>Not found</body></html>")
			}
		})
		await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
		origin = `http://127.0.0.1:${server.address().port}`
	})
	after(() => server.close())

	test("refused without allowPrivate", async () => {
		assert.deepEqual(await check(origin), { ok: false, reason: "invalid_target" })
	})

	test("reads the three files, follows the redirect and applies the rules", async () => {
		const outcome = await check(origin, { allowPrivate: true })
		assert.equal(outcome.ok, true)
		const status = Object.fromEntries(outcome.results.map((r) => [r.id, r.status]))
		assert.deepEqual(status, {
			noindex: "issue",
			robotsAll: "ok",
			aiBots: "issue",
			text: "ok",
			structuredData: "issue",
			description: "ok",
			sitemap: "issue",
			ogImage: "issue",
			trainingBots: "ok",
			llmsTxt: "note",
		})
		assert.equal(outcome.results.find((r) => r.id === "aiBots").detail, "PerplexityBot")
	})

	test("unreachable when nothing answers", async () => {
		const closed = http.createServer()
		await new Promise((resolve) => closed.listen(0, "127.0.0.1", resolve))
		const port = closed.address().port
		await new Promise((resolve) => closed.close(resolve))
		assert.deepEqual(await check(`http://127.0.0.1:${port}`, { allowPrivate: true }), {
			ok: false,
			reason: "unreachable",
		})
	})
})
