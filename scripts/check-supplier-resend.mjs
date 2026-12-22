// node scripts/check-supplier-resend.mjs — gửi lại email xác nhận đăng ký nhà cung cấp: email sai, giới hạn tần suất, Supabase lỗi, thành công.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, mocks, extraGlobals = {}) {
  const mod = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(js, { module: mod, exports: mod.exports, Request, Response, Headers, URL, console: { error() {}, warn() {}, log() {} },
    process: { env: {} }, ...extraGlobals, require: (key) => {
      if (key === 'server-only') return {};
      assert.ok(key in mocks, `Unexpected ${key} in ${path}`);
      return mocks[key];
    } }, { filename: path });
  return mod.exports;
}

const state = { limited: false, resendError: null, resendCalls: [], session: null };
const auth = {
  auth: {
    resend: async (args) => { state.resendCalls.push(args); return state.resendError ? { error: state.resendError } : { data: {}, error: null }; },
  },
};
const mocks = {
  'next/server': { NextResponse: { json: (data, opts) => Response.json(data, opts) } },
  '@/lib/db/supabase': { getSupabaseAuthClient: () => auth },
  '@/lib/auth/abuse-protection': { checkAuthRateLimit: async () => ({ status: state.limited ? 'limited' : 'ok' }) },
  '@/lib/auth/session': { getSession: async () => state.session },
  '@/lib/auth/supplier-signup-redirect': load('../lib/auth/supplier-signup-redirect.ts', { '@/lib/site': { SITE_URL: 'https://www.veximtrade.com' } }, { process: { env: { NODE_ENV: 'production' } } }),
};
const { POST } = load('../app/api/supplier-signup/resend/route.ts', mocks);

const post = (body) => POST(new Request('https://www.veximtrade.com/api/supplier-signup/resend', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}));

// 1. Email không hợp lệ: không gọi Supabase.
let res = await post({ email: 'not-an-email' });
assert.equal(res.status, 400);
assert.equal(state.resendCalls.length, 0);

// 2. Bị giới hạn tần suất: 429, không gọi Supabase.
state.limited = true;
res = await post({ email: 'owner@example.com' });
assert.equal(res.status, 429);
assert.equal(state.resendCalls.length, 0, 'Rate limit blocks before Supabase');
state.limited = false;

// 3. Thành công: gọi đúng loại signup, email chuẩn hoá, redirect về /login.
res = await post({ email: '  Owner@Example.com ' });
assert.equal(res.status, 200);
assert.equal(state.resendCalls.length, 1);
assert.equal(state.resendCalls[0].type, 'signup');
assert.equal(state.resendCalls[0].email, 'owner@example.com');
assert.equal(state.resendCalls[0].options.emailRedirectTo, 'https://www.veximtrade.com/login');
const ok = await res.json();
assert.equal(ok.ok, true);

// 4. Supabase báo quá tần suất: 429 với thông điệp chờ.
state.resendError = { code: 'over_email_send_rate_limit', status: 429 };
res = await post({ email: 'owner@example.com' });
assert.equal(res.status, 429);

// 5. Lỗi khác: 503, không lộ chi tiết.
state.resendError = { code: 'unexpected_failure', status: 500 };
res = await post({ email: 'owner@example.com' });
assert.equal(res.status, 503);
assert.doesNotMatch((await res.json()).message, /unexpected/);

// 6. Đã đăng nhập: không gửi lại.
state.resendError = null;
state.session = { uid: 'u1', role: 'supplier' };
res = await post({ email: 'owner@example.com' });
assert.equal(res.status, 409);
console.log('✅ Resend confirmation: validation, rate limit, Supabase errors, success and signed-in guard.');
