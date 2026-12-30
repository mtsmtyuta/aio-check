# aio-check

[English](./README.md)

AI検索（ChatGPT、Claude、Perplexity）と検索エンジンが、サイトを読める状態になっているかを確認するコマンドです。
公開されているトップページ、`robots.txt`、`llms.txt` を1回ずつ読み、決まった10個のルールで判定します。

- 生成AIも API キーも使いません。同じページなら同じ結果になります。
- 依存ライブラリはありません。Node.js 20 以上で動きます。
- コマンド、CI、ライブラリのどれでも使えます。

```sh
npx aio-check example.com --lang ja
```

```
example.com
要対応 5件、参考 1件、問題なし 4件

✗ 最初に返るHTMLに本文がほとんどありません
  JavaScriptを実行しない状態で読める文字は約145字でした。AI検索のクローラーの多くは
  JavaScriptを実行しないため、ページの内容が伝わっていない可能性があります。

✗ トップページに構造化データがありません
  JSON-LD（schema.org）が見つかりませんでした。...

! llms.txt はありません
  AI向けにサイトの案内を置くためのファイルです。まだ標準として定まっておらず、
  効果も確認されていないため、優先度は低めです。

✓ トップページの noindex: 付いていません。
✓ robots.txt によるサイト全体の制限: すべてのクローラーを止める指定はありません。
...
```

端末の言語が日本語なら、`--lang ja` を付けなくても日本語で表示されます。

## 確認する項目

重要な順に並べています。`✗` は直したほうがよい点、`!` は方針しだいの点や優先度の低い点です。

| id | 見るもの | 扱い |
| --- | --- | --- |
| `noindex` | トップページの `meta robots` と `X-Robots-Tag` | ✗ |
| `robotsAll` | robots.txt の `User-agent: *` に `Disallow: /` がある | ✗ |
| `aiBots` | AI検索のクローラーをサイト全体で止めている（OAI-SearchBot、ChatGPT-User、Claude-SearchBot、Claude-User、PerplexityBot、Perplexity-User） | ✗ |
| `text` | JavaScript を実行する前の HTML の本文が200字未満 | ✗ |
| `structuredData` | トップページに JSON-LD がない | ✗ |
| `description` | meta description がない | ✗ |
| `sitemap` | robots.txt に `Sitemap:` の行がない（robots.txt がない場合を含む） | ✗ |
| `ogImage` | `og:image` がない | ✗ |
| `trainingBots` | 学習用クローラーを止めている（GPTBot、ClaudeBot、Google-Extended、CCBot、Bytespider） | ! |
| `llmsTxt` | llms.txt がない | ! |

学習用クローラーを止めるかどうかは方針の問題で、AI検索での引用とは別の話なので、問題としては数えません。
robots.txt で数えるのはサイト全体の制限（`Disallow: /`）だけです。パスごとの制限は判定しません。

### 見ていない範囲

商品ページや記事ページ、サイトマップの中身、JSON-LD の内容が正しいかどうか、実際にAI検索で引用されているかどうかは見ていません。
10項目すべてが問題なしでも、わかるのは「トップページに妨げになる設定がない」ことまでです。AI検索で紹介されることを保証するものではありません。

## オプション

```
aio-check <ドメインまたはURL> [ほかのサイト...] [オプション]

--json            JSON で出力する
--lang <ja|en>    表示する言語（指定がなければ LANG から決め、それ以外は en）
--allow-private   localhost、社内のアドレス、ポート指定を許可する
--no-fail         要対応があっても終了コードを 0 にする
--timeout <ms>    1ファイルあたりの制限時間（既定は 8000）
```

終了コードは、要対応がなければ `0`、`✗` が1つでもあれば `1`、サイトを確認できなかったときと引数が誤っているときは `2` です。

### 公開前に手元のビルドを確認する

```sh
npx aio-check http://localhost:3000 --allow-private
```

### CI で使う（GitHub Actions）

```yaml
- run: npx aio-check https://example.com
```

要対応があるとステップが失敗します。検証環境の `noindex` が本番に残ったときなどに気づけます。

## ライブラリとして使う

```sh
npm install aio-check
```

```ts
import { check, describe } from "aio-check"

const outcome = await check("example.com")
if (outcome.ok) {
  for (const result of outcome.results) {
    const { status, title, body } = describe(result, "ja")
    console.log(status, title, body)
  }
}
```

ファイルの中身が手元にある場合は、判定のルールだけを関数として呼べます。

```ts
import { analyze, readRobots } from "aio-check"

analyze({ html, robots: robotsTxt, hasLlmsTxt: false })
readRobots(robotsTxt) // { blocksAll, searchBotsBlocked, trainingBotsBlocked, hasSitemap }
```

### サーバーで動かす場合

`check()` は、何も指定しなければ公開のアドレスにしか接続しません。利用者が入力した URL をそのまま渡せるようにするためです。
IP アドレスの直書き、社内向けのホスト名、ポート指定、社内のアドレスに解決される名前は断り、リダイレクトも1回ごとに検査します。
1ファイルの取得は8秒・1.5MBまで、リダイレクトは4回までです。
回数の制限は含まれていないので、呼び出す側で用意してください。信頼できない入力に `allowPrivate` は使わないでください。

## 送信するリクエスト

1サイトにつき GET を3回（`/`、`/robots.txt`、`/llms.txt`）送ります。User-Agent は次のとおりです。

```
Mozilla/5.0 (compatible; aio-check/<version>; +https://github.com/mtsmtyuta/aio-check)
```

ほかの宛先には何も送りません。利用状況の収集もしていません。

## 作った人

[gKnowsis](https://gknowsis.co/ja) が自社サイトの診断用に書いたルールを公開したものです。
ページ単位で確認し、直す順番まで整理する場合は [AIO Audit](https://gknowsis.co/ja/services/aio-audit?utm_source=aio-check&utm_medium=readme) をご覧ください。

クローラーの名前は変わります。一覧が古くなっていたら、issue か `src/analyze.ts` への pull request をお送りください。

## 開発

```sh
npm install
npm test
```

## GitHub Action

ワークフローの中で同じチェックを実行できます。デプロイのあとに入れる使い方を想定しています。

```yaml
- uses: mtsmtyuta/aio-check@main
  with:
    url: example.com
    lang: ja
```

| 入力 | 初期値 | 意味 |
| --- | --- | --- |
| `url` | （必須） | ドメインかURL。複数のときは空白で区切る |
| `lang` | `en` | `ja` か `en` |
| `fail` | `true` | `false` にすると、要対応があってもステップを通す |
| `allow-private` | `false` | `true` にすると localhost や独自ポートを許可する（同じジョブで立てたプレビュー用） |
| `version` | `0.1.0` | 実行する npm パッケージのバージョン |

結果はログに出て、ジョブのサマリーにも追加されます。

## ライセンス

MIT
