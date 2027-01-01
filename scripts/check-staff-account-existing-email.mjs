// node scripts/check-staff-account-existing-email.mjs
// Admin tạo tài khoản nhân viên cho email đã có bên Supabase (từng đăng nhập Google, chưa có
// mật khẩu): mật khẩu admin đặt phải được lưu bên Supabase để nhân viên đăng nhập được ngay.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const authUsers = [];
let updateFails = false;
const client = { auth: {
  admin: {
    listUsers: async () => ({ data: { users: authUsers }, error: null }),
    createUser: async ({ email, password }) => {
      if (authUsers.some((u) => u.email === email)) return { data: {}, error: { code: 'email_exists', message: 'already registered' } };
      const user = { id: `auth-${authUsers.length + 1}`, email, password, email_confirmed_at: 'now' };
      authUsers.push(user);
      return { data: { user }, error: null };
    },
    updateUserById: async (id, patch) => {
      if (updateFails) return { error: { message: 'failed' } };
      Object.assign(authUsers.find((u) => u.id === id), { password: patch.password });
      return { error: null };
    },
  },
  signInWithPassword: async ({ email, password }) => {
    const user = authUsers.find((u) => u.email === email && u.password && u.password === password);
    return user ? { data: { user }, error: null } : { data: {}, error: { code: 'invalid_credentials', message: 'Invalid login credentials' } };
  },
} };
const appUsers = [];
const store = {
  mode: 'supabase',
  getUserByEmail: async (email) => appUsers.find((u) => u.email === email) ?? null,
  createUser: async (input) => { appUsers.push({ id: `app-${appUsers.length + 1}`, ...input }); return appUsers.at(-1); },
};
const password = { hashPassword: async (p) => `hash:${p}`, verifyPassword: async (p, h) => h === `hash:${p}`, passwordProblem: () => null };

function load(path, mocks) {
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, process, console: { ...console, warn() {} },
    require: (id) => { assert.ok(id in mocks, `Unexpected ${id}`); return mocks[id]; } });
  return module.exports;
}
const auth = load('../lib/auth/authenticate.ts', {
  'server-only': {}, '@/lib/db': { getStore: () => store },
  '@/lib/db/supabase': { getSupabaseAuthClient: () => client }, '@/lib/auth/password': password,
});
const actions = load('../app/auth-actions.ts', {
  'next/cache': { revalidatePath() {} }, 'next/navigation': { redirect() {} }, 'next/headers': { headers: async () => new Map() },
  '@/lib/db': { getStore: () => store }, '@/lib/auth/abuse-protection': {}, '@/lib/auth/authenticate': auth,
  '@/lib/auth/session': { guard: async () => null }, '@/lib/auth/password': password,
  '@/lib/auth/permissions': { ROLES: [{ value: 'sale' }] }, '@/lib/config': {}, '@/lib/email/sender': {},
});
const create = (email) => actions.createUserAction({ email, name: 'Lan', role: 'sale', password: 'NewPass2026' });

authUsers.push({ id: 'google-1', email: 'google@example.com', email_confirmed_at: 'now' });
let res = await create('google@example.com');
assert.equal(res.ok, true, res.message);
assert.equal(res.details.length, 0);
assert.equal(authUsers.length, 1, 'Dùng lại tài khoản Supabase sẵn có');
assert.equal(appUsers.at(-1).auth_provider, 'supabase');
assert.equal((await auth.authenticate('google@example.com', 'NewPass2026')).ok, true, 'Đăng nhập được bằng mật khẩu admin đặt');
assert.equal((await auth.authenticate('google@example.com', 'SaiMatKhau1')).ok, false);

res = await create('new@example.com');
assert.equal(res.ok, true);
assert.equal((await auth.authenticate('new@example.com', 'NewPass2026')).ok, true, 'Email mới vẫn tạo và đăng nhập như trước');

authUsers.push({ id: 'google-2', email: 'fail@example.com', email_confirmed_at: 'now' });
updateFails = true;
res = await create('fail@example.com');
assert.match(res.details.join(' '), /chưa đăng nhập được.*Đặt lại mật khẩu/, 'Báo đúng khi chưa lưu được mật khẩu bên Supabase');
assert.equal(appUsers.at(-1).auth_provider, 'local');
console.log('✅ Tạo tài khoản nhân viên: email đã có bên Supabase vẫn đăng nhập được, lỗi được báo đúng.');
