# npm パッケージの公開手順

公開は作者の明示的な承認がある場合だけ行います。CI は npm への公開を行いません。

## 対象

| パッケージ                              | 役割                                      |
| --------------------------------------- | ----------------------------------------- |
| `@takazudo/zudo-website-planner`        | アプリ本体、ZFB プリセット、スキーマ、CLI |
| `@takazudo/create-zudo-website-planner` | `npm create` 用の初期化パッケージ         |

初期化パッケージは `bin/create.js` の `RUNTIME_VERSION` で本体のバージョンを指定します。テストが両者の一致を確認します。

## 手順

1. 両パッケージの `version` と `RUNTIME_VERSION` を揃えて更新します。
2. 検証を実行します。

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

4. 本体を先に、初期化パッケージを後に公開します (どちらも scoped public)。

   ```sh
   npm publish -w @takazudo/zudo-website-planner --access public
   npm publish -w @takazudo/create-zudo-website-planner --access public
   ```

5. 空のディレクトリで `npm create @takazudo/zudo-website-planner@latest check-plan` を実行し、`npm install`、`npm run validate`、`npm run build` が通ることを確認します。
