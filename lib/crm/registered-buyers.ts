import type { Buyer, BuyerUser, Rfq } from "@/lib/types";

/**
 * Danh sách người mua đã đăng ký thành công (email đã xác minh) cho CRM.
 *
 * Tài khoản (`buyer_users`) chỉ có email, công ty và ngành đã chọn. Tên và quốc gia nằm ở hồ sơ
 * CRM (`buyers`), chỉ có khi người mua đã gửi RFQ hoặc nhân viên tạo hồ sơ. Hai nơi nối nhau bằng
 * EMAIL (chữ thường), giống trang tài khoản người mua; RFQ nối với hồ sơ qua `rfqs.buyer_id`.
 * Chỉ đọc, không ghi gì vào dữ liệu đã lưu.
 */
export interface RegisteredBuyerRow {
  id: string;
  email: string;
  name: string | null;
  company: string | null;
  country: string | null;
  registered_at: string;
  verified_at: string;
  last_seen_at: string | null;
  categories: string[];
  /** null khi người xem không có quyền xem RFQ. */
  rfqCount: number | null;
  /** Hồ sơ CRM mới nhất cùng email, để mở trang chi tiết; null khi chưa có. */
  buyerId: string | null;
}

type AccountInput = Pick<BuyerUser, "id" | "email" | "company_name" | "verified_at" | "created_at" | "last_seen_at" | "introductions">;
type BuyerInput = Pick<Buyer, "id" | "email" | "company" | "contact_name" | "country" | "owner" | "updated_at">;
type RfqInput = Pick<Rfq, "buyer_id">;

const clean = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return text || null;
};

export function buildRegisteredBuyerRows(input: {
  accounts: AccountInput[];
  buyers: BuyerInput[];
  /** Bỏ qua (null) khi người xem không có quyền xem RFQ. */
  rfqs: RfqInput[] | null;
  categoryNames: Map<string, string>;
  /** Phạm vi người phụ trách (vai trò sale); null = xem tất cả. */
  ownerScope: string | null;
}): RegisteredBuyerRow[] {
  const byEmail = new Map<string, BuyerInput[]>();
  for (const buyer of input.buyers) {
    const email = clean(buyer.email)?.toLowerCase();
    if (!email) continue;
    byEmail.set(email, [...(byEmail.get(email) ?? []), buyer]);
  }
  const rfqsPerBuyer = new Map<string, number>();
  for (const rfq of input.rfqs ?? []) rfqsPerBuyer.set(rfq.buyer_id, (rfqsPerBuyer.get(rfq.buyer_id) ?? 0) + 1);
  const scope = input.ownerScope?.toLowerCase() ?? null;

  const rows: RegisteredBuyerRow[] = [];
  for (const account of input.accounts) {
    // Chỉ tính người mua đã đăng ký thành công: có mốc xác minh email.
    if (!account.verified_at) continue;
    const email = account.email.trim().toLowerCase();
    const records = [...(byEmail.get(email) ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    // Nhân viên sale chỉ thấy người mua có hồ sơ do mình phụ trách, như trang Buyer.
    if (scope !== null && !records.some((b) => (b.owner ?? "").trim().toLowerCase() === scope)) continue;
    const pick = (field: "contact_name" | "country" | "company") => records.map((b) => clean(b[field])).find(Boolean) ?? null;
    const categories = (account.introductions?.categories ?? [])
      .map((id) => input.categoryNames.get(id))
      .filter((name): name is string => Boolean(name));
    rows.push({
      id: account.id,
      email,
      name: pick("contact_name"),
      company: clean(account.company_name) ?? pick("company"),
      country: pick("country"),
      registered_at: account.created_at,
      verified_at: account.verified_at,
      last_seen_at: account.last_seen_at,
      categories,
      rfqCount: input.rfqs ? records.reduce((n, b) => n + (rfqsPerBuyer.get(b.id) ?? 0), 0) : null,
      buyerId: records[0]?.id ?? null,
    });
  }
  return rows.sort((a, b) => b.registered_at.localeCompare(a.registered_at) || a.email.localeCompare(b.email));
}

/** Tìm theo tên, công ty, email, quốc gia hoặc ngành (không phân biệt hoa thường, bỏ dấu). */
export function filterRegisteredBuyers(rows: RegisteredBuyerRow[], query: string | null | undefined): RegisteredBuyerRow[] {
  const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
  const q = fold((query ?? "").trim());
  if (!q) return rows;
  return rows.filter((row) => fold([row.name, row.company, row.email, row.country, ...row.categories].filter(Boolean).join(" ")).includes(q));
}
