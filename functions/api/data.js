const KV_KEY = 'ledger_state_v1';
const KV_BACKUP_KEY = 'ledger_state_prev_v1';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate'
    }
  });
}

function constantTimeEqual(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  let diff = strA.length ^ strB.length;
  const maxLen = Math.max(strA.length, strB.length);
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (strA.charCodeAt(i) || 0) ^ (strB.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function checkAuth(request, env) {
  const required = env && typeof env.LEDGER_PASSCODE === 'string' ? env.LEDGER_PASSCODE.trim() : '';
  if (!required) {
    return { ok: true, protected: false };
  }
  const provided = (request.headers.get('X-Ledger-Passcode') || '').trim();
  if (!provided || !constantTimeEqual(provided, required)) {
    return { ok: false, protected: true };
  }
  return { ok: true, protected: true };
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Allow': 'GET, POST, OPTIONS',
      'Cache-Control': 'no-store'
    }
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!env || !env.LEDGER_KV) {
    return jsonResponse(
      {
        ok: false,
        mode: 'cloud-kv',
        code: 'KV_NOT_BOUND',
        error: '尚未在 Cloudflare Pages 綁定 KV 資料庫（變數名稱需設為 LEDGER_KV）。'
      },
      503
    );
  }

  const auth = checkAuth(request, env);
  if (!auth.ok) {
    return jsonResponse(
      {
        ok: false,
        mode: 'cloud-kv',
        authRequired: true,
        error: '請輸入專屬雲端同步密碼以解鎖帳本。'
      },
      401
    );
  }

  try {
    const raw = await env.LEDGER_KV.get(KV_KEY, 'text');
    if (!raw) {
      return jsonResponse({
        ok: true,
        exists: false,
        mode: 'cloud-kv',
        protected: auth.protected
      });
    }

    const parsed = JSON.parse(raw);
    return jsonResponse({
      ok: true,
      exists: true,
      mode: 'cloud-kv',
      protected: auth.protected,
      updatedAt: parsed._cloudUpdatedAt || null,
      data: parsed
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        mode: 'cloud-kv',
        error: err && err.message ? err.message : '讀取雲端資料庫失敗'
      },
      500
    );
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env || !env.LEDGER_KV) {
    return jsonResponse(
      {
        ok: false,
        mode: 'cloud-kv',
        code: 'KV_NOT_BOUND',
        error: '尚未在 Cloudflare Pages 綁定 KV 資料庫（變數名稱需設為 LEDGER_KV）。'
      },
      503
    );
  }

  const auth = checkAuth(request, env);
  if (!auth.ok) {
    return jsonResponse(
      {
        ok: false,
        mode: 'cloud-kv',
        authRequired: true,
        error: '同步密碼不正確，無法寫入雲端。'
      },
      401
    );
  }

  let payload;
  try {
    const text = await request.text();
    payload = JSON.parse(text);
  } catch (_) {
    return jsonResponse({ ok: false, mode: 'cloud-kv', error: '無效的 JSON 資料格式' }, 400);
  }

  if (!payload || !Array.isArray(payload.accounts) || !Array.isArray(payload.transactions)) {
    return jsonResponse({ ok: false, mode: 'cloud-kv', error: '資料結構不完整（缺少帳戶或交易）' }, 400);
  }

  try {
    const savedAt = new Date().toISOString();
    const recordToSave = Object.assign({}, payload, { _cloudUpdatedAt: savedAt });

    // Keep previous snapshot as rolling backup
    const previous = await env.LEDGER_KV.get(KV_KEY, 'text');
    if (previous) {
      await env.LEDGER_KV.put(KV_BACKUP_KEY, previous);
    }

    await env.LEDGER_KV.put(KV_KEY, JSON.stringify(recordToSave));

    return jsonResponse({
      ok: true,
      mode: 'cloud-kv',
      protected: auth.protected,
      savedAt
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        mode: 'cloud-kv',
        error: err && err.message ? err.message : '寫入雲端資料庫失敗'
      },
      500
    );
  }
}
