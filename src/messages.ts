// Wording for each check, in Japanese and English.
// label = the name of the check, ok = shown when there is nothing to do,
// title / body = shown when the check is an issue or a note.
// {bots}, {chars} and {types} are replaced with the result's detail.

import type { CheckId } from "./analyze.js"

export type Lang = "ja" | "en"

export interface CheckCopy {
	label: string
	ok: string
	title: string
	body: string
}

export interface Messages {
	checks: Record<CheckId, CheckCopy>
	status: { issue: string; note: string; ok: string }
	/** {issues} {notes} {oks} */
	summary: string
	scope: string
	more: string
	moreUrl: string
	invalidTarget: string
	unreachable: string
}

const ja: Messages = {
	checks: {
		noindex: {
			label: "トップページの noindex",
			ok: "付いていません。",
			title: "トップページに noindex が付いています",
			body: "検索エンジンにもAI検索にも、トップページを載せないよう指示している状態です。公開前の設定が残っていないかを確認してください。",
		},
		robotsAll: {
			label: "robots.txt によるサイト全体の制限",
			ok: "すべてのクローラーを止める指定はありません。",
			title: "robots.txt がすべてのクローラーを止めています",
			body: "User-agent: * に Disallow: / が指定されています。検索エンジンもAI検索も、サイトを読みに来られません。",
		},
		aiBots: {
			label: "AI検索のクローラーへの制限",
			ok: "ChatGPT、Claude、Perplexity の検索用クローラーを止める指定はありません。",
			title: "robots.txt がAI検索のクローラーを止めています",
			body: "止めているクローラー：{bots}。該当するサービスの回答では、このサイトの内容が引用されにくくなります。意図した設定でなければ見直してください。",
		},
		text: {
			label: "最初に返るHTMLの本文",
			ok: "JavaScriptを実行しなくても読める本文が約{chars}字あります。",
			title: "最初に返るHTMLに本文がほとんどありません",
			body: "JavaScriptを実行しない状態で読める文字は約{chars}字でした。AI検索のクローラーの多くはJavaScriptを実行しないため、ページの内容が伝わっていない可能性があります。",
		},
		structuredData: {
			label: "トップページの構造化データ",
			ok: "JSON-LD があります（{types}）。",
			title: "トップページに構造化データがありません",
			body: "JSON-LD（schema.org）が見つかりませんでした。会社名、サービス、商品などを機械が読める形で渡せていないため、検索エンジンやAIが事業の内容を正しく把握しにくくなります。",
		},
		description: {
			label: "meta description",
			ok: "設定されています。",
			title: "meta description がありません",
			body: "検索結果やAIの回答でページを紹介するときに使われる説明文です。設定がないと、本文の一部が機械的に切り出されます。",
		},
		sitemap: {
			label: "サイトマップの案内",
			ok: "robots.txt にサイトマップの場所が書かれています。",
			title: "robots.txt でサイトマップの場所を伝えていません",
			body: "robots.txt に Sitemap: の行がないか、robots.txt 自体がありません。サイトマップの場所を書いておくと、クローラーが新しいページを見つけやすくなります。",
		},
		ogImage: {
			label: "OG画像",
			ok: "設定されています。",
			title: "OG画像が設定されていません",
			body: "SNSやチャットでURLを共有したときに表示される画像です。設定がないと、リンクが文字だけで表示されます。",
		},
		trainingBots: {
			label: "AIの学習用クローラーへの制限",
			ok: "学習用クローラーを止める指定はありません。",
			title: "robots.txt がAIの学習用クローラーを止めています",
			body: "止めているクローラー：{bots}。学習への利用を断る設定で、AI検索での引用とは別の話です。方針どおりであれば、そのままで問題ありません。",
		},
		llmsTxt: {
			label: "llms.txt",
			ok: "置かれています。",
			title: "llms.txt はありません",
			body: "AI向けにサイトの案内を置くためのファイルです。まだ標準として定まっておらず、効果も確認されていないため、優先度は低めです。",
		},
	},
	status: { issue: "要対応", note: "参考", ok: "問題なし" },
	summary: "要対応 {issues}件、参考 {notes}件、問題なし {oks}件",
	scope:
		"見たのはトップページ、robots.txt、llms.txt だけです。商品ページや記事ページ、サイトマップの中身、実際のAI検索での引用状況は見ていません。",
	more: "ページ単位の確認と、直す順番の整理は AIO Audit で行っています:",
	moreUrl: "https://gknowsis.co/ja/services/aio-audit?utm_source=aio-check&utm_medium=cli",
	invalidTarget:
		"このURLは確認できません。公開されているサイトのドメインか URL を指定してください（手元や社内のサイトは --allow-private を付けます）。",
	unreachable: "トップページを取得できませんでした。URL と、サイトが公開されているかを確認してください。",
}

const en: Messages = {
	checks: {
		noindex: {
			label: "noindex on the top page",
			ok: "Not set.",
			title: "The top page is set to noindex",
			body: "This tells search engines and AI search not to list the top page. Check whether a pre-launch setting was left in place.",
		},
		robotsAll: {
			label: "Site-wide block in robots.txt",
			ok: "No rule blocks every crawler.",
			title: "robots.txt blocks every crawler",
			body: "User-agent: * has Disallow: /. Neither search engines nor AI search can read the site.",
		},
		aiBots: {
			label: "Blocks on AI search crawlers",
			ok: "No rule blocks the search crawlers of ChatGPT, Claude or Perplexity.",
			title: "robots.txt blocks AI search crawlers",
			body: "Blocked crawlers: {bots}. Answers from those services are less likely to cite this site. If this wasn't intended, review the rule.",
		},
		text: {
			label: "Text in the initial HTML",
			ok: "About {chars} characters of text are readable without running JavaScript.",
			title: "The initial HTML has almost no text",
			body: "Only about {chars} characters are readable without running JavaScript. Most AI search crawlers don't run JavaScript, so they may not see what the page says.",
		},
		structuredData: {
			label: "Structured data on the top page",
			ok: "JSON-LD is present ({types}).",
			title: "The top page has no structured data",
			body: "No JSON-LD (schema.org) was found. Without it, the company name, services and products aren't given in a machine-readable form, and search engines and AI have a harder time describing the business correctly.",
		},
		description: {
			label: "meta description",
			ok: "Set.",
			title: "There is no meta description",
			body: "Search results and AI answers use this text to introduce the page. Without it, a piece of the body text is cut out automatically.",
		},
		sitemap: {
			label: "Sitemap location",
			ok: "robots.txt gives the sitemap location.",
			title: "robots.txt doesn't give the sitemap location",
			body: "robots.txt has no Sitemap: line, or there is no robots.txt. Listing the sitemap there helps crawlers find new pages.",
		},
		ogImage: {
			label: "OG image",
			ok: "Set.",
			title: "No OG image is set",
			body: "This is the image shown when the URL is shared on social media or in chat. Without it, the link appears as text only.",
		},
		trainingBots: {
			label: "Blocks on AI training crawlers",
			ok: "No rule blocks training crawlers.",
			title: "robots.txt blocks AI training crawlers",
			body: "Blocked crawlers: {bots}. This opts out of model training and is separate from being cited in AI search. If it matches your policy, no change is needed.",
		},
		llmsTxt: {
			label: "llms.txt",
			ok: "Present.",
			title: "There is no llms.txt",
			body: "This file is meant to guide AI systems around a site. It isn't an established standard and its effect hasn't been confirmed, so it is a low priority.",
		},
	},
	status: { issue: "Needs attention", note: "For reference", ok: "OK" },
	summary: "{issues} need attention, {notes} for reference, {oks} OK",
	scope:
		"Only the top page, robots.txt and llms.txt were read. Product and article pages, the contents of the sitemap, and whether AI search actually cites the site are not covered.",
	more: "AIO Audit checks page by page and puts the fixes in priority order:",
	moreUrl: "https://gknowsis.co/en/services/aio-audit?utm_source=aio-check&utm_medium=cli",
	invalidTarget:
		"This URL can't be checked. Give the domain or URL of a public site (add --allow-private for a local or internal one).",
	unreachable: "The top page could not be fetched. Check the URL and that the site is public.",
}

export const messages: Record<Lang, Messages> = { ja, en }

/** Replaces {key} placeholders. Unknown keys are left as they are. */
export const fill = (template: string, values: Record<string, string>): string =>
	template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole)
