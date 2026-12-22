// Fetching. By default the destination is limited to public addresses, so the library can be
// used on a server with URLs typed by strangers (SSRF protection):
// - only public domain names, http(s) and the default port are accepted
// - resolved addresses are checked right before connecting, and the checked address is the one
//   that gets connected to (no second lookup to swap in another address)
// - redirects are not followed automatically; every hop is checked again
// - time, size and redirect count are capped
// `allowPrivate` turns the address checks off for local and staging builds.

import { type LookupAddress, lookup } from "node:dns"
import http from "node:http"
import https from "node:https"
import type { LookupFunction } from "node:net"
import zlib from "node:zlib"
import { isPublicAddress, isPublicHostname } from "./analyze.js"
import { VERSION } from "./version.js"

export const USER_AGENT = `Mozilla/5.0 (compatible; aio-check/${VERSION}; +https://github.com/mtsmtyuta/aio-check)`

const MAX_REDIRECTS = 4
const DEFAULT_TIMEOUT_MS = 8_000
const DEFAULT_MAX_BYTES = 1_500_000

export interface FetchOptions {
	/** Total time for one file, redirects included. Default 8000. */
	timeoutMs?: number
	/** Reading stops after this many bytes. Default 1,500,000. */
	maxBytes?: number
	/** Allow localhost, private addresses and custom ports. Default false. */
	allowPrivate?: boolean
	/** User-Agent header to send. */
	userAgent?: string
}

/** DNS lookup that refuses to connect if any resolved address is not public. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
	lookup(hostname, { ...options, all: true }, (err, result) => {
		if (err) return callback(err, "", 0)
		const addresses = result as LookupAddress[]
		if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
			return callback(new Error("blocked_address"), "", 0)
		}
		if (options.all) return callback(null, addresses)
		callback(null, addresses[0].address, addresses[0].family)
	})
}

export interface FetchedText {
	status: number
	body: string
	finalUrl: string
	headers: http.IncomingHttpHeaders
}

function isAllowedUrl(url: URL, allowPrivate: boolean): boolean {
	if (url.protocol !== "https:" && url.protocol !== "http:") return false
	if (url.username || url.password) return false
	if (allowPrivate) return true
	if (url.port) return false
	return isPublicHostname(url.hostname.toLowerCase().replace(/\.$/, ""))
}

function decodeBody(buffer: Buffer, contentType: string | undefined): string {
	const fromHeader = contentType?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]
	const fromMeta = buffer
		.subarray(0, 2048)
		.toString("latin1")
		.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1]
	for (const charset of [fromHeader, fromMeta, "utf-8"]) {
		if (!charset) continue
		try {
			return new TextDecoder(charset).decode(buffer)
		} catch {
			// Unknown charset name: try the next candidate.
		}
	}
	return buffer.toString("utf8")
}

function requestOnce(
	url: URL,
	timeoutMs: number,
	maxBytes: number,
	allowPrivate: boolean,
	userAgent: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; buffer: Buffer }> {
	return new Promise((resolve, reject) => {
		const client = url.protocol === "https:" ? https : http
		const req = client.request(
			url,
			{
				method: "GET",
				...(allowPrivate ? {} : { lookup: publicLookup }),
				// No connection reuse: only a connection to an address checked just now is used.
				agent: false,
				headers: {
					"User-Agent": userAgent,
					Accept: "text/html,text/plain;q=0.9,*/*;q=0.5",
					"Accept-Encoding": "gzip, deflate, br",
					"Accept-Language": "ja,en;q=0.8",
				},
			},
			(res) => {
				const status = res.statusCode ?? 0
				// The body of a redirect is not read.
				if (status >= 300 && status < 400) {
					res.resume()
					resolve({ status, headers: res.headers, buffer: Buffer.alloc(0) })
					return
				}
				const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase()
				const stream =
					encoding === "gzip" || encoding === "x-gzip"
						? res.pipe(zlib.createGunzip())
						: encoding === "deflate"
							? res.pipe(zlib.createInflate())
							: encoding === "br"
								? res.pipe(zlib.createBrotliDecompress())
								: res
				const chunks: Buffer[] = []
				let size = 0
				let done = false
				const finish = () => {
					if (done) return
					done = true
					resolve({ status, headers: res.headers, buffer: Buffer.concat(chunks) })
				}
				stream.on("data", (chunk: Buffer) => {
					if (done) return
					const room = maxBytes - size
					if (chunk.length >= room) {
						// Stop at the cap: the head and the start of the body are enough for the checks.
						chunks.push(chunk.subarray(0, room))
						size = maxBytes
						finish()
						req.destroy()
						return
					}
					chunks.push(chunk)
					size += chunk.length
				})
				stream.on("end", finish)
				stream.on("error", (error) => {
					// Truncated compressed data and the like: use what was read, if anything.
					if (size > 0) finish()
					else if (!done) reject(error)
				})
			},
		)
		// One cap for connecting, waiting and reading together.
		const timer = setTimeout(() => req.destroy(new Error("timeout")), timeoutMs)
		req.on("error", reject)
		req.on("close", () => clearTimeout(timer))
		req.end()
	})
}

/**
 * Gets text from a URL. Throws when the destination is not allowed (`blocked_url`,
 * `blocked_address`), on `timeout`, and on `too_many_redirects`.
 */
export async function fetchPublicText(
	startUrl: string,
	options: FetchOptions = {},
): Promise<FetchedText> {
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
	const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
	const allowPrivate = options.allowPrivate ?? false
	const userAgent = options.userAgent ?? USER_AGENT
	const deadline = Date.now() + timeoutMs
	let url = new URL(startUrl)
	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		if (!isAllowedUrl(url, allowPrivate)) throw new Error("blocked_url")
		const remaining = deadline - Date.now()
		if (remaining <= 0) throw new Error("timeout")
		const res = await requestOnce(url, remaining, maxBytes, allowPrivate, userAgent)
		const location = res.headers.location
		if (res.status >= 300 && res.status < 400 && location) {
			url = new URL(location, url)
			continue
		}
		return {
			status: res.status,
			body: decodeBody(res.buffer, res.headers["content-type"]),
			finalUrl: url.toString(),
			headers: res.headers,
		}
	}
	throw new Error("too_many_redirects")
}
