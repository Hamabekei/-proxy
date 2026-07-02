/**
 * CORS回避用 APIプロキシサーバー
 * ------------------------------------------------
 * ブラウザから直接叩けないAPI(CORS未対応)を、
 * このサーバー経由でリクエストすることでCORS制限を回避する。
 *
 * 使い方:
 *   GET/POST/PUT/DELETE /api/proxy?url=https://example.com/api/data
 *
 * 例:
 *   curl "http://localhost:3000/api/proxy?url=https://api.github.com/users/octocat"
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;

// ---- 設定 ----
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const ALLOWED_TARGET_HOSTS = (process.env.ALLOWED_TARGET_HOSTS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX || 100);

// ---- ミドルウェア ----
app.use(express.json());

app.use(
  cors({
    origin: ALLOWED_ORIGINS.includes('*') ? true : ALLOWED_ORIGINS,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000, // 15分
    max: RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'リクエストが多すぎます。しばらくしてから再試行してください。' },
  })
);

// ---- ヘルスチェック ----
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ---- SSRF対策: プロキシ先URLの検証 ----
function validateTargetUrl(rawUrl) {
  let target;
  try {
    target = new URL(rawUrl);
  } catch {
    return { valid: false, reason: 'urlパラメータが不正です' };
  }

  if (!['http:', 'https:'].includes(target.protocol)) {
    return { valid: false, reason: 'http/httpsのみ許可されています' };
  }

  // プライベートIP・localhostへのアクセスを禁止(簡易チェック)
  const hostname = target.hostname;
  const privatePatterns = [
    /^localhost$/i,
    /^127\./,
    /^0\.0\.0\.0$/,
    /^10\./,
    /^172\.(1[6-9]|2\d|3[0-1])\./,
    /^192\.168\./,
    /^::1$/,
    /^169\.254\./, // リンクローカル(クラウドのメタデータサービス対策)
  ];
  if (privatePatterns.some((p) => p.test(hostname))) {
    return { valid: false, reason: '内部アドレスへのアクセスは許可されていません' };
  }

  // 許可リストが設定されている場合はホワイトリストチェック
  if (ALLOWED_TARGET_HOSTS.length > 0) {
    const ok = ALLOWED_TARGET_HOSTS.some(
      (h) => hostname === h || hostname.endsWith(`.${h}`)
    );
    if (!ok) {
      return { valid: false, reason: `ホスト "${hostname}" は許可リストに含まれていません` };
    }
  }

  return { valid: true, url: target };
}

// ---- プロキシエンドポイント ----
app.all('/api/proxy', async (req, res) => {
  const rawUrl = req.query.url;

  if (!rawUrl) {
    return res.status(400).json({ error: 'クエリパラメータ "url" が必要です' });
  }

  const check = validateTargetUrl(rawUrl);
  if (!check.valid) {
    return res.status(400).json({ error: check.reason });
  }

  try {
    // クライアントからのヘッダーのうち、転送しても安全なものだけを引き継ぐ
    const forwardHeaders = { ...req.headers };
    delete forwardHeaders.host;
    delete forwardHeaders.origin;
    delete forwardHeaders.referer;
    delete forwardHeaders['content-length'];

    const response = await axios({
      method: req.method,
      url: check.url.toString(),
      headers: forwardHeaders,
      data: ['GET', 'HEAD'].includes(req.method) ? undefined : req.body,
      timeout: 15000,
      maxRedirects: 5,
      validateStatus: () => true, // 上流のステータスコードをそのまま返す
      responseType: 'arraybuffer',
    });

    // 上流のContent-Typeを尊重してレスポンス
    const contentType = response.headers['content-type'];
    if (contentType) res.set('Content-Type', contentType);
    res.status(response.status).send(response.data);
  } catch (err) {
    const status = err.response?.status || 502;
    res.status(status).json({
      error: 'プロキシ先へのリクエストに失敗しました',
      detail: err.message,
    });
  }
});

// ---- 404ハンドラ ----
app.use((req, res) => {
  res.status(404).json({ error: 'エンドポイントが見つかりません' });
});

app.listen(PORT, () => {
  console.log(`✅ CORSプロキシサーバーが起動しました: http://localhost:${PORT}`);
  console.log(`   使用例: http://localhost:${PORT}/api/proxy?url=https://api.github.com/users/octocat`);
});
