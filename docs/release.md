# npm パッケージの公開手順

公開は作者の明示的な承認がある場合だけ行います。公開は GitHub Actions の `Release` ワークフロー (`.github/workflows/release.yml`) が npm の trusted publishing (OIDC) で行います。npm のトークンはリポジトリに置きません。push や PR で公開が走ることはなく、作者が手動で起動したときだけ動きます。

## 対象

| パッケージ                              | 役割                                      |
| --------------------------------------- | ----------------------------------------- |
| `@takazudo/zudo-website-planner`        | アプリ本体、ZFB プリセット、スキーマ、CLI |
| `@takazudo/create-zudo-website-planner` | `npm create` 用の初期化パッケージ         |

初期化パッケージは `bin/init.js` の `RUNTIME_VERSION` で本体のバージョンを指定します。テストが両者の一致を確認します。

## 初回だけ: 手動公開と trusted publisher の登録

npm は、レジストリにまだ存在しないパッケージに trusted publisher を設定できません。そのため最初のバージョン (`0.1.0`) だけは、作者の手元から公開します。

1. `main` の最新をチェックアウトし、下の「通常の手順」の 2・3 の検証を行います。
2. `npm login` したうえで、本体を先に、初期化パッケージを後に公開します。

   ```sh
   npm publish -w @takazudo/zudo-website-planner --access public
   npm publish -w @takazudo/create-zudo-website-planner --access public
   ```

3. npmjs.com の各パッケージの Settings → Trusted Publisher で GitHub Actions を選び、次の値を登録します。両パッケージとも同じ値です。

   | 項目              | 値                     |
   | ----------------- | ---------------------- |
   | Organization/user | `Takazudo`             |
   | Repository        | `zudo-website-planner` |
   | Workflow filename | `release.yml`          |
   | Environment       | 空欄                   |

4. 登録後は、同じ Settings の Publishing access で「Require two-factor authentication and disallow tokens」を選ぶと、トークンでの公開を止められます (任意)。
5. GitHub の Releases に `v0.1.0` を作り、公開したコミットを指します。

## 通常の手順

Claude Code や Codex では `/l-make-release` を実行します。バージョンの決定、変更履歴の作成、公開、公開後の確認までを行います。手順の詳細は `.claude/skills/l-make-release/SKILL.md` にあり、以下はその概要です。

1. 両パッケージの `version` と `RUNTIME_VERSION` を揃えて更新し、両言語の `changelog/v<version>.mdx` と各パッケージの `CHANGELOG.md` を書いた PR を作り、`main` にマージします。変更履歴は公開前に書きます。
2. 手元で検証できます (ワークフローも同じ検証を行います)。

   ```sh
   npm ci
   npm run format:check && npm run typecheck && npm test
   npm run build
   npm run test:e2e
   npm run test:packed-init
   ```

3. 中身を確認します。

   ```sh
   npm pack --dry-run -w @takazudo/zudo-website-planner
   npm pack --dry-run -w @takazudo/create-zudo-website-planner
   ```

4. Actions の `Release` を `main` で起動し、`version` に公開するバージョンを入れます。

   ```sh
   gh workflow run release.yml --ref main -f version=0.2.0
   ```

   ワークフローは次の順に進みます。

   - `verify`: 入力が両パッケージの `version` と `RUNTIME_VERSION` に一致し、`main` が起動時のコミットのままであることを確かめ、検証一式を実行して tarball を作ります。
   - `publish`: OIDC で本体、初期化パッケージの順に tarball を公開します。このジョブでは依存のインストールもライフサイクルスクリプトも実行しません。npm に既にあるバージョンは飛ばすので、途中で失敗しても同じバージョンで再実行できます。
   - `github-release`: `v<version>` のタグと GitHub Release を作ります。本文は `scripts/release-notes.mjs` が英語の `changelog/v<version>.mdx` から作ります。

5. 空のディレクトリで `npm create @takazudo/zudo-website-planner@latest check-plan` を実行し、`npm install`、`npm run validate`、`npm run build` が通ることを確認します。
6. GitHub Release の本文に変更履歴が入っていることを確認します。
