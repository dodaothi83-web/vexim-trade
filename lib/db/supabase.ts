import type {
  SeoAgentSettings,
  AiUsageLog,
  PostRevision,
} from "@/lib/types";
import type { ChatAttachment, ChatConversation, ChatMessage, SupplierServiceRequest, SupportConversation, SupportMessage } from "@/lib/types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PRODUCT_EXTRAS_COLUMNS, type ProductExtrasColumn } from "@/lib/products/product-extras";

import type {
  Activity,
  AppUser,
  AppUserInput,
  AppUserRecord,
  AuditLogEntry,
  Buyer,
  BuyerInput,
  BuyerRfqOutreach,
  BuyerSavedList,
  BuyerSignInToken,
  BuyerUser,
  BuyerUserInput,
  Category,
  Certificate,
  CertificateScope,
  ProductCertificateOptout,
  Introduction,
  Prospect,
  ProspectInput,
  ProspectActivity,
  ProspectActivityChannel,
  ProspectOutreachTemplate,
  EmailAttachment,
  MailBlockedSender,
  EmailMessage,
  MediaAsset,
  MediaInput,
  MediaOwnerType,
  Rfq,
  RfqAttachment,
  RfqBoardPost,
  RfqBoardStatus,
  SupplierBoardFollow,
  RfqMatch,
  RfqQuoteVersion,
  RfqThreadMessage,
  RfqPortalAlert,
  RfqLeadRating,
  SponsoredPush,
  SponsoredPushDaily,
  SponsoredRequest,
  SupplierRfqInvitation,
  SupplierNoticeRead,
  Supplier,
  SupplierInput,
  SupplierSubmission,
  SupplierSubmissionItem,
  SupplierSubmissionLink,
  SupplierVerificationRequest,
  SupplierCategory,
  SupplierCategoryRequest,
  SupplierProduct,
  SupplierProductInput,
  TemplateOverride,
  Post,
  SupplierGuide,
  BuyerService,
  PostInput,
  PostStatus,
  Verification,
} from "@/lib/types";
import type { CategoryKnowledgeAiJobRow, CategoryKnowledgeEventRow, CategoryKnowledgeVersionRow, DataStore } from "@/lib/db/types";
import type { SeoBrief, SeoBriefInput, SeoBriefRevision, SeoJob, SeoTopic, SeoTopicInput } from "@/lib/types";
import { isTestOnlyProduct, publicProductCategorySlug, productReviewApproved } from "@/lib/public/product-selection";

/** Bỏ các khoá undefined khỏi patch để không vô tình ghi đè mất dữ liệu cũ. */
function cleanPatch<T extends Record<string, unknown>>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Cột jsonb có thể về null/kiểu lạ; luôn trả mảng cờ để UI không phải phòng thủ. */
function normalizeSubmission(row: SupplierSubmission): SupplierSubmission {
  return { ...row, flags: Array.isArray(row.flags) ? row.flags : [], ai_review: row.ai_review ?? null };
}

function normalizeSubmissionItem(row: SupplierSubmissionItem): SupplierSubmissionItem {
  return { ...row, flags: Array.isArray(row.flags) ? row.flags : [], has_exif: row.has_exif ?? false };
}

let client: SupabaseClient | null = null;
let authClient: SupabaseClient | null = null;

export function supabaseUrl(): string | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  return url ? url.trim().replace(/\/+$/, "") : null;
}

/** Mã dự án (ref) lấy từ URL, ví dụ axvphurlpczysvzabgkm */
export function supabaseProjectRef(): string | null {
  const url = supabaseUrl();
  if (!url) return null;
  const m = /^https?:\/\/([a-z0-9-]+)\.supabase\.(co|in)$/i.exec(url);
  return m ? m[1] : null;
}

/**
 * Client dùng cho TRUY VẤN DỮ LIỆU (PostgREST).
 *
 * TUYỆT ĐỐI không gọi `auth.signIn*` trên client này: supabase-js gắn token của
 * phiên đăng nhập vào mọi request REST qua `fetchWithAuth` (xem
 * node_modules/@supabase/supabase-js: `this.fetch = fetchWithAuth(key, url,
 * this._getSessionToken.bind(this))`). Nếu có phiên, mọi truy vấn sẽ chạy dưới
 * danh nghĩa người dùng vừa đăng nhập — lúc đó mới thấy dữ liệu, còn ở worker
 * khác (không có phiên) lại quay về khoá gốc → RLS ẩn dữ liệu → bị đá về /login.
 * Phần xác thực dùng getSupabaseAuthClient().
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (client) return client;
  const url = supabaseUrl();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

/** Client riêng chỉ để xác thực (signIn, admin.createUser, admin.updateUserById…). */
export function getSupabaseAuthClient(): SupabaseClient | null {
  if (authClient) return authClient;
  const url = supabaseUrl();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  authClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return authClient;
}

/**
 * Vai trò ghi trong khoá Supabase đang cấu hình (`anon` hay `service_role`).
 * Khoá anon KHÔNG bỏ qua RLS → app sẽ không đọc/ghi được bảng bật RLS như app_users.
 */
export function supabaseKeyRole(): "service_role" | "anon" | "unknown" | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl() || !key) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(key.split(".")[1] ?? "", "base64url").toString("utf8"),
    ) as { role?: string };
    if (payload.role === "service_role") return "service_role";
    if (payload.role === "anon") return "anon";
    return "unknown";
  } catch {
    return "unknown";
  }
}

export function supabaseConfigured(): boolean {
  return getSupabaseClient() !== null;
}

/** Ẩn hash mật khẩu trước khi trả ra ngoài */
function toPublicUser(row: AppUserRecord): AppUser {
  const has_local_password = Boolean(row.password_hash);
  const { password_hash: _omit, ...rest } = row;
  void _omit;
  return {
    ...rest,
    signature_html: row.signature_html ?? null,
    phone: row.phone ?? null,
    // null = chưa đặt tay -> địa chỉ gửi tự sinh từ họ tên (lib/email/sender.ts)
    sender_email: row.sender_email ?? null,
    has_local_password,
  };
}

function must(): SupabaseClient {
  const c = getSupabaseClient();
  if (!c) throw new Error("Supabase chưa được cấu hình");
  return c;
}

function fail(op: string, error: { message: string } | null): never {
  throw new Error(`${op}: ${error?.message ?? "lỗi không xác định"}`);
}

// PostgREST can enforce a server row cap smaller than the requested page. Use a
// stable UUID keyset and read until an empty page, not until a short page.
// This avoids offset shifts under inserts/deletes, but separate requests are NOT
// a transaction snapshot: concurrent changes can still affect the result.
const READ_PAGE_SIZE = 500;
const ID_BATCH_SIZE = 80;
const PARALLEL_ID_BATCHES = 4;
type ReadError = { message: string; code?: string };
type PageResult = { data: unknown; error: ReadError | null };

/** A paginated remote read must not silently switch to a different local dataset. */
function failPagedRead(op: string, error: unknown): never {
  const detail = error && typeof error === "object" && "message" in error
    ? String(error.message) : String(error ?? "lỗi không xác định");
  const failure = new Error(`${op}: ${detail}`) as Error & { preventLocalFallback: true };
  failure.preventLocalFallback = true;
  throw failure;
}

async function readAllById<T extends { id: string }>(
  op: string,
  page: (after: string | null) => PromiseLike<PageResult>,
  allowMissingTable = false,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    let result: PageResult;
    try { result = await page(after); } catch (error) { failPagedRead(op, error); }
    const { data, error } = result;
    if (error) {
      if (allowMissingTable && after === null && (error.code === "42P01" || error.code === "PGRST205")) return [];
      failPagedRead(op, error);
    }
    if (!Array.isArray(data)) failPagedRead(op, "kết quả phân trang không hợp lệ");
    if (!data.length) return rows;
    for (const row of data as T[]) {
      if (typeof row?.id !== "string" || !row.id || (after !== null && row.id <= after)) {
        failPagedRead(op, "thứ tự phân trang không hợp lệ");
      }
      rows.push(row);
      after = row.id;
    }
  }
}

/** Bounded IN lists prevent oversized URLs; one failed batch fails the whole read. */
async function readByIds<T extends { id: string }>(
  op: string, table: string, column: string, ids: readonly string[],
): Promise<T[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += ID_BATCH_SIZE) chunks.push(unique.slice(i, i + ID_BATCH_SIZE));
  const rows: T[] = [];
  for (let i = 0; i < chunks.length; i += PARALLEL_ID_BATCHES) {
    const pages = await Promise.all(chunks.slice(i, i + PARALLEL_ID_BATCHES).map((chunk) =>
      readAllById<T>(op, (after) => {
        let query = must().from(table).select("*").in(column, chunk)
          .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
        if (after) query = query.gt("id", after);
        return query;
      })));
    for (const page of pages) rows.push(...page);
  }
  return rows;
}

function byName<T extends { id: string; name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, "vi") || a.id.localeCompare(b.id);
}
function mediaOrder(a: MediaAsset, b: MediaAsset): number {
  return a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
}
function newestFirst<T extends { id: string; created_at: string }>(a: T, b: T): number {
  return Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id);
}

/** Only this exact PostgREST schema-cache mismatch gets a single-price compatibility retry. */
function missingProductPriceRangeColumn(error: { code?: string; message: string } | null): boolean {
  return !!error && (error.code === "PGRST204" || /schema cache/i.test(error.message)) &&
    /['"]ref_price_max['"]/.test(error.message) && /supplier_products/.test(error.message);
}

function priceRangeMigrationRequired(): never {
  // Never silently discard an entered upper bound: the buyer could see a false single price.
  // Chi tiết kỹ thuật: PostgREST chưa có cột supplier_products.ref_price_max (migration
  // 20261017_product_reference_price_range.sql chưa áp dụng hoặc schema cache chưa cập nhật).
  throw new Error("Chưa lưu được giá đến. Báo người phụ trách kỹ thuật rồi thử lại.");
}

/** Same single-retry rule for the optional buyer display name column. */
function missingDisplayNameColumn(error: { code?: string; message: string } | null): boolean {
  return !!error && (error.code === "PGRST204" || /schema cache/i.test(error.message)) &&
    /['"]display_name['"]/.test(error.message) && /supplier_products/.test(error.message);
}

function displayNameMigrationRequired(): never {
  // Chi tiết kỹ thuật: PostgREST chưa có cột supplier_products.display_name (migration
  // 20261030_product_display_name.sql chưa áp dụng hoặc schema cache chưa cập nhật).
  throw new Error("Chưa lưu được tên hiển thị. Báo người phụ trách kỹ thuật rồi thử lại.");
}

/**
 * Phase 2: PostgREST chưa thấy một trong các cột từ khoá / giá mẫu / đóng gói.
 * Xử lý giống `ref_price_max`: chỉ bỏ qua khi giá trị đang rỗng, không bao giờ
 * âm thầm nuốt dữ liệu người dùng vừa nhập.
 */
function missingProductExtrasColumn(error: { code?: string; message: string } | null): boolean {
  if (!error || !(error.code === "PGRST204" || /schema cache/i.test(error.message))) return false;
  if (!/supplier_products/.test(error.message)) return false;
  return PRODUCT_EXTRAS_COLUMNS.some((column) => error.message.includes(`'${column}'`) ||
    error.message.includes(`"${column}"`) || error.message.includes(`.${column}`));
}

function productExtrasMigrationRequired(): never {
  // Chi tiết kỹ thuật: PostgREST chưa có cột keywords / sample_price_usd / package_* /
  // units_per_carton (migration 20261072_product_keywords_sample_price_packaging.sql
  // chưa áp dụng hoặc schema cache chưa cập nhật).
  throw new Error("Chưa lưu được từ khoá và đóng gói. Báo người phụ trách kỹ thuật rồi thử lại.");
}

/** Bỏ các cột Phase 2 đang rỗng; trả null khi không còn gì để bỏ. */
function withoutEmptyProductExtras<T extends Partial<Record<ProductExtrasColumn, unknown>>>(payload: T): T | null {
  const empty = PRODUCT_EXTRAS_COLUMNS.filter((column) => {
    const value = payload[column];
    if (value === undefined || value === null) return true;
    return Array.isArray(value) && value.length === 0;
  });
  if (!empty.length) return null;
  const rest = { ...payload };
  for (const column of empty) delete rest[column];
  return rest as T;
}

/** Bỏ cột tùy chọn khi nó đang rỗng, để cơ sở dữ liệu cũ vẫn lưu được phần còn lại. */
function withoutEmptyDisplayName<T extends { display_name?: string | null }>(payload: T): T | null {
  if (payload.display_name) return null;
  const { display_name: _empty, ...rest } = payload;
  void _empty;
  return rest as T;
}

/** public_page_ready is derived on read; never send it back to PostgREST. */
async function decorateCategoryReadiness(rows: Category[]): Promise<Category[]> {
  if (!rows.length) return rows;
  type ReadinessProduct = Pick<SupplierProduct, "id" | "supplier_id" | "name" | "category" | "spec" | "description" |
    "ready_for_buyer" | "supplier_review_status" | "supplier_originated" | "reviewed_category_slug">;
  type ReadinessSupplier = Pick<Supplier, "id" | "status" | "is_demo">;
  const [products, suppliers] = await Promise.all([
    readAllById<ReadinessProduct>("categoryReadiness:products", (after) => {
      let query = must().from("supplier_products").select("id, supplier_id, name, category, spec, description, ready_for_buyer, supplier_review_status, supplier_originated, reviewed_category_slug")
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    }),
    readAllById<ReadinessSupplier>("categoryReadiness:suppliers", (after) => {
      let query = must().from("suppliers").select("id, status, is_demo")
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    }),
  ]);
  const published = new Set(suppliers.filter((s) => s.status === "published" &&
    (!s.is_demo || process.env.VEXIM_SHOW_DEMO === "true")).map((s) => s.id));
  const demoIds = new Set(suppliers.filter((s) => s.is_demo && process.env.VEXIM_SHOW_DEMO === "true").map((s) => s.id));
  const readySlugs = new Set<string>();
  for (const p of products) {
    if (!published.has(p.supplier_id) || !productReviewApproved(p) || isTestOnlyProduct(p.name) ||
      !(p.ready_for_buyer || demoIds.has(p.supplier_id))) continue;
    const slug = publicProductCategorySlug(p, rows);
    if (slug) readySlugs.add(slug);
  }
  // Danh mục lớn hiển thị luôn sản phẩm của nhóm nhỏ, nên một nhóm nhỏ sẵn sàng thì nhóm lớn cũng vậy.
  const slugById = new Map(rows.map((c) => [c.id, c.slug]));
  for (const c of rows) {
    const parentSlug = c.parent_id ? slugById.get(c.parent_id) : undefined;
    if (parentSlug && readySlugs.has(c.slug)) readySlugs.add(parentSlug);
  }
  return rows.map((c) => ({ ...c, public_page_ready: readySlugs.has(c.slug) }));
}

export const supabaseStore: DataStore = {
  mode: "supabase",

  async listSuppliers() {
    const rows = await readAllById<Supplier>("listSuppliers", (after) => {
      let query = must().from("suppliers").select("*").order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort(byName);
  },
  async getSupplier(id) {
    const { data, error } = await must()
      .from("suppliers")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getSupplier", error);
    return (data as Supplier) ?? null;
  },
  async createSupplier(input: SupplierInput) {
    const { data, error } = await must()
      .from("suppliers")
      .insert(input)
      .select()
      .single();
    if (error) fail("createSupplier", error);
    return data as Supplier;
  },
  async updateSupplier(id, patch) {
    const { data, error } = await must()
      .from("suppliers")
      .update({ ...cleanPatch(patch), updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateSupplier", error);
    return data as Supplier;
  },
  async deleteSupplier(id) {
    const { error } = await must().from("suppliers").delete().eq("id", id);
    if (error) fail("deleteSupplier", error);
  },

  async listSupplierVerificationRequests(supplierId) {
    let query = must().from("supplier_verification_requests").select("*").order("requested_at", { ascending: false });
    if (supplierId) query = query.eq("supplier_id", supplierId);
    const { data, error } = await query;
    if (error) fail("listSupplierVerificationRequests", error);
    return (data ?? []) as SupplierVerificationRequest[];
  },
  async createSupplierVerificationRequest(supplierId, level) {
    const { data, error } = await must().from("supplier_verification_requests")
      .insert({ supplier_id: supplierId, target_level: level, status: "requested" }).select().single();
    if (error) fail("createSupplierVerificationRequest", error);
    return data as SupplierVerificationRequest;
  },
  async markSupplierVerificationRequestContacted(supplierId, level, input) {
    const { data, error } = await must().from("supplier_verification_requests")
      .update({ status: "contacted", contacted_at: new Date().toISOString(), contacted_by: input.staffId, contact_note: input.note })
      .eq("supplier_id", supplierId).eq("target_level", level).eq("status", "requested")
      .select().maybeSingle();
    if (error) fail("markSupplierVerificationRequestContacted", error);
    return (data ?? null) as SupplierVerificationRequest | null;
  },
  async listProducts() {
    const rows = await readAllById<SupplierProduct>("listProducts", (after) => {
      let query = must().from("supplier_products").select("*").order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort(byName);
  },
  async getProduct(id) {
    const { data, error } = await must()
      .from("supplier_products")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getProduct", error);
    return (data as SupplierProduct) ?? null;
  },
  async listProductsBySupplier(supplierId) {
    const rows = await readAllById<SupplierProduct>("listProductsBySupplier", (after) => {
      let query = must().from("supplier_products").select("*").eq("supplier_id", supplierId)
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort(byName);
  },
  async createProduct(input: SupplierProductInput) {
    const write = (payload: Partial<SupplierProductInput>) => must()
      .from("supplier_products").insert(payload).select().single();
    let result = await write(input);
    if (missingDisplayNameColumn(result.error)) {
      const legacy = withoutEmptyDisplayName(input);
      if (!legacy) displayNameMigrationRequired();
      result = await write(legacy);
    }
    if (missingProductPriceRangeColumn(result.error)) {
      if (input.ref_price_max != null) priceRangeMigrationRequired();
      // Old databases can still create a SINGLE-price product. Do not drop a real upper bound.
      const { ref_price_max: _missing, ...legacy } = input;
      void _missing;
      result = await write(legacy);
    }
    if (missingProductExtrasColumn(result.error)) {
      const legacy = withoutEmptyProductExtras(result.error ? (input as Record<string, unknown>) : {});
      if (!legacy) productExtrasMigrationRequired();
      result = await write(legacy as SupplierProductInput);
    }
    if (result.error) fail("createProduct", result.error);
    return result.data as SupplierProduct;
  },
  async updateProduct(id, patch) {
    const write = (payload: Partial<SupplierProductInput> & { updated_at: string }) => must()
      .from("supplier_products").update(payload).eq("id", id).select().single();
    const fields = { ...cleanPatch(patch), updated_at: new Date().toISOString() };
    let result = await write(fields);
    if (missingDisplayNameColumn(result.error)) {
      const legacy = withoutEmptyDisplayName(fields);
      if (!legacy) displayNameMigrationRequired();
      result = await write(legacy);
    }
    if (missingProductPriceRangeColumn(result.error)) {
      if (patch.ref_price_max != null) priceRangeMigrationRequired();
      // Retrying only a missing NULL preserves old single-price saves without weakening other gates.
      const { ref_price_max: _missing, ...legacy } = fields;
      void _missing;
      result = await write(legacy);
    }
    if (missingProductExtrasColumn(result.error)) {
      const legacy = withoutEmptyProductExtras(fields);
      if (!legacy) productExtrasMigrationRequired();
      result = await write(legacy);
    }
    if (result.error) fail("updateProduct", result.error);
    return result.data as SupplierProduct;
  },
  async deleteProduct(id) {
    const { error } = await must().from("supplier_products").delete().eq("id", id);
    if (error) fail("deleteProduct", error);
  },
  async updateSupplierProductIfState(id, supplierId, expected, patch) {
    let query = must().from("supplier_products")
      .update({ ...cleanPatch(patch), updated_at: new Date().toISOString() })
      .eq("id", id).eq("supplier_id", supplierId).eq("ready_for_buyer", expected.ready);
    query = expected.review === null
      ? query.is("supplier_review_status", null)
      : query.eq("supplier_review_status", expected.review);
    const { data, error } = await query.select().maybeSingle();
    if (error) fail("updateSupplierProductIfState", error);
    return (data as SupplierProduct | null) ?? null;
  },
  async deleteSupplierDraftProduct(id, supplierId) {
    const { data, error } = await must().rpc("delete_supplier_draft_product", {
      p_product_id: id, p_supplier_id: supplierId,
    });
    if (error) fail("deleteSupplierDraftProduct", error);
    if (data?.status === "deleted" && Array.isArray(data.paths))
      return { status: "deleted", paths: data.paths.filter((path: unknown): path is string => typeof path === "string") };
    if (data?.status === "not_deletable" || data?.status === "has_links") return { status: data.status };
    throw new Error("Kết quả xóa bản nháp không hợp lệ.");
  },

  async listUsers() {
    const cols =
      "id,email,name,role,auth_provider,password_hash,is_active,supplier_id,last_login_at,sender_email,created_at,updated_at";
    const res = await must().from("app_users").select(cols).order("email", { ascending: true });
    // Chưa chạy migration 20261012_user_sender_email.sql -> chưa có cột sender_email.
    // Không để trang đăng nhập/hồ sơ chết vì cột này: đọc lại không lấy cột đó, coi như null
    // (địa chỉ gửi khi đó vẫn tự sinh đúng, chỉ không lưu được bản đặt tay).
    if (res.error && /sender_email/.test(res.error.message)) {
      const retry = await must()
        .from("app_users")
        .select(cols.replace(",sender_email", ""))
        .order("email", { ascending: true });
      if (!retry.error) return ((retry.data ?? []) as unknown as AppUserRecord[]).map(toPublicUser);
    }
    if (res.error) fail("listUsers", res.error);
    return ((res.data ?? []) as unknown as AppUserRecord[]).map(toPublicUser);
  },
  async countUsers() {
    const { count, error } = await must()
      .from("app_users")
      .select("id", { count: "exact", head: true });
    if (error) fail("countUsers", error);
    return count ?? 0;
  },
  async countSupplierAccountsPending(supplierIds) {
    if (supplierIds && supplierIds.length === 0) return 0;
    // Kinh doanh: chỉ hồ sơ mình phụ trách.
    let query = must().from("suppliers").select("id", { count: "exact", head: true })
      .eq("onboarding_status", "pending").or("is_demo.is.null,is_demo.eq.false");
    if (supplierIds) query = query.in("id", [...supplierIds]);
    const { count, error } = await query;
    if (error) fail("countSupplierAccountsPending", error);
    return count ?? 0;
  },
  async countSupplierLoginsWithoutProfile() {
    const { count, error } = await must().from("app_users").select("id", { count: "exact", head: true })
      .eq("role", "supplier").eq("is_active", true).is("supplier_id", null);
    if (error) fail("countSupplierLoginsWithoutProfile", error);
    return count ?? 0;
  },
  async countProductsPendingReview(supplierIds) {
    if (supplierIds && supplierIds.length === 0) return 0;
    // Bảng thật là supplier_products. Trước đây truy vấn gõ "products" nên production
    // trả lỗi "relation does not exist"; layout bắt lỗi và trả 0, thành ra sản phẩm NCC
    // gửi lên không bao giờ hiện huy hiệu chờ duyệt dù email đã gửi.
    let query = must()
      .from("supplier_products")
      .select("id", { count: "exact", head: true })
      .eq("supplier_review_status", "pending");
    if (supplierIds) query = query.in("supplier_id", [...supplierIds]);
    const { count, error } = await query;
    if (error) fail("countProductsPendingReview", error);
    return count ?? 0;
  },
  async countReviewsAwaitingApproval(supplierIds) {
    if (supplierIds && supplierIds.length === 0) return 0;
    let query = must()
      .from("verifications").select("id", { count: "exact", head: true }).eq("status", "submitted");
    if (supplierIds) query = query.in("supplier_id", [...supplierIds]);
    const { count, error } = await query;
    if (error) fail("countReviewsAwaitingApproval", error);
    return count ?? 0;
  },
  async countSubmissionsPendingReview(supplierIds) {
    if (supplierIds && supplierIds.length === 0) return 0;
    let query = must()
      .from("supplier_submissions").select("id", { count: "exact", head: true }).eq("status", "pending_review");
    if (supplierIds) query = query.in("supplier_id", [...supplierIds]);
    const { count, error } = await query;
    // Bảng chưa có trên bản chưa chạy migration: không có việc gì để hiện, không làm hỏng badge khác.
    if (error) return 0;
    return count ?? 0;
  },
  async countCertificatesPendingReview(supplierIds) {
    if (supplierIds && supplierIds.length === 0) return 0;
    let query = must()
      .from("certificates").select("id", { count: "exact", head: true }).eq("review_status", "pending")
      // Giấy hết hạn không duyệt đăng được nên không tính là việc chờ duyệt (khớp trang /crm/certificates).
      .or(`valid_until.is.null,valid_until.gte.${new Date().toISOString().slice(0, 10)}`);
    if (supplierIds) query = query.in("supplier_id", [...supplierIds]);
    const { count, error } = await query;
    if (error) fail("countCertificatesPendingReview", error);
    return count ?? 0;
  },
  async getUser(id) {
    const { data, error } = await must()
      .from("app_users")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getUser", error);
    return (data as AppUserRecord) ?? null;
  },
  async getUserByEmail(email) {
    const { data, error } = await must()
      .from("app_users")
      .select("*")
      .ilike("email", email.trim())
      .maybeSingle();
    if (error) fail("getUserByEmail", error);
    return (data as AppUserRecord) ?? null;
  },
  async getUserBySupplierId(supplierId) {
    const { data, error } = await must()
      .from("app_users")
      .select("*")
      .eq("supplier_id", supplierId)
      .order("created_at", { ascending: true })
      .limit(1);
    if (error) fail("getUserBySupplierId", error);
    return ((data ?? [])[0] as AppUserRecord) ?? null;
  },
  async createUser(input: AppUserInput) {
    const { data, error } = await must()
      .from("app_users")
      .insert(input)
      .select()
      .single();
    if (error) fail("createUser", error);
    return data as AppUserRecord;
  },
  async updateUser(id, patch) {
    const { data, error } = await must()
      .from("app_users")
      .update({ ...cleanPatch(patch), updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateUser", error);
    return data as AppUserRecord;
  },
  async claimSupplierForUser(userId, supplierId) {
    const { data, error } = await must().from("app_users")
      .update({ supplier_id: supplierId, updated_at: new Date().toISOString() })
      .eq("id", userId).eq("role", "supplier").eq("is_active", true)
      .is("supplier_id", null).select("id");
    if (error) fail("claimSupplierForUser", error);
    return (data?.length ?? 0) === 1;
  },
  async deleteUser(id) {
    const { error } = await must().from("app_users").delete().eq("id", id);
    if (error) fail("deleteUser", error);
  },
  async touchUserLogin(id) {
    await must()
      .from("app_users")
      .update({ last_login_at: new Date().toISOString() })
      .eq("id", id);
  },

  async listSponsoredPushes({ surface, categorySlug, now }) {
    if (surface === "category" && !categorySlug) return [];
    // Only a missing table (42P01/PGRST205) on the first page is optional.
    return readAllById<SponsoredPush>("listSponsoredPushes", (after) => {
      let query = must().from("sponsored_pushes").select("*")
        .eq("surface", surface).eq("status", "approved")
        .lte("starts_at", now).gt("ends_at", now)
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (surface === "category") query = query.eq("category_slug", categorySlug!);
      if (after) query = query.gt("id", after);
      return query;
    }, true);
  },
  async listAllSponsoredPushes() {
    // Không nuốt lỗi: CRM phân biệt được "chưa bán" với "không đọc được".
    const rows = await readAllById<SponsoredPush>("listAllSponsoredPushes", (after) => {
      let query = must().from("sponsored_pushes").select("*").order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at) || a.id.localeCompare(b.id));
  },
  async listSponsoredPushesForSupplier(supplierId) {
    const rows = await readAllById<SponsoredPush>("listSponsoredPushesForSupplier", (after) => {
      let query = must().from("sponsored_pushes").select("*").eq("supplier_id", supplierId)
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  },
  async listSponsoredRequestsForSupplier(supplierId) {
    const rows = await readAllById<SponsoredRequest>("listSponsoredRequestsForSupplier", (after) => {
      let query = must().from("sponsored_requests").select("*").eq("supplier_id", supplierId)
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  },
  async listSponsoredRequests() {
    const rows = await readAllById<SponsoredRequest>("listSponsoredRequests", (after) => {
      let query = must().from("sponsored_requests").select("*").order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  },
  async countNewSponsoredRequests() {
    const { count, error } = await must().from("sponsored_requests").select("id", { count: "exact", head: true }).eq("status", "new");
    if (error) fail("countNewSponsoredRequests", error);
    if (count === null) throw new Error("countNewSponsoredRequests: missing count");
    return count;
  },
  async createSponsoredRequest(input) {
    const { data, error } = await must().from("sponsored_requests").insert(input).select().single();
    if (error?.code === "23505") throw new Error("SPONSORED_REQUEST_ALREADY_OPEN");
    if (error) fail("createSponsoredRequest", error);
    return data as SponsoredRequest;
  },
  async updateSponsoredRequestIfStatus(id, expected, status, userId) {
    const { data, error } = await must().from("sponsored_requests")
      .update({ status, updated_by: userId }).eq("id", id).eq("status", expected).select().maybeSingle();
    if (error) fail("updateSponsoredRequestIfStatus", error);
    return (data as SponsoredRequest | null) ?? null;
  },
  async createSponsoredPush(input) {
    const { data, error } = await must()
      .from("sponsored_pushes")
      .insert({ ...input, status: input.status ?? "draft" })
      .select()
      .single();
    if (error) fail("createSponsoredPush", error);
    return data as SponsoredPush;
  },
  async updateSponsoredPushIfStatus(id, expected, patch) {
    const { data, error } = await must()
      .from("sponsored_pushes")
      .update(cleanPatch(patch))
      .eq("id", id)
      .eq("status", expected)
      .select()
      .maybeSingle();
    if (error) fail("updateSponsoredPushIfStatus", error);
    return (data as SponsoredPush | null) ?? null;
  },
  async deleteSponsoredDraft(id) {
    const { data, error } = await must().from("sponsored_pushes").delete()
      .eq("id", id).eq("status", "draft").select("id").maybeSingle();
    if (error) fail("deleteSponsoredDraft", error);
    return data !== null;
  },
  async listSponsoredPushDaily(pushIds, sinceDay) {
    const unique = [...new Set(pushIds.filter(Boolean))];
    const chunks: string[][] = [];
    for (let i = 0; i < unique.length; i += ID_BATCH_SIZE) chunks.push(unique.slice(i, i + ID_BATCH_SIZE));
    const all: SponsoredPushDaily[] = [];
    for (let i = 0; i < chunks.length; i += PARALLEL_ID_BATCHES) {
      const parts = await Promise.all(chunks.slice(i, i + PARALLEL_ID_BATCHES).map(async (ids) => {
        const rows: SponsoredPushDaily[] = [];
        let cursor: SponsoredPushDaily | null = null;
        for (;;) {
          let query = must().from("sponsored_push_consented_daily").select("*").in("push_id", ids).gte("day", sinceDay)
            .order("push_id", { ascending: true }).order("day", { ascending: true })
            .order("event_type", { ascending: true }).limit(READ_PAGE_SIZE);
          if (cursor) {
            // Values come from UUID/date/enum database columns, not a URL or form.
            query = query.or(`push_id.gt.${cursor.push_id},and(push_id.eq.${cursor.push_id},day.gt.${cursor.day}),and(push_id.eq.${cursor.push_id},day.eq.${cursor.day},event_type.gt.${cursor.event_type})`);
          }
          let result: PageResult;
          try { result = await query; } catch (error) { failPagedRead("listSponsoredPushDaily", error); }
          const { data, error } = result;
          if (error) failPagedRead("listSponsoredPushDaily", error);
          if (!Array.isArray(data)) failPagedRead("listSponsoredPushDaily", "kết quả phân trang không hợp lệ");
          if (!data.length) return rows;
          for (const row of data as SponsoredPushDaily[]) {
            if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(row.push_id) ||
              !/^\d{4}-\d{2}-\d{2}$/.test(row.day) || !["click", "impression"].includes(row.event_type) ||
              (cursor && (row.push_id < cursor.push_id || (row.push_id === cursor.push_id &&
                (row.day < cursor.day || (row.day === cursor.day && row.event_type <= cursor.event_type)))))) {
              failPagedRead("listSponsoredPushDaily", "thứ tự phân trang không hợp lệ");
            }
            rows.push(row);
            cursor = row;
          }
        }
      }));
      for (const part of parts) all.push(...part);
    }
    return all;
  },
  async listMedia(ownerType: MediaOwnerType, ownerId: string) {
    const column =
      ownerType === "product" ? "product_id" :
      ownerType === "verification" ? "verification_id" :
      ownerType === "submission" ? "submission_id" :
      "supplier_id";
    const rows = await readAllById<MediaAsset>("listMedia", (after) => {
      let query = must().from("media_assets").select("*").eq("owner_type", ownerType).eq(column, ownerId)
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort(mediaOrder);
  },
  async listMediaForProducts(productIds) {
    return (await readByIds<MediaAsset>("listMediaForProducts", "media_assets", "product_id", productIds)).sort(mediaOrder);
  },
  async listMediaForSuppliers(supplierIds) {
    return (await readByIds<MediaAsset>("listMediaForSuppliers", "media_assets", "supplier_id", supplierIds)).sort(mediaOrder);
  },
  async getMedia(id) {
    const { data, error } = await must()
      .from("media_assets")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getMedia", error);
    return (data as MediaAsset) ?? null;
  },
  async getMediaByPath(storagePath) {
    const { data, error } = await must()
      .from("media_assets")
      .select("*")
      .or(`storage_path.eq.${storagePath},thumb_path.eq.${storagePath}`)
      .limit(1)
      .maybeSingle();
    if (error) fail("getMediaByPath", error);
    return (data as MediaAsset) ?? null;
  },
  async createMedia(input: MediaInput) {
    const { data, error } = await must()
      .from("media_assets")
      .insert(input)
      .select()
      .single();
    if (error) fail("createMedia", error);
    return data as MediaAsset;
  },
  async updateMedia(id, patch) {
    const { data, error } = await must()
      .from("media_assets")
      .update({ ...cleanPatch(patch), updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateMedia", error);
    return data as MediaAsset;
  },
  async deleteMedia(id) {
    const { error } = await must().from("media_assets").delete().eq("id", id);
    if (error) fail("deleteMedia", error);
  },
  async deleteSupplierProductMedia(productId, supplierId, userId, mediaId) {
    const { data, error } = await must().rpc("delete_supplier_product_media", {
      p_product_id: productId, p_supplier_id: supplierId, p_user_id: userId, p_media_id: mediaId,
    });
    if (error) fail("deleteSupplierProductMedia", error);
    if (data?.status === "deleted" && Array.isArray(data.paths) &&
        ["image", "catalogue", "certificate", "document", "video"].includes(data.kind))
      return { status: "deleted", kind: data.kind, paths: data.paths.filter((path: unknown): path is string => typeof path === "string") };
    if (["forbidden", "state_changed", "last_file", "has_links"].includes(data?.status)) return { status: data.status };
    throw new Error("Kết quả xóa tệp không hợp lệ.");
  },

  async listBuyers() {
    const { data, error } = await must()
      .from("buyers")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) fail("listBuyers", error);
    return (data ?? []) as Buyer[];
  },
  async getBuyer(id) {
    const { data, error } = await must()
      .from("buyers")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getBuyer", error);
    return (data as Buyer) ?? null;
  },
  async getBuyerByEmail(email) {
    const exact = email.trim().toLowerCase();
    if (!exact) return null;
    // ILIKE coi % và _ là ký tự đại diện: "a_b@x.com" sẽ khớp cả "axb@x.com" và gắn
    // RFQ vào hồ sơ của người mua khác. Escape để chỉ khớp đúng địa chỉ (không phân biệt hoa thường).
    const needle = exact.replace(/[\\%_]/g, (value) => "\\" + value);
    // buyers.email không có unique index: lấy bản mới nhất nếu dữ liệu cũ có trùng.
    const { data, error } = await must()
      .from("buyers")
      .select("*")
      .ilike("email", needle)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) fail("getBuyerByEmail", error);
    return (data as Buyer) ?? null;
  },
  async createBuyer(input: BuyerInput) {
    const { data, error } = await must()
      .from("buyers")
      .insert(input)
      .select()
      .single();
    if (error) fail("createBuyer", error);
    return data as Buyer;
  },
  async updateBuyer(id, patch) {
    const { data, error } = await must()
      .from("buyers")
      .update({ ...cleanPatch(patch), updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateBuyer", error);
    return data as Buyer;
  },
  async attachBuyerIfUnassigned(buyerId, supplierId) {
    // No read-then-write: a staff assignment (or another RFQ) must win if it landed first.
    const { data, error } = await must().from("buyers")
      .update({ supplier_id: supplierId, updated_at: new Date().toISOString() })
      .eq("id", buyerId).is("supplier_id", null).select("id").maybeSingle();
    if (error) fail("attachBuyerIfUnassigned", error);
    return !!data;
  },
  async deleteBuyer(id) {
    const { error } = await must().from("buyers").delete().eq("id", id);
    if (error) fail("deleteBuyer", error);
  },

  // ----- Tài khoản người mua -----
  async getBuyerUser(id) {
    const { data, error } = await must().from("buyer_users").select("*").eq("id", id).maybeSingle();
    if (error) fail("getBuyerUser", error);
    return (data as BuyerUser | null) ?? null;
  },
  async getBuyerUserByEmail(email) {
    const needle = email.trim().toLowerCase();
    if (!needle) return null;
    const { data, error } = await must()
      .from("buyer_users")
      .select("*")
      .eq("email", needle)
      .maybeSingle();
    if (error) fail("getBuyerUserByEmail", error);
    return (data as BuyerUser | null) ?? null;
  },
  async createBuyerUser(input) {
    const { data, error } = await must()
      .from("buyer_users")
      .insert({
        email: input.email.trim().toLowerCase(),
        company_name: input.company_name ?? null,
        verified_at: input.verified_at ?? null,
        marketing_opt_in: input.marketing_opt_in ?? false,
        ...(input.introductions ? { introductions: input.introductions } : {}),
        saved: input.saved ?? { products: [], comparisons: [] },
        last_seen_at: input.last_seen_at ?? null,
      })
      .select()
      .single();
    if (error) fail("createBuyerUser", error);
    return data as BuyerUser;
  },
  async updateBuyerUser(id, patch) {
    const body: Record<string, unknown> = {};
    if (patch.company_name !== undefined) body.company_name = patch.company_name;
    if (patch.verified_at !== undefined) body.verified_at = patch.verified_at;
    if (patch.marketing_opt_in !== undefined) body.marketing_opt_in = patch.marketing_opt_in;
    if (patch.introductions !== undefined) body.introductions = patch.introductions;
    if (patch.last_seen_at !== undefined) body.last_seen_at = patch.last_seen_at;
    if (patch.saved !== undefined) body.saved = patch.saved satisfies BuyerSavedList;
    const { data, error } = await must()
      .from("buyer_users")
      .update(body)
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateBuyerUser", error);
    return data as BuyerUser;
  },
  async setBuyerSavedProduct(accountId, product, saved) {
    const { error } = await must().rpc("set_buyer_saved_product", { p_account_id: accountId, p_product: product, p_saved: saved });
    if (error) fail("setBuyerSavedProduct", error);
  },
  async listBuyerRfqsByEmail(email) {
    // Escape ILIKE metacharacters: verified emails containing % or _ must match literally.
    const needle = email.trim().toLowerCase().replace(/[\\%_]/g, (value) => "\\" + value);
    const { data: buyers, error: buyerError } = await must().from("buyers").select("id").ilike("email", needle);
    if (buyerError) fail("listBuyerRfqsByEmail.buyers", buyerError);
    if (!buyers?.length) return [];
    const { data, error } = await must().from("rfqs").select("*").in("buyer_id", buyers.map((b) => b.id)).order("created_at", { ascending: false });
    if (error) fail("listBuyerRfqsByEmail", error);
    return (data ?? []) as Rfq[];
  },
  async deleteBuyerUser(id) {
    // Token đăng nhập của email đó không còn lý do tồn tại.
    const { data } = await must().from("buyer_users").select("email").eq("id", id).maybeSingle();
    const email = (data as { email?: string } | null)?.email;
    if (email) await this.deleteBuyerSignInTokens(email);
    const { error } = await must().from("buyer_users").delete().eq("id", id);
    if (error) fail("deleteBuyerUser", error);
  },
  async createBuyerSignInToken(input) {
    const email = input.email.trim().toLowerCase();
    // Mỗi email một thư còn sống: xin lại thì thư cũ chết ngay.
    await this.deleteBuyerSignInTokens(email);
    const { data, error } = await must()
      .from("buyer_sign_in_tokens")
      .insert({
        email,
        link_hash: input.link_hash,
        code_hash: input.code_hash,
        expires_at: input.expires_at,
      })
      .select()
      .single();
    if (error) fail("createBuyerSignInToken", error);
    return data as BuyerSignInToken;
  },
  async findBuyerSignInToken(email) {
    const needle = email.trim().toLowerCase();
    if (!needle) return null;
    const { data, error } = await must()
      .from("buyer_sign_in_tokens")
      .select("*")
      .eq("email", needle)
      .is("consumed_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) fail("findBuyerSignInToken", error);
    return (data as BuyerSignInToken | null) ?? null;
  },
  async getBuyerSignInTokenByLinkHash(linkHash) {
    if (!linkHash) return null;
    const { data, error } = await must()
      .from("buyer_sign_in_tokens")
      .select("*")
      .eq("link_hash", linkHash)
      .maybeSingle();
    if (error) fail("getBuyerSignInTokenByLinkHash", error);
    return (data as BuyerSignInToken | null) ?? null;
  },
  async consumeBuyerSignInToken(id) {
    // `.is("consumed_at", null)` là điều kiện nguyên tử: hai lời gọi song song,
    // chỉ một cái nhận được dòng và trả về mảng khác rỗng.
    const { data, error } = await must()
      .from("buyer_sign_in_tokens")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", id)
      .is("consumed_at", null)
      .select("id");
    if (error) fail("consumeBuyerSignInToken", error);
    return Array.isArray(data) && data.length > 0;
  },
  async bumpBuyerSignInAttempts(id) {
    const { data, error } = await must()
      .from("buyer_sign_in_tokens")
      .select("attempts")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("bumpBuyerSignInAttempts", error);
    const current = Number((data as { attempts?: number } | null)?.attempts ?? 0);
    const next = current + 1;
    const { error: updError } = await must()
      .from("buyer_sign_in_tokens")
      .update({ attempts: next })
      .eq("id", id);
    if (updError) fail("bumpBuyerSignInAttempts", updError);
    return next;
  },
  async deleteBuyerSignInTokens(email) {
    const needle = email.trim().toLowerCase();
    if (!needle) return;
    const { error } = await must().from("buyer_sign_in_tokens").delete().eq("email", needle);
    if (error) fail("deleteBuyerSignInTokens", error);
  },

  async listProspects() {
    const { data, error } = await must()
      .from("prospects")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) fail("listProspects", error);
    return (data ?? []) as Prospect[];
  },
  async getProspect(id) {
    const { data, error } = await must()
      .from("prospects")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getProspect", error);
    return (data as Prospect) ?? null;
  },
  async createProspect(input: ProspectInput) {
    const { data, error } = await must()
      .from("prospects")
      .insert(input)
      .select()
      .single();
    if (error) fail("createProspect", error);
    return data as Prospect;
  },
  async createProspects(inputs: ProspectInput[]) {
    if (!inputs.length) return [];
    const { data, error } = await must()
      .from("prospects")
      .insert(inputs)
      .select();
    if (error) fail("createProspects", error);
    return (data ?? []) as Prospect[];
  },
  async updateProspect(id, patch) {
    const { data, error } = await must()
      .from("prospects")
      .update({ ...cleanPatch(patch), updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateProspect", error);
    return data as Prospect;
  },
  async deleteProspect(id) {
    const { error } = await must().from("prospects").delete().eq("id", id);
    if (error) fail("deleteProspect", error);
  },
  async listProspectActivities(prospectId) {
    const { data, error } = await must()
      .from("prospect_activities")
      .select("*")
      .eq("prospect_id", prospectId)
      .order("created_at", { ascending: false });
    if (error) fail("listProspectActivities", error);
    return (data ?? []) as ProspectActivity[];
  },
  async addProspectActivity(input: {
    prospect_id: string;
    channel: ProspectActivityChannel;
    summary: string;
    created_by?: string | null;
  }) {
    const { data, error } = await must()
      .from("prospect_activities")
      .insert(input)
      .select()
      .single();
    if (error) fail("addProspectActivity", error);
    return data as ProspectActivity;
  },
  async addProspectActivities(inputs) {
    if (!inputs.length) return [];
    const { data, error } = await must()
      .from("prospect_activities")
      .insert(inputs)
      .select();
    if (error) fail("addProspectActivities", error);
    return (data ?? []) as ProspectActivity[];
  },

  async listActivities(buyerId) {
    let q = must().from("buyer_activities").select("*");
    if (buyerId) q = q.eq("buyer_id", buyerId);
    const { data, error } = await q.order("created_at", { ascending: false });
    if (error) fail("listActivities", error);
    return (data ?? []) as Activity[];
  },
  async addActivity(input) {
    const { data, error } = await must()
      .from("buyer_activities")
      .insert(input)
      .select()
      .single();
    if (error) fail("addActivity", error);
    return data as Activity;
  },

  async listMessages(limit = 200) {
    const { data, error } = await must()
      .from("email_messages")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) fail("listMessages", error);
    return (data ?? []) as EmailMessage[];
  },
  async listMailBlockedSenders() {
    const { data, error } = await must().from("mail_blocked_senders").select("*").order("blocked_at", { ascending: false });
    if (error) fail("listMailBlockedSenders", error);
    return (data ?? []) as MailBlockedSender[];
  },
  async blockMailSender(input) {
    const { data, error } = await must().from("mail_blocked_senders")
      .upsert({ pattern: input.pattern, sample_from: input.sampleFrom, blocked_by: input.staffId }, { onConflict: "pattern", ignoreDuplicates: true })
      .select().maybeSingle();
    if (error) fail("blockMailSender", error);
    if (data) return data as MailBlockedSender;
    const existing = await must().from("mail_blocked_senders").select("*").eq("pattern", input.pattern).single();
    if (existing.error) fail("blockMailSender", existing.error);
    return existing.data as MailBlockedSender;
  },
  async unblockMailSender(pattern) {
    const { data, error } = await must().from("mail_blocked_senders").delete().eq("pattern", pattern).select("pattern");
    if (error) fail("unblockMailSender", error);
    return (data ?? []).length > 0;
  },
  async listMessagesOfKind(kind) {
    const { data, error } = await must()
      .from("email_messages")
      .select("*")
      .eq("kind", kind)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) fail("listMessagesOfKind", error);
    return (data ?? []) as EmailMessage[];
  },
  async listMessagesForRfq(rfqId) {
    const { data, error } = await must()
      .from("email_messages")
      .select("*")
      .eq("rfq_id", rfqId)
      .order("created_at", { ascending: false });
    if (error) fail("listMessagesForRfq", error);
    return (data ?? []) as EmailMessage[];
  },
  async findChatConversation(buyerEmail, supplierId, rfqId) {
    const query = must().from("chat_conversations").select("*")
      .eq("buyer_email", buyerEmail.trim().toLowerCase()).eq("supplier_id", supplierId);
    const { data, error } = await (rfqId ? query.eq("rfq_id", rfqId) : query.is("rfq_id", null)).maybeSingle();
    if (error) fail("findChatConversation", error);
    return (data ?? null) as ChatConversation | null;
  },
  async getChatConversation(id) {
    const { data, error } = await must().from("chat_conversations").select("*").eq("id", id).maybeSingle();
    if (error) fail("getChatConversation", error);
    return (data ?? null) as ChatConversation | null;
  },
  async createChatConversation(input) {
    const { rfq_id: rfqId, ...rest } = input;
    const row = { ...rest, buyer_email: input.buyer_email.trim().toLowerCase(), rfq_id: rfqId ?? null };
    // Một cặp người mua + nhà cung cấp có một cuộc chung và một cuộc riêng cho mỗi RFQ chung (hai chỉ
    // mục duy nhất có điều kiện, migration 20270108). Bấm hai lần cùng lúc thì lần sau đọc lại cuộc đã có.
    const { data, error } = await must().from("chat_conversations").insert(row).select("*").maybeSingle();
    if (error && error.code !== "23505") fail("createChatConversation", error);
    if (data) return data as ChatConversation;
    const existing = await this.findChatConversation(row.buyer_email, row.supplier_id, rfqId);
    if (!existing) throw new Error("createChatConversation: conversation not found after upsert");
    return existing;
  },
  async updateChatConversation(id, patch) {
    const { error } = await must().from("chat_conversations").update(patch).eq("id", id);
    if (error) fail("updateChatConversation", error);
  },
  async listChatConversations(filter) {
    let query = must().from("chat_conversations").select("*");
    if (filter.buyerEmail) query = query.eq("buyer_email", filter.buyerEmail.trim().toLowerCase());
    if (filter.supplierId) query = query.eq("supplier_id", filter.supplierId);
    const { data, error } = await query.order("last_message_at", { ascending: false, nullsFirst: false }).limit(filter.limit ?? 200);
    if (error) fail("listChatConversations", error);
    return (data ?? []) as ChatConversation[];
  },
  async listChatMessages(conversationId, limit = 500, after) {
    let query = must().from("chat_messages").select("*").eq("conversation_id", conversationId);
    if (after) query = query.gt("created_at", after);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
    if (error) fail("listChatMessages", error);
    return ((data ?? []) as ChatMessage[]).reverse();
  },
  async addChatMessage(input) {
    const { data, error } = await must().from("chat_messages").insert(input).select("*").single();
    if (!error) return data as ChatMessage;
    // Cột bản dịch chưa có (chưa chạy migration 20270101_chat_translation): lưu tin gốc, không làm hỏng chat.
    if ("translation" in input && /translation|body_lang|PGRST204|42703/i.test(`${error.code} ${error.message}`)) {
      const { body_lang: _lang, translation: _text, translation_lang: _to, ...plain } = input;
      const retry = await must().from("chat_messages").insert(plain).select("*").single();
      if (retry.error) fail("addChatMessage", retry.error);
      return retry.data as ChatMessage;
    }
    fail("addChatMessage", error);
  },
  async createChatAttachment(input) {
    const { data, error } = await must().from("chat_attachments").insert(input).select("*").single();
    if (error) fail("createChatAttachment", error);
    return data as ChatAttachment;
  },
  async getChatAttachment(id) {
    const { data, error } = await must().from("chat_attachments").select("*").eq("id", id).maybeSingle();
    if (error) fail("getChatAttachment", error);
    return (data ?? null) as ChatAttachment | null;
  },
  async updateChatAttachment(id, patch) {
    const { error } = await must().from("chat_attachments").update(patch).eq("id", id);
    if (error) fail("updateChatAttachment", error);
  },
  async deleteChatAttachment(id) {
    const { error } = await must().from("chat_attachments").delete().eq("id", id);
    if (error) fail("deleteChatAttachment", error);
  },
  async findReadyChatAttachment(uploaderKey, sha256, sizeBytes) {
    const { data, error } = await must().from("chat_attachments").select("*")
      .eq("uploader_key", uploaderKey).eq("sha256", sha256).eq("size_bytes", sizeBytes).eq("status", "ready")
      .order("created_at", { ascending: false }).limit(1);
    if (error) fail("findReadyChatAttachment", error);
    return ((data ?? [])[0] ?? null) as ChatAttachment | null;
  },
  async listChatAttachmentsForMessages(messageIds) {
    const ids = [...new Set(messageIds.filter(Boolean))];
    if (!ids.length) return [];
    const { data, error } = await must().from("chat_attachments").select("*").in("message_id", ids).order("created_at", { ascending: true });
    if (error) fail("listChatAttachmentsForMessages", error);
    return (data ?? []) as ChatAttachment[];
  },
  async listChatAttachmentUsage(uploaderKey) {
    const { data, error } = await must().from("chat_attachments").select("storage_key,size_bytes")
      .eq("uploader_key", uploaderKey).in("status", ["pending", "ready"]).limit(20000);
    if (error) fail("listChatAttachmentUsage", error);
    return (data ?? []) as Array<Pick<ChatAttachment, "storage_key" | "size_bytes">>;
  },
  async countChatAttachmentsSince(uploaderKey, sinceIso) {
    const { count, error } = await must().from("chat_attachments").select("id", { count: "exact", head: true })
      .eq("uploader_key", uploaderKey).gte("created_at", sinceIso);
    if (error) fail("countChatAttachmentsSince", error);
    return count ?? 0;
  },
  async linkChatAttachments(input) {
    if (!input.ids.length) return 0;
    const { data, error } = await must().from("chat_attachments")
      .update({ message_id: input.messageId, expires_at: input.expiresAt })
      .in("id", input.ids).eq("conversation_id", input.conversationId).eq("uploader_key", input.uploaderKey)
      .eq("status", "ready").is("message_id", null).select("id");
    if (error) fail("linkChatAttachments", error);
    return (data ?? []).length;
  },
  async listChatAttachmentsToClean(input) {
    const [unsent, expired] = await Promise.all([
      must().from("chat_attachments").select("*").is("message_id", null).in("status", ["pending", "ready"])
        .lt("created_at", input.unsentBefore).order("created_at", { ascending: true }).limit(input.limit),
      must().from("chat_attachments").select("*").eq("status", "ready").not("message_id", "is", null)
        .lt("expires_at", input.now).order("expires_at", { ascending: true }).limit(input.limit),
    ]);
    if (unsent.error) fail("listChatAttachmentsToClean", unsent.error);
    if (expired.error) fail("listChatAttachmentsToClean", expired.error);
    return { unsent: (unsent.data ?? []) as ChatAttachment[], expired: (expired.data ?? []) as ChatAttachment[] };
  },
  async countChatAttachmentRefs(storageKey, excludeIds) {
    let query = must().from("chat_attachments").select("id", { count: "exact", head: true })
      .eq("storage_key", storageKey).in("status", ["pending", "ready"]);
    if (excludeIds.length) query = query.not("id", "in", `(${excludeIds.join(",")})`);
    const { count, error } = await query;
    if (error) fail("countChatAttachmentRefs", error);
    return count ?? 0;
  },
  async getSupportConversationByBuyer(buyerEmail) {
    const { data, error } = await must().from("support_conversations").select("*")
      .eq("buyer_email", buyerEmail.trim().toLowerCase()).maybeSingle();
    if (error) fail("getSupportConversationByBuyer", error);
    return (data ?? null) as SupportConversation | null;
  },
  async getSupportConversation(id) {
    const { data, error } = await must().from("support_conversations").select("*").eq("id", id).maybeSingle();
    if (error) fail("getSupportConversation", error);
    return (data ?? null) as SupportConversation | null;
  },
  async createSupportConversation(buyerEmail) {
    const email = buyerEmail.trim().toLowerCase();
    // Mỗi người mua một cuộc; gửi hai tin đầu cùng lúc thì lần sau đọc lại cuộc đã có.
    const { data, error } = await must().from("support_conversations")
      .upsert({ buyer_email: email }, { onConflict: "buyer_email", ignoreDuplicates: true }).select("*").maybeSingle();
    if (error) fail("createSupportConversation", error);
    if (data) return data as SupportConversation;
    const existing = await this.getSupportConversationByBuyer(email);
    if (!existing) throw new Error("createSupportConversation: conversation not found after upsert");
    return existing;
  },
  async updateSupportConversation(id, patch) {
    const { error } = await must().from("support_conversations").update(patch).eq("id", id);
    if (error) fail("updateSupportConversation", error);
  },
  async listSupportConversations(filter = {}) {
    let query = must().from("support_conversations").select("*").not("last_message_at", "is", null);
    if (filter.assignedTo === null) query = query.is("assigned_to", null);
    else if (filter.assignedTo) query = query.eq("assigned_to", filter.assignedTo);
    const { data, error } = await query.order("last_message_at", { ascending: false }).limit(filter.limit ?? 200);
    if (error) fail("listSupportConversations", error);
    return (data ?? []) as SupportConversation[];
  },
  async listSupportMessages(conversationId, limit = 500, after) {
    let query = must().from("support_messages").select("*").eq("conversation_id", conversationId);
    if (after) query = query.gt("created_at", after);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
    if (error) fail("listSupportMessages", error);
    return ((data ?? []) as SupportMessage[]).reverse();
  },
  async claimChatNotification(table, id, column, expected, next) {
    let query = must().from(table).update({ [column]: next }).eq("id", id);
    query = expected === null ? query.is(column, null) : query.eq(column, expected);
    const { data, error } = await query.select("id");
    if (error) fail("claimChatNotification", error);
    return (data ?? []).length === 1;
  },
  async touchChatPresence(key, at) {
    const { error } = await must().from("chat_presence").upsert({ key, last_seen_at: at }, { onConflict: "key" });
    if (error) fail("touchChatPresence", error);
  },
  async getChatPresence(keys) {
    if (!keys.length) return {};
    const { data, error } = await must().from("chat_presence").select("key,last_seen_at").in("key", keys.slice(0, 500));
    if (error) fail("getChatPresence", error);
    return Object.fromEntries(((data ?? []) as { key: string; last_seen_at: string }[]).map((r) => [r.key, r.last_seen_at]));
  },
  async addSupportMessage(input) {
    const { data, error } = await must().from("support_messages").insert(input).select("*").single();
    if (error) fail("addSupportMessage", error);
    return data as SupportMessage;
  },
  async listSupplierServiceRequests(filter = {}) {
    let query = must().from("supplier_service_requests").select("*");
    if (filter.supplierId) query = query.eq("supplier_id", filter.supplierId);
    if (filter.status) query = query.eq("status", filter.status);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(filter.limit ?? 200);
    if (error) fail("listSupplierServiceRequests", error);
    return (data ?? []) as SupplierServiceRequest[];
  },
  async addSupplierServiceRequest(input) {
    const { data, error } = await must().from("supplier_service_requests").insert(input).select("*").single();
    if (error) fail("addSupplierServiceRequest", error);
    return data as SupplierServiceRequest;
  },
  async updateSupplierServiceRequest(id, patch) {
    const { data, error } = await must().from("supplier_service_requests")
      .update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select("*").maybeSingle();
    if (error) fail("updateSupplierServiceRequest", error);
    return (data ?? null) as SupplierServiceRequest | null;
  },
  async listMessagesForThreads(threadIds) {
    const ids = [...new Set(threadIds)].filter(Boolean);
    if (!ids.length) return [];
    const all: EmailMessage[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await must()
        .from("email_messages")
        .select("*")
        .in("thread_id", ids.slice(i, i + 100))
        .order("created_at", { ascending: false });
      if (error) fail("listMessagesForThreads", error);
      all.push(...((data ?? []) as EmailMessage[]));
    }
    return all.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async getMessage(id) {
    const { data, error } = await must()
      .from("email_messages")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getMessage", error);
    return (data as EmailMessage) ?? null;
  },
  async addMessage(input) {
    const { data, error } = await must()
      .from("email_messages")
      .insert(input)
      .select()
      .single();
    if (error) fail("addMessage", error);
    return data as EmailMessage;
  },
  async updateMessage(id, patch) {
    const { data, error } = await must()
      .from("email_messages")
      .update(cleanPatch(patch))
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateMessage", error);
    return data as EmailMessage;
  },
  async deleteMessage(id) {
    const { error } = await must().from("email_messages").delete().eq("id", id);
    if (error) fail("deleteMessage", error);
  },

  /* ----------------------- ghi đè nội dung template ----------------------- */
  async listTemplateOverrides() {
    try {
      const { data, error } = await must().from("email_template_overrides").select("*");
      if (error) fail("listTemplateOverrides", error);
      return (data ?? []) as TemplateOverride[];
    } catch {
      // Chưa tạo bảng trên Supabase => dùng nội dung mặc định, không chặn gửi thư
      return [];
    }
  },
  async saveTemplateOverride(o) {
    const { error } = await must()
      .from("email_template_overrides")
      .upsert({ ...o, updated_at: new Date().toISOString() }, { onConflict: "stage,dir" });
    if (error) fail("saveTemplateOverride", error);
  },
  async clearTemplateOverride(stage, dir) {
    const { error } = await must()
      .from("email_template_overrides")
      .delete()
      .eq("stage", stage)
      .eq("dir", dir);
    if (error) fail("clearTemplateOverride", error);
  },
  async listProspectOutreachTemplateOverrides() {
    try {
      const { data, error } = await must().from("prospect_outreach_templates").select("*");
      if (error) fail("listProspectOutreachTemplateOverrides", error);
      return (data ?? []) as ProspectOutreachTemplate[];
    } catch {
      return [];
    }
  },
  async saveProspectOutreachTemplateOverride(input) {
    const { error } = await must()
      .from("prospect_outreach_templates")
      .upsert({ ...input, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) fail("saveProspectOutreachTemplateOverride", error);
  },
  async clearProspectOutreachTemplateOverride(id) {
    const { error } = await must().from("prospect_outreach_templates").delete().eq("id", id);
    if (error) fail("clearProspectOutreachTemplateOverride", error);
  },

  /* ----------------------- tệp đính kèm email (metadata) ----------------------- */
  async createAttachment(input) {
    const { data, error } = await must()
      .from("email_attachments")
      .insert(input)
      .select()
      .single();
    if (error) fail("createAttachment", error);
    return data as EmailAttachment;
  },
  async getAttachment(id) {
    const { data, error } = await must()
      .from("email_attachments")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getAttachment", error);
    return (data as EmailAttachment) ?? null;
  },
  async listAttachments(ids) {
    if (!ids.length) return [];
    const { data, error } = await must().from("email_attachments").select("*").in("id", ids);
    if (error) fail("listAttachments", error);
    return (data ?? []) as EmailAttachment[];
  },
  async listAttachmentsForMessage(messageId) {
    const { data, error } = await must()
      .from("email_attachments")
      .select("*")
      .eq("message_id", messageId)
      .neq("status", "deleted")
      .order("created_at", { ascending: true });
    if (error) fail("listAttachmentsForMessage", error);
    return (data ?? []) as EmailAttachment[];
  },
  async listOrphanAttachments(olderThanISO) {
    const { data, error } = await must()
      .from("email_attachments")
      .select("*")
      .is("message_id", null)
      .neq("status", "deleted")
      .lt("created_at", olderThanISO)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) fail("listOrphanAttachments", error);
    return (data ?? []) as EmailAttachment[];
  },
  async updateAttachment(id, patch) {
    const { data, error } = await must()
      .from("email_attachments")
      .update(cleanPatch(patch))
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateAttachment", error);
    return data as EmailAttachment;
  },
  async deleteAttachment(id) {
    const { error } = await must().from("email_attachments").delete().eq("id", id);
    if (error) fail("deleteAttachment", error);
  },

  /* ----------------------------- bài viết blog ----------------------------- */
  async listPosts(options?: { status?: PostStatus }) {
    let query = must().from("posts").select("*").order("published_at", { ascending: false, nullsFirst: false });
    if (options?.status) query = query.eq("status", options.status);
    const { data, error } = await query;
    if (error) fail("listPosts", error);
    return (data ?? []) as Post[];
  },
  async getPost(id) {
    const { data, error } = await must().from("posts").select("*").eq("id", id).maybeSingle();
    if (error) fail("getPost", error);
    return (data as Post | null) ?? null;
  },
  async getPostBySlug(slug, options) {
    let query = must().from("posts").select("*").eq("slug", slug);
    if (options?.publishedOnly) query = query.eq("status", "published");
    const { data, error } = await query.maybeSingle();
    if (error) fail("getPostBySlug", error);
    return (data as Post | null) ?? null;
  },
  async createPost(input) {
    const { data, error } = await must().from("posts").insert(input).select("*").single();
    if (error) {
      // Chỉ coi là trùng thao tác khi đúng chỉ mục khóa AI; trùng slug vẫn báo lỗi thường.
      if (error.code === "23505" && String(error.message ?? "").includes("uq_posts_ai_operation_key")) {
        const dup = new Error("duplicate_operation");
        dup.name = "DuplicateOperationError";
        throw dup;
      }
      fail("createPost", error);
    }
    return data as Post;
  },
  async claimPostForAi(id, from, aiReviewPatch) {
    const { data: current, error: readError } = await must().from("posts").select("*").eq("id", id).maybeSingle();
    if (readError) fail("claimPostForAi", readError);
    if (!current) return null;
    const row = current as Post;
    const state = String((row.ai_review ?? {}).state ?? "none");
    if (!from.includes(state)) return null;
    // Cập nhật có điều kiện: chỉ thành công khi trạng thái AI vẫn như lúc đọc.
    const { data, error } = await must()
      .from("posts")
      .update({ ai_review: { ...(row.ai_review ?? {}), ...aiReviewPatch }, updated_at: new Date().toISOString() })
      .eq("id", id)
      .filter("ai_review->>state", state === "none" ? "is" : "eq", state === "none" ? null : state)
      .select("*")
      .maybeSingle();
    if (error) fail("claimPostForAi", error);
    return (data as Post | null) ?? null;
  },
  async updatePost(id, patch) {
    const { data, error } = await must()
      .from("posts")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .single();
    if (error) fail("updatePost", error);
    return data as Post;
  },
  async deletePost(id) {
    const { error } = await must().from("posts").delete().eq("id", id);
    if (error) fail("deletePost", error);
  },

  /* ------------------------------ Content Studio ----------------------------- */
  async getStudioSettings() {
    const { data, error } = await must().from("seo_agent_settings").select("*").eq("id", "default").maybeSingle();
    if (error) fail("getStudioSettings", error);
    return (data as SeoAgentSettings | null) ?? null;
  },
  async saveStudioSettings(patch, actor) {
    const { data, error } = await must()
      .from("seo_agent_settings")
      .upsert({ ...patch, id: "default", updated_at: new Date().toISOString(), updated_by: actor }, { onConflict: "id" })
      .select("*")
      .single();
    if (error) fail("saveStudioSettings", error);
    return data as SeoAgentSettings;
  },
  async listAiUsage(options) {
    let query = must().from("ai_usage_log").select("*").order("created_at", { ascending: false }).limit(options?.limit ?? 200);
    if (options?.since) query = query.gte("created_at", options.since);
    const { data, error } = await query;
    if (error) fail("listAiUsage", error);
    return (data ?? []) as AiUsageLog[];
  },
  async reserveAiBudget(input) {
    const { data, error } = await must().rpc("ai_budget_reserve", {
      p_feature: input.feature,
      p_model: input.model,
      p_estimate: input.estimateUsd,
      p_limit: input.limitUsd,
      p_month_start: input.monthStart,
      p_post_id: input.postId,
      p_actor: input.actorName,
      p_price_version: input.priceVersion,
      p_prompt_version: input.promptVersion,
    });
    if (error) fail("reserveAiBudget", error);
    const result = (data ?? {}) as { ok?: boolean; id?: string; spent?: number };
    const spentUsd = Number(result.spent ?? 0);
    if (result.ok && result.id) return { ok: true, id: String(result.id), spentUsd };
    return { ok: false, spentUsd };
  },
  async settleAiUsage(id, patch) {
    const { error } = await must()
      .from("ai_usage_log")
      .update({
        status: patch.status,
        error_code: patch.errorCode ?? null,
        input_tokens: patch.inputTokens ?? null,
        output_tokens: patch.outputTokens ?? null,
        cost_usd: patch.costUsd ?? null,
        reserved_usd: null,
        duration_ms: patch.durationMs ?? null,
      })
      .eq("id", id);
    if (error) fail("settleAiUsage", error);
  },
  async recordBlockedAiUsage(input) {
    const { error } = await must().from("ai_usage_log").insert({
      feature: input.feature,
      model: input.model,
      status: "blocked",
      error_code: input.errorCode,
      post_id: input.postId,
      actor_name: input.actorName,
      price_version: input.priceVersion,
      prompt_version: input.promptVersion,
    });
    if (error) fail("recordBlockedAiUsage", error);
  },
  async listSeoTopics() {
    const { data, error } = await must().from("seo_topics").select("*").order("created_at", { ascending: false }).limit(2000);
    if (error) fail("listSeoTopics", error);
    return (data ?? []) as SeoTopic[];
  },
  async getSeoTopic(id) {
    const { data, error } = await must().from("seo_topics").select("*").eq("id", id).maybeSingle();
    if (error) fail("getSeoTopic", error);
    return (data as SeoTopic | null) ?? null;
  },
  async insertSeoTopics(rows) {
    // Kiểm tra trước để trả lý do theo dòng; ràng buộc unique trong CSDL vẫn là lớp chặn cuối cùng.
    const existing = await must().from("seo_topics").select("source_key, normalized_key, status").limit(5000);
    if (existing.error) fail("insertSeoTopics:check", existing.error);
    const sourceKeys = new Set((existing.data ?? []).map((r) => r.source_key).filter(Boolean));
    const activeKeys = new Set((existing.data ?? []).filter((r) => r.status !== "archived").map((r) => r.normalized_key));
    const conflicts: { index: number; reason: "source_key" | "active_key" }[] = [];
    const toInsert: SeoTopicInput[] = [];
    rows.forEach((row, index) => {
      if (row.source_key && sourceKeys.has(row.source_key)) return conflicts.push({ index, reason: "source_key" });
      if (row.status !== "archived" && activeKeys.has(row.normalized_key)) return conflicts.push({ index, reason: "active_key" });
      sourceKeys.add(row.source_key ?? "");
      activeKeys.add(row.normalized_key);
      toInsert.push(row);
    });
    if (toInsert.length === 0) return { inserted: [], conflicts };
    const { data, error } = await must().from("seo_topics").insert(toInsert).select("*");
    if (error) fail("insertSeoTopics", error);
    return { inserted: (data ?? []) as SeoTopic[], conflicts };
  },
  async updateSeoTopic(id, patch, expectedUpdatedAt) {
    let query = must().from("seo_topics").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
    if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== null) query = query.eq("updated_at", expectedUpdatedAt);
    const { data, error } = await query.select("*").maybeSingle();
    if (error) fail("updateSeoTopic", error);
    return (data as SeoTopic | null) ?? null;
  },
  async listSeoBriefs() {
    const { data, error } = await must().from("seo_briefs").select("*").order("created_at", { ascending: false }).limit(2000);
    if (error) fail("listSeoBriefs", error);
    return (data ?? []) as SeoBrief[];
  },
  async getSeoBrief(id) {
    const { data, error } = await must().from("seo_briefs").select("*").eq("id", id).maybeSingle();
    if (error) fail("getSeoBrief", error);
    return (data as SeoBrief | null) ?? null;
  },
  async insertSeoBrief(input, revision) {
    const { data, error } = await must().from("seo_briefs").insert(input).select("*").single();
    if (error) {
      if (error.code === "23505") return { ok: false, reason: "live_exists" } as const;
      fail("insertSeoBrief", error);
    }
    const brief = data as SeoBrief;
    const { error: revError } = await must().from("seo_brief_revisions").insert({ ...revision, brief_id: brief.id });
    if (revError) fail("insertSeoBrief:revision", revError);
    return { ok: true, brief } as const;
  },
  async updateSeoBrief(id, patch, expectedRevision) {
    const { data, error } = await must()
      .from("seo_briefs")
      .update({ ...patch, revision: expectedRevision + 1, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("revision", expectedRevision)
      .select("*")
      .maybeSingle();
    if (error) fail("updateSeoBrief", error);
    if (!data) {
      const exists = await must().from("seo_briefs").select("id").eq("id", id).maybeSingle();
      return { ok: false, reason: exists.data ? "stale" : "not_found" } as const;
    }
    return { ok: true, brief: data as SeoBrief } as const;
  },
  async listCategoryKnowledgeVersions() {
    const { data, error } = await must().from("category_knowledge_versions").select("*").order("category_id").order("version");
    if (error) fail("listCategoryKnowledgeVersions", error);
    return (data ?? []) as CategoryKnowledgeVersionRow[];
  },
  async insertCategoryKnowledgeVersion(input) {
    const { data, error } = await must().from("category_knowledge_versions").insert(input).select("*").single();
    if (error) {
      if (error.code === "23505") return { ok: false, reason: /approved/i.test(error.message) ? "version_exists" : "open_exists" } as const;
      fail("insertCategoryKnowledgeVersion", error);
    }
    return { ok: true, row: data as CategoryKnowledgeVersionRow } as const;
  },
  async updateCategoryKnowledgeVersion(id, patch, expectedRevision) {
    const { data, error } = await must()
      .from("category_knowledge_versions")
      .update({ ...patch, revision: expectedRevision + 1 })
      .eq("id", id)
      .eq("revision", expectedRevision)
      .select("*")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") return { ok: false, reason: "approved_exists" } as const;
      fail("updateCategoryKnowledgeVersion", error);
    }
    if (!data) {
      const exists = await must().from("category_knowledge_versions").select("id").eq("id", id).maybeSingle();
      return { ok: false, reason: exists.data ? "stale" : "not_found" } as const;
    }
    return { ok: true, row: data as CategoryKnowledgeVersionRow } as const;
  },
  async approveCategoryKnowledgeAtomic(input) {
    // Hàm Postgres chạy trong một transaction (xem migration 20270124). Lỗi giữa chừng được hoàn tác toàn bộ.
    const { data, error } = await must().rpc("approve_category_knowledge_version", {
      p_id: input.id, p_expected_revision: input.expectedRevision, p_expected_active_id: input.expectedActiveId,
      p_expected_hash: input.expectedHash, p_scope: input.scope, p_actor: input.actor,
    });
    if (error) fail("approveCategoryKnowledgeAtomic", error);
    const out = data as { ok: boolean; reason?: string; row?: CategoryKnowledgeVersionRow; superseded_id?: string | null };
    if (!out.ok) return { ok: false, reason: out.reason as "stale" } as const;
    return { ok: true, row: out.row as CategoryKnowledgeVersionRow, supersededId: out.superseded_id ?? null } as const;
  },
  async listCategoryKnowledgeAiJobs(categoryId) {
    const { data, error } = await must().from("category_knowledge_ai_jobs").select("*").eq("category_id", categoryId).order("created_at", { ascending: false }).limit(50);
    if (error) fail("listCategoryKnowledgeAiJobs", error);
    return (data ?? []) as CategoryKnowledgeAiJobRow[];
  },
  async getCategoryKnowledgeAiJob(id) {
    const { data, error } = await must().from("category_knowledge_ai_jobs").select("*").eq("id", id).maybeSingle();
    if (error) fail("getCategoryKnowledgeAiJob", error);
    return (data as CategoryKnowledgeAiJobRow | null) ?? null;
  },
  async createCategoryKnowledgeAiJob(input) {
    // Ràng buộc duy nhất ở DB (uq_ck_ai_jobs_idem, uq_ck_ai_jobs_active) là chốt chống gọi trùng cuối cùng.
    const { data, error } = await must().from("category_knowledge_ai_jobs").insert(input).select("*").single();
    if (error) {
      if (error.code === "23505") return { ok: false, reason: /idem/i.test(error.message) ? "duplicate_key" : "active_exists" } as const;
      fail("createCategoryKnowledgeAiJob", error);
    }
    return { ok: true, row: data as CategoryKnowledgeAiJobRow } as const;
  },
  async updateCategoryKnowledgeAiJob(id, patch, expectedStatus) {
    const { data, error } = await must()
      .from("category_knowledge_ai_jobs")
      .update(patch)
      .eq("id", id)
      .eq("status", expectedStatus)
      .select("*")
      .maybeSingle();
    if (error) fail("updateCategoryKnowledgeAiJob", error);
    return (data as CategoryKnowledgeAiJobRow | null) ?? null;
  },
  async listCategoryKnowledgeEvents(categoryId) {
    const { data, error } = await must().from("category_knowledge_events").select("*").eq("category_id", categoryId).order("created_at", { ascending: false });
    if (error) fail("listCategoryKnowledgeEvents", error);
    return (data ?? []) as CategoryKnowledgeEventRow[];
  },
  async listSeoBriefRevisions(briefId) {
    const { data, error } = await must().from("seo_brief_revisions").select("*").eq("brief_id", briefId).order("revision", { ascending: false }).limit(200);
    if (error) fail("listSeoBriefRevisions", error);
    return (data ?? []) as SeoBriefRevision[];
  },
  async addSeoBriefRevision(input) {
    const { data, error } = await must().from("seo_brief_revisions").insert(input).select("*").single();
    if (error) fail("addSeoBriefRevision", error);
    return data as SeoBriefRevision;
  },
  async createSeoJob(input) {
    const { data, error } = await must().from("seo_jobs").insert({ ...input, status: "queued", attempts: 0 }).select("*").single();
    if (error) {
      if (error.code === "23505") {
        return { ok: false, reason: /idempotency/i.test(error.message) ? "duplicate_request" : "active_job" } as const;
      }
      fail("createSeoJob", error);
    }
    return { ok: true, job: data as SeoJob } as const;
  },
  async updateSeoJob(id, patch) {
    const { error } = await must().from("seo_jobs").update(patch).eq("id", id);
    if (error) fail("updateSeoJob", error);
  },
  async listSeoJobs(options) {
    let query = must().from("seo_jobs").select("*").order("created_at", { ascending: false }).limit(500);
    if (options?.topicId) query = query.eq("topic_id", options.topicId);
    if (options?.since) query = query.gte("created_at", options.since);
    const { data, error } = await query;
    if (error) fail("listSeoJobs", error);
    return (data ?? []) as SeoJob[];
  },
  async listPostRevisions(postId, limit = 30) {
    const { data, error } = await must()
      .from("post_revisions")
      .select("*")
      .eq("post_id", postId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) fail("listPostRevisions", error);
    return (data ?? []) as PostRevision[];
  },
  async createPostRevision(input) {
    const { data, error } = await must().from("post_revisions").insert(input).select("*").single();
    if (error) fail("createPostRevision", error);
    return data as PostRevision;
  },

  /* ------------------------ hướng dẫn cho nhà cung cấp ------------------------ */
  async listSupplierGuides(options?: { status?: PostStatus }) {
    let query = must().from("supplier_guides").select("*")
      .order("topic", { ascending: true }).order("sort_order", { ascending: true }).order("title", { ascending: true });
    if (options?.status) query = query.eq("status", options.status);
    const { data, error } = await query;
    if (error) fail("listSupplierGuides", error);
    return (data ?? []) as SupplierGuide[];
  },
  async getSupplierGuide(id) {
    const { data, error } = await must().from("supplier_guides").select("*").eq("id", id).maybeSingle();
    if (error) fail("getSupplierGuide", error);
    return (data as SupplierGuide | null) ?? null;
  },
  async getSupplierGuideBySlug(slug, options) {
    let query = must().from("supplier_guides").select("*").eq("slug", slug);
    if (options?.publishedOnly) query = query.eq("status", "published");
    const { data, error } = await query.maybeSingle();
    if (error) fail("getSupplierGuideBySlug", error);
    return (data as SupplierGuide | null) ?? null;
  },
  async createSupplierGuide(input) {
    const { data, error } = await must().from("supplier_guides").insert(input).select("*").single();
    if (error) fail("createSupplierGuide", error);
    return data as SupplierGuide;
  },
  async updateSupplierGuide(id, patch) {
    const { data, error } = await must().from("supplier_guides")
      .update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select("*").single();
    if (error) fail("updateSupplierGuide", error);
    return data as SupplierGuide;
  },
  async deleteSupplierGuide(id) {
    const { error } = await must().from("supplier_guides").delete().eq("id", id);
    if (error) fail("deleteSupplierGuide", error);
  },

  /* ------------------------ dịch vụ làm thêm cho người mua ------------------------ */
  async listBuyerServices(options) {
    let query = must().from("buyer_services").select("*")
      .order("sort_order", { ascending: true }).order("created_at", { ascending: true });
    if (options?.visibleOnly) query = query.eq("is_visible", true);
    const { data, error } = await query;
    if (error) fail("listBuyerServices", error);
    return (data ?? []) as BuyerService[];
  },
  async createBuyerService(input) {
    const { data, error } = await must().from("buyer_services").insert(input).select("*").single();
    if (error) fail("createBuyerService", error);
    return data as BuyerService;
  },
  async updateBuyerService(id, input) {
    const { data, error } = await must().from("buyer_services")
      .update({ ...input, updated_at: new Date().toISOString() }).eq("id", id).select("*").single();
    if (error) fail("updateBuyerService", error);
    return data as BuyerService;
  },
  async deleteBuyerService(id) {
    const { error } = await must().from("buyer_services").delete().eq("id", id);
    if (error) fail("deleteBuyerService", error);
  },

  /* ----------------------- RFQ FOUNDATION (GĐ0-GĐ2) ----------------------- */

  // --- Categories ---
  async listCategories(options?: { publishedOnly?: boolean }) {
    const rows = await readAllById<Category>("listCategories", (after) => {
      let query = must().from("categories").select("*").order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (options?.publishedOnly) query = query.eq("is_published", true);
      if (after) query = query.gt("id", after);
      return query;
    });
    rows.sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
    return decorateCategoryReadiness(rows);
  },
  async getCategory(id) {
    const { data, error } = await must().from("categories").select("*").eq("id", id).maybeSingle();
    if (error) fail("getCategory", error);
    if (!data) return null;
    return (await decorateCategoryReadiness([data as Category]))[0];
  },
  async getCategoryBySlug(slug) {
    const { data, error } = await must().from("categories").select("*").eq("slug", slug).maybeSingle();
    if (error) fail("getCategoryBySlug", error);
    if (!data) return null;
    return (await decorateCategoryReadiness([data as Category]))[0];
  },
  async createCategory(input) {
    const { public_page_ready: _computed, ...fields } = input;
    void _computed;
    let res = await must().from("categories").insert(cleanPatch(fields)).select().single();
    if (res.error && /\bmoq_units\b/i.test(res.error.message ?? "") && fields.moq_units == null) {
      const { moq_units: _omitted, ...legacyFields } = fields;
      void _omitted;
      res = await must().from("categories").insert(cleanPatch(legacyFields)).select().single();
    }
    if (res.error) fail("createCategory", res.error);
    return res.data as Category;
  },
  async updateCategory(id, patch) {
    const { public_page_ready: _computed, ...fields } = patch;
    void _computed;
    let res = await must()
      .from("categories")
      .update(cleanPatch({ ...fields, updated_at: new Date().toISOString() }))
      .eq("id", id)
      .select()
      .single();
    if (res.error && /\bmoq_units\b/i.test(res.error.message ?? "") && fields.moq_units == null) {
      const { moq_units: _omitted, ...legacyFields } = fields;
      void _omitted;
      res = await must()
        .from("categories")
        .update(cleanPatch({ ...legacyFields, updated_at: new Date().toISOString() }))
        .eq("id", id)
        .select()
        .single();
    }
    if (res.error) fail("updateCategory", res.error);
    return res.data as Category;
  },
  async followCategorySlug(oldSlug, newSlug) {
    if (!oldSlug || !newSlug || oldSlug === newSlug) return 0;
    const { data, error } = await must().rpc("follow_category_slug", { p_old: oldSlug, p_new: newSlug });
    if (!error) return typeof data === "number" ? data : Number(data ?? 0);
    // Chưa chạy migration 20261225: vẫn chuyển sản phẩm để không mất khỏi website
    // (trigger sẽ đặt lại ngày cập nhật — chấp nhận cho tới khi có hàm SQL).
    if (!/follow_category_slug|PGRST202|42883/i.test(`${error.code ?? ""} ${error.message ?? ""}`)) fail("followCategorySlug", error);
    const ids = new Set<string>();
    for (const column of ["category", "reviewed_category_slug", "supplier_category_proposal"] as const) {
      const res = await must().from("supplier_products").update({ [column]: newSlug }).eq(column, oldSlug).select("id");
      if (res.error) fail("followCategorySlug", res.error);
      for (const row of (res.data ?? []) as { id: string }[]) ids.add(row.id);
    }
    return ids.size;
  },
  async deleteCategory(id) {
    const { error } = await must().from("categories").delete().eq("id", id);
    if (error) fail("deleteCategory", error);
  },

  // --- Supplier categories (N-N) ---
  async setSupplierCategories(supplierId, categoryIds, primaryId) {
    const existing = await this.listSupplierCategories(supplierId);
    const ids = [...new Set(categoryIds)];
    // Upsert first: an insertion failure must not erase existing supplier industries.
    if (ids.length) {
      const rows = ids.map((cid) => ({
        supplier_id: supplierId, category_id: cid,
        is_primary: primaryId ? cid === primaryId : cid === ids[0],
      }));
      const { error } = await must().from("supplier_categories").upsert(rows, { onConflict: "supplier_id,category_id" });
      if (error) fail("setSupplierCategories:upsert", error);
    }
    const stale = existing.filter((row) => !ids.includes(row.category_id)).map((row) => row.category_id);
    if (stale.length) {
      const { error } = await must().from("supplier_categories").delete().eq("supplier_id", supplierId).in("category_id", stale);
      if (error) fail("setSupplierCategories:delete", error);
    }
  },
  async listSupplierCategories(supplierId) {
    const { data, error } = await must()
      .from("supplier_categories")
      .select("*")
      .eq("supplier_id", supplierId);
    if (error) fail("listSupplierCategories", error);
    return (data ?? []) as SupplierCategory[];
  },

  // --- Ngành NCC tự khai (yêu cầu mở danh mục) ---
  async upsertSupplierCategoryRequests(supplierId, requests) {
    if (!requests.length) return [];
    const rows = requests.map((request) => ({
      supplier_id: supplierId,
      label: request.label,
      normalized: request.normalized,
      // Nộp lại không mở lại dòng đã chốt: chỉ đụng tới yêu cầu còn chờ.
      status: "pending" as const,
    }));
    const { error } = await must()
      .from("supplier_category_requests")
      .upsert(rows, { onConflict: "supplier_id,normalized,status", ignoreDuplicates: true });
    if (error) fail("upsertSupplierCategoryRequests", error);
    const { data, error: readError } = await must()
      .from("supplier_category_requests")
      .select("*")
      .eq("supplier_id", supplierId)
      .in("normalized", requests.map((request) => request.normalized));
    if (readError) fail("upsertSupplierCategoryRequests:read", readError);
    return (data ?? []) as SupplierCategoryRequest[];
  },
  async listSupplierCategoryRequests(supplierId) {
    const { data, error } = await must()
      .from("supplier_category_requests")
      .select("*")
      .eq("supplier_id", supplierId)
      .order("created_at", { ascending: false });
    if (error) fail("listSupplierCategoryRequests", error);
    return (data ?? []) as SupplierCategoryRequest[];
  },
  async listPendingSupplierCategoryRequests() {
    const { data, error } = await must()
      .from("supplier_category_requests")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    if (error) fail("listPendingSupplierCategoryRequests", error);
    return (data ?? []) as SupplierCategoryRequest[];
  },
  async decideSupplierCategoryRequest({ id, status, categorySlug, note, decidedBy }) {
    const { data, error } = await must()
      .from("supplier_category_requests")
      .update({
        status,
        category_slug: status === "opened" ? categorySlug : null,
        note: note ?? null,
        decided_by: decidedBy,
        decided_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("status", "pending")
      .select()
      .maybeSingle();
    if (error) fail("decideSupplierCategoryRequest", error);
    return (data as SupplierCategoryRequest | null) ?? null;
  },

  // --- Certificates ---
  async listCertificates(supplierId) {
    return (await readByIds<Certificate>("listCertificates", "certificates", "supplier_id", [supplierId])).sort(newestFirst);
  },
  async listCertificatesForSuppliers(supplierIds) {
    return (await readByIds<Certificate>("listCertificatesForSuppliers", "certificates", "supplier_id", supplierIds)).sort(newestFirst);
  },
  async getCertificate(id) {
    const { data, error } = await must().from("certificates").select("*").eq("id", id).maybeSingle();
    if (error) fail("getCertificate", error);
    return (data as Certificate) ?? null;
  },
  async createCertificate(input) {
    const { data, error } = await must().from("certificates").insert(cleanPatch(input)).select().single();
    if (error) fail("createCertificate", error);
    return data as Certificate;
  },
  async updateCertificate(id, patch) {
    const { data, error } = await must()
      .from("certificates")
      .update(cleanPatch({ ...patch, updated_at: new Date().toISOString() }))
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateCertificate", error);
    return data as Certificate;
  },
  async deleteCertificate(id) {
    const { error } = await must().from("certificates").delete().eq("id", id);
    if (error) fail("deleteCertificate", error);
  },

  async listCertificateScopes(certificateIds) {
    return (await readByIds<CertificateScope>("listCertificateScopes", "certificate_scopes", "certificate_id", certificateIds))
      .sort(newestFirst);
  },
  async createCertificateScope(input) {
    const { data, error } = await must().from("certificate_scopes").insert(cleanPatch(input)).select().single();
    if (error) fail("createCertificateScope", error);
    return data as CertificateScope;
  },
  async deleteCertificateScope(id) {
    const { error } = await must().from("certificate_scopes").delete().eq("id", id);
    if (error) fail("deleteCertificateScope", error);
  },
  async listCertificateOptouts(supplierId) {
    return (await readByIds<ProductCertificateOptout>(
      "listCertificateOptouts", "product_certificate_optouts", "supplier_id", [supplierId],
    )).sort(newestFirst);
  },
  async listCertificateOptoutsForSuppliers(supplierIds) {
    return (await readByIds<ProductCertificateOptout>(
      "listCertificateOptoutsForSuppliers", "product_certificate_optouts", "supplier_id", supplierIds,
    )).sort(newestFirst);
  },
  async setCertificateOptout(supplierId, productId, certificateId, on) {
    const client = must();
    if (!on) {
      const { error } = await client.from("product_certificate_optouts")
        .delete().eq("product_id", productId).eq("certificate_id", certificateId);
      if (error) fail("setCertificateOptout", error);
      return;
    }
    const { error } = await client.from("product_certificate_optouts")
      .upsert({ supplier_id: supplierId, product_id: productId, certificate_id: certificateId },
        { onConflict: "product_id,certificate_id" });
    if (error) fail("setCertificateOptout", error);
  },

  // --- Verifications ---
  async listVerifications(supplierId) {
    const rows = await readAllById<Verification>("listVerifications", (after) => {
      let query = must().from("verifications").select("*").order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (supplierId) query = query.eq("supplier_id", supplierId);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort(newestFirst);
  },
  async listVerificationsForSuppliers(supplierIds) {
    return (await readByIds<Verification>("listVerificationsForSuppliers", "verifications", "supplier_id", supplierIds)).sort(newestFirst);
  },
  async getVerification(id) {
    const { data, error } = await must().from("verifications").select("*").eq("id", id).maybeSingle();
    if (error) fail("getVerification", error);
    return (data as Verification | null) ?? null;
  },
  async getVerificationByReportCode(code) {
    const { data, error } = await must().from("verifications").select("*")
      .eq("report_code", code).eq("status", "approved").maybeSingle();
    if (error) fail("getVerificationByReportCode", error);
    return (data as Verification | null) ?? null;
  },
  async createVerification(input) {
    const { data, error } = await must().from("verifications").insert(cleanPatch(input)).select().single();
    if (error) fail("createVerification", error);
    return data as Verification;
  },
  async updateVerification(id, patch) {
    const { data, error } = await must()
      .from("verifications")
      .update(cleanPatch({ ...patch, updated_at: new Date().toISOString() }))
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateVerification", error);
    const v = data as Verification;
    // Recompute supplier verification_level.
    try {
      const { data: approved } = await must()
        .from("verifications")
        .select("target_level")
        .eq("supplier_id", v.supplier_id)
        .eq("status", "approved");
      const lvl = (approved ?? []).reduce((m, x) => Math.max(m, Number(x.target_level) || 0), 0);
      const { data: supplier, error: readError } = await must()
        .from("suppliers").select("verification_level,verified_at").eq("id", v.supplier_id).single();
      if (readError) throw readError;
      if (Number(supplier.verification_level ?? 0) !== lvl || (lvl > 0 && !supplier.verified_at)) {
        const { error: updateError } = await must().from("suppliers")
          .update({ verification_level: lvl, verified_at: lvl > 0 ? new Date().toISOString() : null })
          .eq("id", v.supplier_id);
        if (updateError) throw updateError;
      }
    } catch (error) { console.error("[verification] could not sync supplier badge", error); }
    return v;
  },

  // --- Hồ sơ NCC tự gửi L2/L3 (supplier_submissions) ---
  async listSubmissions(supplierId, level) {
    let q = must().from("supplier_submissions").select("*").order("updated_at", { ascending: false });
    if (supplierId) q = q.eq("supplier_id", supplierId);
    if (level) q = q.eq("target_level", level);
    const { data, error } = await q;
    if (error) fail("listSubmissions", error);
    return (data ?? []).map((row) => normalizeSubmission(row as SupplierSubmission));
  },
  async getSubmission(id) {
    const { data, error } = await must().from("supplier_submissions").select("*").eq("id", id).maybeSingle();
    if (error) fail("getSubmission", error);
    return data ? normalizeSubmission(data as SupplierSubmission) : null;
  },
  async createSubmission(input) {
    const { data, error } = await must().from("supplier_submissions").insert(cleanPatch(input)).select().single();
    if (error) fail("createSubmission", error);
    return normalizeSubmission(data as SupplierSubmission);
  },
  async updateSubmission(id, patch) {
    const { data, error } = await must()
      .from("supplier_submissions")
      .update(cleanPatch({ ...patch, updated_at: new Date().toISOString() }))
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateSubmission", error);
    return normalizeSubmission(data as SupplierSubmission);
  },
  async updateEditableSubmission(id, patch, expectedStatus) {
    const query = must().from("supplier_submissions")
      .update(cleanPatch({ ...patch, updated_at: new Date().toISOString() }))
      .eq("id", id);
    const { data, error } = await (expectedStatus
      ? query.eq("status", expectedStatus)
      : query.in("status", ["draft", "returned"])).select().maybeSingle();
    if (error) fail("updateEditableSubmission", error);
    return data ? normalizeSubmission(data as SupplierSubmission) : null;
  },
  async listSubmissionItems(submissionId) {
    const { data, error } = await must().from("supplier_submission_items").select("*")
      .eq("submission_id", submissionId).order("uploaded_at", { ascending: true });
    if (error) fail("listSubmissionItems", error);
    return (data ?? []).map((row) => normalizeSubmissionItem(row as SupplierSubmissionItem));
  },
  async getSubmissionItem(id) {
    const { data, error } = await must().from("supplier_submission_items").select("*").eq("id", id).maybeSingle();
    if (error) fail("getSubmissionItem", error);
    return data ? normalizeSubmissionItem(data as SupplierSubmissionItem) : null;
  },
  async createSubmissionItem(input) {
    const { data, error } = await must().from("supplier_submission_items").insert(cleanPatch(input)).select().single();
    if (error) fail("createSubmissionItem", error);
    return normalizeSubmissionItem(data as SupplierSubmissionItem);
  },
  async updateSubmissionItem(id, patch) {
    const { data, error } = await must().from("supplier_submission_items")
      .update(cleanPatch(patch)).eq("id", id).select().single();
    if (error) fail("updateSubmissionItem", error);
    return normalizeSubmissionItem(data as SupplierSubmissionItem);
  },
  async deleteSubmissionItem(id) {
    const { error } = await must().from("supplier_submission_items").delete().eq("id", id);
    if (error) fail("deleteSubmissionItem", error);
  },
  async listSubmissionLinks(submissionId) {
    const { data, error } = await must().from("supplier_submission_links").select("*")
      .eq("submission_id", submissionId).order("created_at", { ascending: true });
    if (error) fail("listSubmissionLinks", error);
    return (data ?? []) as SupplierSubmissionLink[];
  },
  async createSubmissionLink(input) {
    const { data, error } = await must().from("supplier_submission_links").insert(cleanPatch(input)).select().single();
    if (error) fail("createSubmissionLink", error);
    return data as SupplierSubmissionLink;
  },
  async updateSubmissionLink(id, patch) {
    const { data, error } = await must().from("supplier_submission_links")
      .update(cleanPatch(patch)).eq("id", id).select().single();
    if (error) fail("updateSubmissionLink", error);
    return data as SupplierSubmissionLink;
  },
  async deleteSubmissionLink(id) {
    const { error } = await must().from("supplier_submission_links").delete().eq("id", id);
    if (error) fail("deleteSubmissionLink", error);
  },

  async putSourcingFile(key, bytes, mime) {
    const { error } = await must().storage.from("sourcing-files").upload(key, bytes, { contentType: mime, upsert: false });
    if (error) fail("putSourcingFile", error);
  },
  async getSourcingFile(key) {
    const { data, error } = await must().storage.from("sourcing-files").download(key);
    if (error) fail("getSourcingFile", error); if (!data) throw new Error("Missing sourcing file");
    return new Uint8Array(await data.arrayBuffer());
  },
  async deleteSourcingFile(key) {
    const { error } = await must().storage.from("sourcing-files").remove([key]);
    if (error) fail("deleteSourcingFile", error);
  },
  async putRfqFile(key, bytes, mime) {
    const { error } = await must().storage.from("rfq-attachments").upload(key, bytes, { contentType: mime, upsert: false });
    if (error) fail("putRfqFile", error);
  },
  async getRfqFile(key) {
    const { data, error } = await must().storage.from("rfq-attachments").download(key);
    if (error) fail("getRfqFile", error); if (!data) throw new Error("Missing RFQ file");
    return new Uint8Array(await data.arrayBuffer());
  },
  async deleteRfqFile(key) {
    const { error } = await must().storage.from("rfq-attachments").remove([key]);
    if (error) fail("deleteRfqFile", error);
  },
  async countPendingRfqs() {
    const { count, error } = await must().from("rfqs").select("id", { count: "exact", head: true })
      .in("status", ["new", "needs_review", "in_progress", "matching"]);
    if (error) fail("countPendingRfqs", error);
    return count ?? 0;
  },
  async listPendingRfqRouting() {
    const { data, error } = await must().from("rfqs")
      .select("id,status,source_page,specs,preferred_supplier_ids,source_product_id")
      .in("status", ["new", "needs_review", "in_progress", "matching"]);
    if (error) fail("listPendingRfqRouting", error);
    return (data ?? []) as Pick<Rfq, "id" | "status" | "source_page" | "specs" | "preferred_supplier_ids" | "source_product_id">[];
  },
  async listRfqs(options) {
    let q = must().from("rfqs").select("*").order("created_at", { ascending: false });
    if (options?.status) q = q.eq("status", options.status);
    if (options?.buyerId !== undefined) q = q.eq("buyer_id", options.buyerId);
    if (options?.assignedTo !== undefined) {
      if (options.assignedTo === null) q = q.is("assigned_to", null);
      else q = q.eq("assigned_to", options.assignedTo);
    }
    // LIKE metacharacters must match literally; a day prefix has none, but stay exact.
    if (options?.codePrefix) q = q.like("code", `${options.codePrefix.replace(/[\\%_]/g, (value) => "\\" + value)}%`);
    const { data, error } = await q;
    if (error) fail("listRfqs", error);
    return (data ?? []) as Rfq[];
  },
  async listRetryableDirectRfqs() {
    // A fixed newest-N slice (or PostgREST's default row cap) starves old saved
    // quotes forever. Keyset page all *new* direct requests, not historical staff
    // drafts; only the marked portal flow may auto-release or auto-publish.
    return readAllById<Rfq>("listRetryableDirectRfqs", (after) => {
      let query = must().from("rfqs").select("*")
        .contains("specs", { direct_delivery_version: "portal_direct_v2" })
        .in("status", ["new", "matching", "quoted"]).lt("spam_score", 40)
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
  },
  async getRfq(id) {
    const { data, error } = await must().from("rfqs").select("*").eq("id", id).maybeSingle();
    if (error) fail("getRfq", error);
    return (data as Rfq | null) ?? null;
  },
  async getRfqByToken(token) {
    const { data, error } = await must().from("rfqs").select("*").eq("access_token", token).maybeSingle();
    if (error) fail("getRfqByToken", error);
    return (data as Rfq | null) ?? null;
  },
  async getRfqByCode(code) {
    const { data, error } = await must().from("rfqs").select("*").eq("code", code).maybeSingle();
    if (error) fail("getRfqByCode", error);
    return (data as Rfq | null) ?? null;
  },
  async createRfq(input) {
    const { data, error } = await must().from("rfqs").insert(cleanPatch(input)).select().single();
    if (error) fail("createRfq", error);
    return data as Rfq;
  },
  async updateRfq(id, patch) {
    const { data, error } = await must()
      .from("rfqs")
      .update(cleanPatch({ ...patch, updated_at: new Date().toISOString() }))
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateRfq", error);
    return data as Rfq;
  },

  // --- RFQ attachments ---
  async getRfqBoardPost(id) {
    const { data, error } = await must().from("rfq_board_posts").select("*").eq("id", id).maybeSingle();
    if (error) fail("getRfqBoardPost", error);
    return (data ?? null) as RfqBoardPost | null;
  },
  async getRfqBoardPostByRfq(rfqId) {
    const { data, error } = await must().from("rfq_board_posts").select("*").eq("rfq_id", rfqId).maybeSingle();
    if (error) fail("getRfqBoardPostByRfq", error);
    return (data ?? null) as RfqBoardPost | null;
  },
  async listRfqBoardPosts(options = {}) {
    let query = must().from("rfq_board_posts").select("*");
    if (options.status) query = query.eq("status", options.status);
    if (options.publishedSince) query = query.gte("published_at", options.publishedSince);
    const { data, error } = await query.order("published_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(500);
    if (error) fail("listRfqBoardPosts", error);
    return (data ?? []) as RfqBoardPost[];
  },
  async saveRfqBoardPost(rfqId, patch) {
    const { id: _id, rfq_id: _rfq, created_at: _created, ...rest } = patch;
    void _id; void _rfq; void _created;
    const { data, error } = await must().from("rfq_board_posts")
      .upsert({ ...cleanPatch(rest), rfq_id: rfqId, updated_at: new Date().toISOString() }, { onConflict: "rfq_id" })
      .select().single();
    if (error) fail("saveRfqBoardPost", error);
    return data as RfqBoardPost;
  },
  async listSupplierBoardFollows(supplierId) {
    const { data, error } = await must().from("supplier_board_follows").select("*").eq("supplier_id", supplierId);
    if (error) fail("listSupplierBoardFollows", error);
    return (data ?? []) as SupplierBoardFollow[];
  },
  async setSupplierBoardFollow(supplierId, categorySlug, enabled) {
    const { error } = await must().from("supplier_board_follows")
      .upsert({ supplier_id: supplierId, category_slug: categorySlug, enabled, updated_at: new Date().toISOString() }, { onConflict: "supplier_id,category_slug" });
    if (error) fail("setSupplierBoardFollow", error);
  },
  async setSupplierRfqInstantAlertsOff(supplierId, off) {
    const { error } = await must().from("suppliers")
      .update({ rfq_instant_alerts_off: off, updated_at: new Date().toISOString() }).eq("id", supplierId);
    if (error) fail("setSupplierRfqInstantAlertsOff", error);
  },
  async claimRfqBoardDigest(supplierId, day, postIds) {
    const { error } = await must().from("rfq_board_digests").insert({ supplier_id: supplierId, digest_date: day, post_ids: postIds });
    if (error?.code === "23505") return false;
    if (error) fail("claimRfqBoardDigest", error);
    return true;
  },
  async finishRfqBoardDigest(supplierId, day, status) {
    const { error } = await must().from("rfq_board_digests").update({ status }).eq("supplier_id", supplierId).eq("digest_date", day);
    if (error) fail("finishRfqBoardDigest", error);
  },
  async listRfqAttachments(rfqId) {
    const { data, error } = await must()
      .from("rfq_attachments")
      .select("*")
      .eq("rfq_id", rfqId)
      .order("created_at", { ascending: true });
    if (error) fail("listRfqAttachments", error);
    return (data ?? []) as RfqAttachment[];
  },
  async createRfqAttachment(input) {
    const { data, error } = await must().from("rfq_attachments").insert(cleanPatch(input)).select().single();
    if (error) fail("createRfqAttachment", error);
    return data as RfqAttachment;
  },
  async deleteRfqAttachment(id) {
    const { error } = await must().from("rfq_attachments").delete().eq("id", id);
    if (error) fail("deleteRfqAttachment", error);
  },

  // --- RFQ matches ---
  async listBuyerRfqOutreach(buyerIds) {
    const ids = [...new Set(buyerIds)];
    if (!ids.length) return [];
    const result: BuyerRfqOutreach[] = [];
    // Scope on the RFQ's buyer ID, not email/company. Only select fields safe for CRM;
    // listRfqs() would also fetch private access_token and unrelated buyers' RFQs.
    for (let i = 0; i < ids.length; i += ID_BATCH_SIZE) {
      const batchIds = ids.slice(i, i + ID_BATCH_SIZE);
      type OutreachRow = Pick<RfqMatch, "id" | "rfq_id" | "supplier_id" | "status" | "sent_to_supplier_at"> & {
        rfq: Pick<Rfq, "buyer_id" | "code">;
        supplier: Pick<Supplier, "name">;
      };
      // Keyset paging handles PostgREST caps below READ_PAGE_SIZE without silently missing matches.
      const rows = await readAllById<OutreachRow>("listBuyerRfqOutreach", (after) => {
        let query = must().from("rfq_matches")
          .select("id,rfq_id,supplier_id,status,sent_to_supplier_at,rfq:rfqs!inner(buyer_id,code),supplier:suppliers!inner(name)")
          .in("rfq.buyer_id", batchIds)
          .not("sent_to_supplier_at", "is", null).neq("status", "proposed")
          .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
        if (after) query = query.gt("id", after);
        return query;
      });
      result.push(...rows.map((row) => ({
        buyer_id: row.rfq.buyer_id,
        rfq_id: row.rfq_id,
        rfq_code: row.rfq.code,
        supplier_id: row.supplier_id,
        supplier_name: row.supplier.name,
        status: row.status,
        sent_to_supplier_at: row.sent_to_supplier_at!,
      })));
    }
    return result.sort((a, b) => Date.parse(b.sent_to_supplier_at) - Date.parse(a.sent_to_supplier_at));
  },
  async listRfqMatches(rfqId) {
    const rows = await readAllById<RfqMatch>("listRfqMatches", (after) => {
      let query = must().from("rfq_matches").select("*").eq("rfq_id", rfqId)
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  },
  async listRfqMatchesBySupplier(supplierId) {
    const { data, error } = await must()
      .from("rfq_matches")
      .select("*")
      .eq("supplier_id", supplierId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) fail("listRfqMatchesBySupplier", error);
    return (data ?? []) as RfqMatch[];
  },
  async listSupplierRfqInvitations(supplierId) {
    // The RFQ detail page also uses this projection. A short PostgREST page
    // must not hide an older invitation (or let a supplier's link open blank).
    const all = await readAllById<SupplierRfqInvitation>("listSupplierRfqInvitations", (after) => {
      let query = must().from("rfq_matches")
        .select("id,rfq_id,supplier_id,status,sent_to_supplier_at,response_due_at,supplier_replied_at,quote_price,quote_currency,quote_unit,quote_incoterm,quote_lead_time_days,quote_valid_until,quote_buyer_note,quote_terms,sent_to_buyer_at,buyer_last_read_at,supplier_last_read_at,last_thread_message_at,last_thread_sender,last_buyer_message_at,last_supplier_message_at,slot_claimed_at,slot_released_at,slot_release_reason,supplier_follows_buyer_at,created_at,updated_at,rfq:rfqs!inner(" +
          "code,product_text,quantity,unit,frequency,destination_country,incoterm,needed_by,target_price,target_price_currency,wants_samples,wants_inspection,wants_video_call,source_product_id,source_page,status,preferred_supplier_ids," +
          "grade:specs->>grade,packaging:specs->>packaging,certifications:specs->>certifications,destination_port:specs->>destination_port,shipment_month:specs->>shipment_month," +
          "shipping_method:specs->>shipping_method,payment_terms:specs->>payment_terms,target_price_unit:specs->>target_price_unit,share_target_price:specs->share_target_price,ai_filled:specs->ai_extract->filled," +
          "buyer_contact:specs->buyer_contact,buyer_contact_policy_version:specs->>buyer_contact_policy_version,buyer_contact_consent_at:specs->>buyer_contact_consent_at,buyer_contact_consent_source:specs->>buyer_contact_consent_source,buyer_company_checked_at:specs->buyer_company_checked->>at,buyer_contact_supplier_ids:specs->buyer_contact_supplier_ids,buyer_contact_shares:specs->buyer_contact_shares)")
        .eq("supplier_id", supplierId).not("sent_to_supplier_at", "is", null).neq("status", "proposed")
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return all.sort((a, b) => b.sent_to_supplier_at!.localeCompare(a.sent_to_supplier_at!) || a.id.localeCompare(b.id));
  },
  async listSupplierNoticeReads(supplierId) {
    const all: SupplierNoticeRead[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await must().from("supplier_portal_notice_reads").select("*")
        .eq("supplier_id", supplierId).order("read_at", { ascending: false }).range(offset, offset + 499);
      if (error) fail("listSupplierNoticeReads", error);
      const batch = (data ?? []) as SupplierNoticeRead[];
      all.push(...batch);
      if (batch.length < 500) break;
    }
    return all;
  },
  async markSupplierNoticeRead(supplierId, noticeKey) {
    const { error } = await must().from("supplier_portal_notice_reads")
      .upsert({ supplier_id: supplierId, notice_key: noticeKey }, { onConflict: "supplier_id,notice_key", ignoreDuplicates: true });
    if (error) fail("markSupplierNoticeRead", error);
  },
  async getRfqMatch(id) {
    const { data, error } = await must()
      .from("rfq_matches")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getRfqMatch", error);
    return (data ?? null) as RfqMatch | null;
  },
  async createRfqMatch(input) {
    const { data, error } = await must().from("rfq_matches").insert(cleanPatch(input)).select().single();
    if (error) fail("createRfqMatch", error);
    return data as RfqMatch;
  },
  async updateRfqMatch(id, patch) {
    const { data, error } = await must()
      .from("rfq_matches")
      .update(cleanPatch({ ...patch, updated_at: new Date().toISOString() }))
      .eq("id", id)
      .select()
      .single();
    if (error) fail("updateRfqMatch", error);
    return data as RfqMatch;
  },
  async updateRfqMatchIfState(id, supplierId, expectedStatus, expectedUpdatedAt, patch) {
    const { data, error } = await must().from("rfq_matches")
      .update(cleanPatch({ ...patch, updated_at: new Date().toISOString() }))
      .eq("id", id).eq("supplier_id", supplierId).eq("status", expectedStatus)
      .eq("updated_at", expectedUpdatedAt).not("sent_to_supplier_at", "is", null)
      .select().maybeSingle();
    if (error) fail("updateRfqMatchIfState", error);
    return (data as RfqMatch | null) ?? null;
  },
  async deleteRfqMatch(id) {
    const { error } = await must().from("rfq_matches").delete().eq("id", id);
    if (error) fail("deleteRfqMatch", error);
  },
  async claimRfqQuoteSlot(rfqId, supplierId, monthlyLimit) {
    const { data, error } = await must().rpc("claim_rfq_quote_slot", { p_rfq_id: rfqId, p_supplier_id: supplierId, p_monthly_limit: monthlyLimit });
    if (error) fail("claimRfqQuoteSlot", error);
    const result = (data ?? {}) as { status?: string; match_id?: string };
    if (result.status === "ok" && typeof result.match_id === "string") return { status: "ok" as const, matchId: result.match_id };
    const status = result.status;
    if (status === "closed" || status === "already" || status === "full" || status === "quota") return { status };
    return { status: "not_open" as const };
  },
  async releaseExpiredRfqSlots(nowIso) {
    // Một câu lệnh UPDATE có điều kiện: báo giá gửi cùng lúc (status đổi sang quoted) không bị trả nhầm.
    const { data, error } = await must().from("rfq_matches")
      .update({ status: "no_response", slot_released_at: nowIso, slot_release_reason: "expired" })
      .eq("status", "sent_to_supplier").not("slot_claimed_at", "is", null).is("slot_released_at", null)
      .lte("response_due_at", nowIso)
      .select("*");
    if (error) fail("releaseExpiredRfqSlots", error);
    return (data ?? []) as RfqMatch[];
  },
  async listHeldRfqSlotsDueBefore(dueBeforeIso) {
    const { data, error } = await must().from("rfq_matches").select("*")
      .eq("status", "sent_to_supplier").not("slot_claimed_at", "is", null).is("slot_released_at", null)
      .lte("response_due_at", dueBeforeIso).order("response_due_at", { ascending: true }).limit(500);
    if (error) fail("listHeldRfqSlotsDueBefore", error);
    return (data ?? []) as RfqMatch[];
  },
  async listSupplierSlotClaims(supplierId, sinceIso) {
    const { data, error } = await must().from("rfq_matches")
      .select("id,rfq_id,supplier_id,slot_claimed_at,slot_refunded_at")
      .eq("supplier_id", supplierId).gte("slot_claimed_at", sinceIso);
    if (error) fail("listSupplierSlotClaims", error);
    return (data ?? []) as Pick<RfqMatch, "id" | "rfq_id" | "supplier_id" | "slot_claimed_at" | "slot_refunded_at">[];
  },
  async publishRfqQuotes(rfqId, matchIds, expectedUpdatedAt) {
    if (!matchIds.length) return [];
    const { data, error } = await must().rpc("publish_rfq_quotes", {
      p_rfq_id: rfqId, p_match_ids: matchIds, p_expected: expectedUpdatedAt,
    });
    if (error) fail("publishRfqQuotes", error);
    return (data ?? []) as RfqQuoteVersion[];
  },
  async listRfqQuoteVersions(matchIds) {
    return readByIds<RfqQuoteVersion>("listRfqQuoteVersions", "rfq_quote_versions", "match_id", matchIds);
  },
  async listRfqThreadMessages(matchId) {
    const rows = await readAllById<RfqThreadMessage>("listRfqThreadMessages", (after) => {
      let query = must().from("rfq_thread_messages")
        .select("id,match_id,sender,body,created_at").eq("match_id", matchId)
        .order("id", { ascending: true }).limit(READ_PAGE_SIZE);
      if (after) query = query.gt("id", after);
      return query;
    });
    return rows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  },
  async addRfqThreadMessage(input) {
    const { data, error } = await must().from("rfq_thread_messages").insert(input).select("*").single();
    if (error) fail("addRfqThreadMessage", error);
    return data as RfqThreadMessage;
  },
  async markRfqThreadRead(matchId, side, at) {
    const { error } = await must().rpc("mark_rfq_thread_read", { p_match_id: matchId, p_side: side, p_at: at });
    if (error) fail("markRfqThreadRead", error);
  },
  async getRfqLeadRating(matchId) {
    const { data, error } = await must().from("rfq_lead_ratings").select("*").eq("match_id", matchId).maybeSingle();
    if (error) fail("getRfqLeadRating", error);
    return (data as RfqLeadRating | null) ?? null;
  },
  async saveRfqLeadRating(input) {
    const { data, error } = await must().from("rfq_lead_ratings")
      .upsert({ ...input, updated_at: new Date().toISOString() }, { onConflict: "match_id" }).select("*").single();
    if (error) fail("saveRfqLeadRating", error);
    return data as RfqLeadRating;
  },
  async listRfqLeadRatings(filter) {
    const query = must().from("rfq_lead_ratings").select("*").order("updated_at", { ascending: false }).limit(500);
    const { data, error } = await ("rfqId" in filter ? query.eq("rfq_id", filter.rfqId) : query.eq("buyer_id", filter.buyerId));
    if (error) fail("listRfqLeadRatings", error);
    return (data ?? []) as RfqLeadRating[];
  },
  async listRfqMatchUpdates(rfqIds) {
    if (!rfqIds.length) return [];
    type Update = Pick<RfqMatch, "id" | "rfq_id" | "status" | "sent_to_supplier_at" | "sent_to_buyer_at" |
      "buyer_last_read_at" | "last_thread_message_at" | "last_thread_sender" | "last_supplier_message_at">;
    const rows: Update[] = [];
    const ids = [...new Set(rfqIds)];
    for (let i = 0; i < ids.length; i += ID_BATCH_SIZE) {
      const batch = ids.slice(i, i + ID_BATCH_SIZE);
      rows.push(...await readAllById<Update>("listRfqMatchUpdates", (after) => {
        let query = must().from("rfq_matches")
          .select("id,rfq_id,status,sent_to_supplier_at,sent_to_buyer_at,buyer_last_read_at,last_thread_message_at,last_thread_sender,last_supplier_message_at")
          .in("rfq_id", batch).order("id", { ascending: true }).limit(READ_PAGE_SIZE);
        if (after) query = query.gt("id", after);
        return query;
      }));
    }
    return rows;
  },
  async listDueRfqPortalAlerts(now, limit, matchIds) {
    if (matchIds && !matchIds.length) return [];
    const stale = new Date(Date.parse(now) - 20 * 60_000).toISOString();
    const pendingQuery = must().from("rfq_portal_alerts").select("*").in("status", ["pending", "failed"])
      .lte("not_before", now).order("not_before", { ascending: true }).limit(limit);
    const stuckQuery = must().from("rfq_portal_alerts").select("*").eq("status", "sending")
      .lt("claimed_at", stale).lte("not_before", now).order("not_before", { ascending: true }).limit(limit);
    const [pending, stuck] = await Promise.all([
      matchIds ? pendingQuery.in("match_id", matchIds) : pendingQuery,
      matchIds ? stuckQuery.in("match_id", matchIds) : stuckQuery,
    ]);
    if (pending.error) fail("listDueRfqPortalAlerts", pending.error);
    if (stuck.error) fail("listDueRfqPortalAlerts.stuck", stuck.error);
    return [...(pending.data ?? []), ...(stuck.data ?? [])].sort((a, b) =>
      a.not_before.localeCompare(b.not_before) || a.created_at.localeCompare(b.created_at)).slice(0, limit) as RfqPortalAlert[];
  },
  async claimRfqPortalAlert(alert, at) {
    let query = must().from("rfq_portal_alerts")
      .update({ status: "sending", claimed_at: at, attempts: alert.attempts + 1 })
      .eq("id", alert.id).eq("status", alert.status).eq("attempts", alert.attempts).lte("not_before", at);
    query = alert.claimed_at ? query.eq("claimed_at", alert.claimed_at) : query.is("claimed_at", null);
    if (alert.status === "sending") query = query.lt("claimed_at", new Date(Date.parse(at) - 20 * 60_000).toISOString());
    const { data, error } = await query.select("id").maybeSingle();
    if (error) fail("claimRfqPortalAlert", error);
    return !!data;
  },
  async finishRfqPortalAlert(id, claimedAt, patch) {
    const { data, error } = await must().from("rfq_portal_alerts").update(patch)
      .eq("id", id).eq("status", "sending").eq("claimed_at", claimedAt).select("id").maybeSingle();
    if (error) fail("finishRfqPortalAlert", error);
    return !!data;
  },

  // --- Introductions ---
  async findIntroduction(buyerId, supplierId) {
    const { data, error } = await must()
      .from("introductions")
      .select("*")
      .eq("buyer_id", buyerId)
      .eq("supplier_id", supplierId)
      .maybeSingle();
    if (error) fail("findIntroduction", error);
    return (data as Introduction | null) ?? null;
  },
  async createIntroduction(input) {
    const { data, error } = await must().from("introductions").insert(cleanPatch(input)).select().single();
    if (error) fail("createIntroduction", error);
    return data as Introduction;
  },

  // --- Audit log ---
  async listSupplierOnboardingDecisions() {
    const { data, error } = await must()
      .from("audit_log")
      .select("entity_id,action,created_at")
      .eq("entity", "supplier")
      .in("action", ["supplier.portal_access_approved", "supplier.profile_changes_requested"])
      .order("created_at", { ascending: false });
    if (error) fail("listSupplierOnboardingDecisions", error);
    return (data ?? []) as Pick<AuditLogEntry, "entity_id" | "action" | "created_at">[];
  },
  async listSupplierProfileDeletions() {
    const { data, error } = await must()
      .from("audit_log")
      .select("entity_id,created_at,before")
      .eq("entity", "user")
      .eq("action", "supplier.profile_deleted")
      .order("created_at", { ascending: false });
    if (error) fail("listSupplierProfileDeletions", error);
    return (data ?? []) as Pick<AuditLogEntry, "entity_id" | "created_at" | "before">[];
  },
  async listStaffDigestSends(sinceIso) {
    const { data, error } = await must()
      .from("audit_log")
      .select("entity_id,action,created_at")
      .eq("entity", "staff_digest")
      .eq("action", "staff_digest.sent")
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) fail("listStaffDigestSends", error);
    return (data ?? []) as Pick<AuditLogEntry, "entity_id" | "action" | "created_at">[];
  },
  async listHarvestResearchRuns() {
    const { data, error } = await must()
      .from("audit_log")
      .select("entity_id,action,created_at")
      .eq("entity", "category")
      .in("action", ["category.harvest_research_updated", "category.harvest_research_failed"])
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) fail("listHarvestResearchRuns", error);
    return (data ?? []) as Pick<AuditLogEntry, "entity_id" | "action" | "created_at">[];
  },
  async addAuditLog(entry) {
    const { data, error } = await must()
      .from("audit_log")
      .insert({
        actor_id: entry.actor_id ?? null,
        actor_email: entry.actor_email ?? null,
        entity: entry.entity,
        entity_id: entry.entity_id,
        action: entry.action,
        before: entry.before ?? null,
        after: entry.after ?? null,
      })
      .select()
      .single();
    if (error) fail("addAuditLog", error);
    return data as AuditLogEntry;
  },
};
