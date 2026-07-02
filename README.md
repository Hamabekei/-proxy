# CORS Proxy Server

CORS未対応のAPIをブラウザから呼び出せるようにする、シンプルなプロキシサーバーです。

## 特徴

- 任意のURLをクエリパラメータで指定してプロキシ(`GET/POST/PUT/PATCH/DELETE`対応)
- プライベートIP・localhostへのアクセスをブロック(簡易SSRF対策)
- 許可ホストのホワイトリスト設定(任意)
- レート制限機能
- 環境変数によるオリジン制限(CORS設定)

## セットアップ

```bash
npm install
cp .env.example .env
# .envを編集して設定を調整
npm start
```

デフォルトでは `http://localhost:3000` で起動します。

## 使い方

```
GET /api/proxy?url=<プロキシ先のURL>
```

### 例

```bash
curl "http://localhost:3000/api/proxy?url=https://api.github.com/users/octocat"
```

フロントエンド(ブラウザ)からの例:

```javascript
fetch("http://localhost:3000/api/proxy?url=" + encodeURIComponent("https://api.example.com/data"))
  .then(res => res.json())
  .then(data => console.log(data));
```

POSTリクエストの例:

```javascript
fetch("http://localhost:3000/api/proxy?url=" + encodeURIComponent("https://api.example.com/submit"), {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ hello: "world" })
});
```

## 環境変数

| 変数名 | 説明 | デフォルト |
|---|---|---|
| `PORT` | サーバーのポート番号 | `3000` |
| `ALLOWED_ORIGINS` | CORSで許可するオリジン(カンマ区切り、`*`で全許可) | `*` |
| `ALLOWED_TARGET_HOSTS` | プロキシ先として許可するホスト(カンマ区切り、空なら全許可) | 空(非推奨) |
| `RATE_LIMIT_MAX` | 15分あたりのIPごとの最大リクエスト数 | `100` |

## 本番運用時の注意

- `ALLOWED_TARGET_HOSTS` を必ず設定し、プロキシ先を限定してください(全許可はSSRFリスクがあります)。
- `ALLOWED_ORIGINS` を `*` から実際に使うフロントエンドのドメインに変更してください。
- 認証が必要なAPIキーなどをこのプロキシに埋め込む場合、`.env` で管理し、リポジトリにコミットしないでください。
- HTTPSでの運用を推奨します(Render、Railway、Fly.io、Vercelなどにデプロイ可能)。

## デプロイ例(Render.com)

1. このリポジトリをGitHubにpush
2. Render.comで「New Web Service」→リポジトリを選択
3. Build Command: `npm install`
4. Start Command: `npm start`
5. 環境変数を設定して完了

## ライセンス

MIT
