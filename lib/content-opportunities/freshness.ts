/**
 * Chính sách kiểm tra lại nguồn theo loại dữ liệu.
 * Quá hạn kiểm tra lại (review_due) KHÔNG có nghĩa là thông tin sai; nó nghĩa là phải đối chiếu lại trước khi xuất bản.
 * Chỉ ngày hết hiệu lực thực tế (ví dụ chứng nhận đã hết hạn) mới làm nguồn thành "expired".
 */

export const EVIDENCE_KINDS = [
  "market_price",
  "moq",
  "lead_time",
  "product_spec",
  "supplier_info",
  "harvest_calendar",
  "technical_knowledge",
  "regulation",
  "certificate",
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  market_price: "Giá thị trường",
  moq: "MOQ",
  lead_time: "Thời gian giao hàng",
  product_spec: "Thông số sản phẩm",
  supplier_info: "Thông tin nhà cung cấp",
  harvest_calendar: "Lịch thu hoạch",
  technical_knowledge: "Kiến thức kỹ thuật",
  regulation: "Quy định pháp lý",
  certificate: "Chứng nhận",
};

export interface FreshnessRule {
  /** Số ngày trước khi cần kiểm tra lại. null = không theo ngày (xem mode). */
  reviewAfterDays: number | null;
  /** Đối chiếu lại trước khi xuất bản bất kể ngày. */
  reviewBeforePublish: boolean;
  /** Theo ngày hết hiệu lực thực tế của nguồn. */
  usesExpiryDate: boolean;
  /** Thông tin thương mại biến động: quá hạn thì chặn khẳng định cốt lõi cho đến khi đối chiếu lại. */
  commercial: boolean;
}

export const FRESHNESS_POLICY: Record<EvidenceKind, FreshnessRule> = {
  market_price: { reviewAfterDays: 7, reviewBeforePublish: false, usesExpiryDate: false, commercial: true },
  moq: { reviewAfterDays: 30, reviewBeforePublish: false, usesExpiryDate: false, commercial: true },
  lead_time: { reviewAfterDays: 30, reviewBeforePublish: false, usesExpiryDate: false, commercial: true },
  product_spec: { reviewAfterDays: 60, reviewBeforePublish: false, usesExpiryDate: false, commercial: false },
  supplier_info: { reviewAfterDays: 30, reviewBeforePublish: false, usesExpiryDate: false, commercial: true },
  harvest_calendar: { reviewAfterDays: 180, reviewBeforePublish: false, usesExpiryDate: false, commercial: false },
  technical_knowledge: { reviewAfterDays: 365, reviewBeforePublish: false, usesExpiryDate: false, commercial: false },
  regulation: { reviewAfterDays: null, reviewBeforePublish: true, usesExpiryDate: true, commercial: false },
  certificate: { reviewAfterDays: null, reviewBeforePublish: false, usesExpiryDate: true, commercial: false },
};

export interface FreshnessInput {
  kind: EvidenceKind;
  /** Ngày Vexim truy xuất nguồn (ISO). */
  retrievedAt: string;
  /** Ngày nguồn tự ghi cập nhật (ISO), nếu có. */
  sourceUpdatedAt?: string | null;
  /** Ngày hết hiệu lực thực tế (ví dụ chứng nhận), nếu có. */
  expiresAt?: string | null;
  /** Ngày có hiệu lực của thông tin, nếu khác ngày cập nhật. */
  effectiveFrom?: string | null;
  now: Date;
}

export type FreshnessState =
  | "current"
  | "review_due"
  | "review_before_publish"
  | "expired"
  | "unknown_date";

export interface FreshnessResult {
  state: FreshnessState;
  /** Ngày cần kiểm tra lại (ISO), null nếu không theo ngày. */
  reviewDueAt: string | null;
  /** Ngày hết hiệu lực thực tế, nếu có. */
  expiresAt: string | null;
  /** Có chặn khẳng định cốt lõi khi xuất bản không. */
  blocksCoreClaim: boolean;
  /** Câu tiếng Việt ngắn cho biên tập viên. */
  note: string;
}

const DAY_MS = 86_400_000;

function parseDate(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

export function assessFreshness(input: FreshnessInput): FreshnessResult {
  const rule = FRESHNESS_POLICY[input.kind];
  const now = input.now.getTime();
  const expiry = parseDate(input.expiresAt);
  const basis = parseDate(input.sourceUpdatedAt) ?? parseDate(input.effectiveFrom) ?? parseDate(input.retrievedAt);

  if (rule.usesExpiryDate && expiry !== null && expiry <= now) {
    return {
      state: "expired",
      reviewDueAt: null,
      expiresAt: input.expiresAt ?? null,
      blocksCoreClaim: true,
      note: "Đã hết hiệu lực. Không dùng làm bằng chứng cho đến khi có bản mới.",
    };
  }
  if (rule.reviewBeforePublish) {
    return {
      state: "review_before_publish",
      reviewDueAt: null,
      expiresAt: input.expiresAt ?? null,
      blocksCoreClaim: true,
      note: "Phải đối chiếu lại nguồn chính thức trước khi xuất bản. Cần chuyên gia duyệt.",
    };
  }
  if (rule.reviewAfterDays === null) {
    return {
      state: expiry === null ? "unknown_date" : "current",
      reviewDueAt: input.expiresAt ?? null,
      expiresAt: input.expiresAt ?? null,
      blocksCoreClaim: false,
      note: expiry === null ? "Chưa có ngày hết hiệu lực. Ghi rõ trước khi dùng." : "Còn hiệu lực đến ngày ghi trên nguồn.",
    };
  }
  if (basis === null) {
    return {
      state: "unknown_date",
      reviewDueAt: null,
      expiresAt: null,
      blocksCoreClaim: rule.commercial,
      note: "Chưa có ngày nguồn. Cần xác định ngày trước khi dùng.",
    };
  }
  const dueAt = basis + rule.reviewAfterDays * DAY_MS;
  if (dueAt <= now) {
    return {
      state: "review_due",
      reviewDueAt: new Date(dueAt).toISOString(),
      expiresAt: null,
      blocksCoreClaim: rule.commercial,
      note: rule.commercial
        ? "Đến hạn kiểm tra lại. Thông tin thương mại biến động: đối chiếu lại trước khi xuất bản."
        : "Đến hạn kiểm tra lại. Chưa có nghĩa là sai; đối chiếu lại khi xuất bản.",
    };
  }
  return {
    state: "current",
    reviewDueAt: new Date(dueAt).toISOString(),
    expiresAt: null,
    blocksCoreClaim: false,
    note: "Còn trong thời hạn kiểm tra lại.",
  };
}
