# aio-check

[日本語](./README.ja.md)

A command that checks whether AI search (ChatGPT, Claude, Perplexity) and search engines can read your site.
It reads three public files, the top page, `robots.txt` and `llms.txt`, once each, and applies ten fixed rules.

- No generative AI and no API key. The same page always gets the same result.
- No dependencies. Node.js 20 or later.
- Works as a CLI, in CI, and as a library.

```sh
npx aio-check example.com
```

```
example.com
5 need attention, 1 for reference, 4 OK

✗ The initial HTML has almost no text
  Only about 145 characters are readable without running JavaScript. Most AI search
  crawlers don't run JavaScript, so they may not see what the page says.

✗ The top page has no structured data
  No JSON-LD (schema.org) was found. ...

! There is no llms.txt
  This file is meant to guide AI systems around a site. It isn't an established
  standard and its effect hasn't been confirmed, so it is a low priority.

✓ noindex on the top page: Not set.
✓ Site-wide block in robots.txt: No rule blocks every crawler.
...
```

## What it checks

In order of importance. `✗` means worth fixing, `!` means it depends on your policy or is a low priority.

| id | What is read | Reported as |
| --- | --- | --- |
| `noindex` | `meta robots` / `X-Robots-Tag` on the top page | ✗ |
| `robotsAll` | `Disallow: /` under `User-agent: *` in robots.txt | ✗ |
| `aiBots` | AI search crawlers blocked from the whole site: OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot, Perplexity-User | ✗ |
| `text` | Fewer than 200 characters of text in the HTML before JavaScript runs | ✗ |
| `structuredData` | No JSON-LD on the top page | ✗ |
| `description` | No meta description | ✗ |
| `sitemap` | No `Sitemap:` line in robots.txt (or no robots.txt) | ✗ |
| `ogImage` | No `og:image` | ✗ |
| `trainingBots` | Training crawlers blocked: GPTBot, ClaudeBot, Google-Extended, CCBot, Bytespider | ! |
| `llmsTxt` | No llms.txt | ! |

Blocking training crawlers is a policy choice and is separate from being cited in AI search, so it is never counted as a problem.
For robots.txt, only a block on the whole site (`Disallow: /`) counts. Path-level rules are not evaluated.

### What it does not check

Product and article pages, the contents of the sitemap, whether the JSON-LD is correct, and whether AI search actually cites the site.
Passing all ten checks means nothing is in the way on the top page. It does not mean AI search will recommend the site.

## Options

```
aio-check <domain or URL> [more sites...] [options]

--json            Print JSON instead of text
--lang <ja|en>    Language of the report (default: from LANG, else en)
--allow-private   Allow localhost, private addresses and custom ports
--no-fail         Exit with 0 even when something needs attention
--timeout <ms>    Time limit per file (default: 8000)
```

Exit code: `0` nothing needs attention, `1` at least one `✗`, `2` the site could not be checked or the arguments were wrong.

### Check a local build before you deploy

```sh
npx aio-check http://localhost:3000 --allow-private
```

### In CI (GitHub Actions)

```yaml
- run: npx aio-check https://example.com
```

The step fails when a check needs attention, for example when a `noindex` from staging reaches production.

## As a library

```sh
npm install aio-check
```

```ts
import { check, describe } from "aio-check"

const outcome = await check("example.com")
if (outcome.ok) {
  for (const result of outcome.results) {
    const { status, title, body } = describe(result, "en")
    console.log(status, title, body)
  }
}
```

The rules are also exported as pure functions, for when you already have the files:

```ts
import { analyze, readRobots } from "aio-check"

analyze({ html, robots: robotsTxt, hasLlmsTxt: false })
readRobots(robotsTxt) // { blocksAll, searchBotsBlocked, trainingBotsBlocked, hasSitemap }
```

### Running it on a server

By default `check()` only connects to public addresses, so it can take URLs typed by strangers:
it refuses IP literals, internal host names, custom ports and names that resolve to private addresses, and checks every redirect again.
One file is limited to 8 seconds and 1.5 MB, with at most 4 redirects.
Rate limiting is up to you. Leave `allowPrivate` off for input you do not control.

## Requests it makes

Three GET requests per site (`/`, `/robots.txt`, `/llms.txt`) with this User-Agent:

```
Mozilla/5.0 (compatible; aio-check/<version>; +https://github.com/mtsmtyuta/aio-check)
```

Nothing is sent anywhere else. There is no telemetry.

## Who made this

[gKnowsis](https://gknowsis.co/en) wrote these rules for its own site check and published them here.
For a page-by-page review with the fixes in priority order, see [AIO Audit](https://gknowsis.co/en/services/aio-audit?utm_source=aio-check&utm_medium=readme).

Crawler names change. If the list is out of date, please open an issue or a pull request against `src/analyze.ts`.

## Development

```sh
npm install
npm test
```

## GitHub Action

Run the same check in a workflow, for example after each deploy:

```yaml
- uses: mtsmtyuta/aio-check@main
  with:
    url: example.com
```

| Input | Default | Meaning |
| --- | --- | --- |
| `url` | (required) | Domain or URL. Separate several with spaces |
| `lang` | `en` | `ja` or `en` |
| `fail` | `true` | `false` passes the step even when something needs attention |
| `allow-private` | `false` | `true` allows localhost and custom ports, for a preview server in the same job |
| `version` | `0.1.0` | Version of the npm package to run |

The report is printed in the log and added to the job summary.

## License

MIT
