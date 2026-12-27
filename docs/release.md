# npm パッケージの公開

公開は作者の明示的な承認がある場合だけ行います。手順の正本は `/l-release` (`.agents/skills/l-release/SKILL.md`) で、バージョンの決定から公開後の確認までを含みます。ここには、その背景と npm 側の設定を残します。

公開するのは GitHub Actions の `Release` ワークフロー (`.github/workflows/release.yml`) だけです。作者が手動で起動したときだけ動き、push や PR では動きません。

```sh
gh workflow run release.yml --ref main -f version=<version> -f accepted=<main-commit-sha> -f remaining=both
```

npm の trusted publishing (OIDC) を使うので、npm のトークンはリポジトリに置きません。OIDC の権限を持つジョブでは、依存のインストールもライフサイクルスクリプトも実行せず、検証済みの tarball だけを公開します。

## trusted publisher の設定

npmjs.com の各パッケージの Settings → Trusted Publisher に、GitHub Actions として次の値を登録しています。両パッケージとも同じ値です。

| 項目              | 値                     |
| ----------------- | ---------------------- |
| Organization/user | `Takazudo`             |
| Repository        | `zudo-website-planner` |
| Workflow filename | `release.yml`          |
| Environment       | 空欄                   |

ワークフローのファイル名やリポジトリ名を変えると公開できなくなるので、この設定も一緒に変えます。

npm は、レジストリにまだ存在しないパッケージには trusted publisher を設定できません。新しいパッケージを増やすときは、最初のバージョンだけ作者の手元から `npm publish --access public` で公開し、その後に登録します。

切り替え後は develop の対象コミットを固定し、main から作ったリリース用ブランチにマージします。日英の MDX と両パッケージの CHANGELOG、同一バージョンと初期化時の固定値を照合してください。main へのマージ後、両サイトのデプロイと確認が成功した SHA を accepted に指定します。

remaining は未送信を確認した両方の公開なら both、本体の公開を確認し初期化パッケージだけが未送信なら create、両方の公開を確認してメタデータだけが残る場合は metadata です。中断時は l-release-recover で公開済み成果物と来歴を確認し、送信状態が不明なら停止してください。
