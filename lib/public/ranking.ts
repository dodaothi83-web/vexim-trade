/**
 * Xếp hạng lưới tự nhiên của marketplace.
 *
 * TỪ 12/2026: sàn dùng compareMarketplaceProducts / rankMarketplaceProducts — KHÔNG tầng xác
 * minh, KHÔNG điểm xác thực (MARKETPLACE_RANKING_WEIGHTS). Phần B2 và trustAlive bên dưới giữ
 * lại làm lịch sử và cho property test tái tạo thứ tự cũ; không trang công khai nào dùng nữa.
 *
 * Lịch sử GĐ2: nối evidence + bật trọng số đặc tả.
 *
 * Trước GĐ1 (lib/public/product-catalog.ts) chỉ sort:
 *   verificationCount DESC → tên A-Z (localeCompare mặc định) → thứ tự vào (sort ổn định).
 * docs/sponsored-listing-spec.md mục 5 giữ nguyên: lưới tự nhiên không luân phiên ngẫu
 * nhiên, không bán vị trí, mức xác minh trước, KHÔNG xếp theo giờ cập nhật.
 *
 * Đường ống 6 bậc của đặc tả xếp hạng:
 *   B0 cổng công khai  → loại cứng, giữ trong product-catalog (không phải xếp hạng)
 *   B1 bộ lọc buyer    → loại cứng, giữ ở tầng trang (grade/tỉnh/danh mục/từ khoá tìm kiếm)
 *   B2 tầng xác minh   → nhóm 3/2/1/0 — CỨNG: NCC 2/3 có dữ liệu đẹp đến mấy cũng
 *                        không vượt NCC 3/3. Không cộng dồn điểm qua tầng.
 *   B3 điểm chất lượng → 0-100, chỉ so SÁU TRONG CÙNG TÀNG. GĐ2: trang danh mục
 *                        truyền SPEC_RANKING_WEIGHTS (30/30/15/15/10).
 *   B4 xử lý hoà       → trang danh mục truyền `tieBreak`: thẻ cùng tầng, cùng điểm
 *                        luân phiên theo ngày (băm id + ngày). Không truyền thì tên A-Z.
 *   B5 xen kẽ NCC      → arrangeSupplierProducts (lib/public/supplier-product-order.ts).
 *
 * LỜI HỨA VẪN CÒN: với ZERO_RANKING_WEIGHTS, rankPublicCategoryProducts cho ra đúng
 * thứ tự của bộ so sánh cũ — scripts/check-marketplace-ranking.mjs chứng minh bằng
 * property test trên hoán vị ngẫu nhiên có hạt giống. Từ GĐ2 trang danh mục truyền
 * trọng số đặc tả một cách tường minh; hàm thuần vẫn tái tạo được xác thực cũ.
 *
 * Nguyên tắc chống gaming (đúng hạn của đặc tả):
 *   - Không dùng updated_at / độ mới của bản ghi để xếp hạng.
 *   - Không đếm ký tự, không điểm theo độ dài mô tả.
 *   - Mọi tín hiệu là boolean/tỷ lệ từ dữ liệu server đã có sẵn trên thẻ công khai.
 *   - Tiền chỉ mua vùng đẩy riêng; không tín hiệu nào ở đây đọc gói tài trợ.
 *   - Chứng nhận hết hạn chỉ TRỪ ĐIỂM trong tầng, không hạ tầng, không cổng ẩn —
 *     NCC thấy đường khắc phục (gia hạn giấy tờ) chứ không bị giấu khỏi kết quả.
 *
 * Module thuần: không import, không trạng thái, không đọc đồng hồ — "hôm nay" là
 * tham số do caller (server) truyền vào, giữ module deterministic giữa mọi lần dựng.
 */

/** Chỉ những trường thẻ công khai cần cho xếp hạng; PublicCategoryProduct thoả mãn cấu trúc này. */
export interface RankableProductCard {
  id: string;
  name: string;
  grade: string | null;
  quantityOffer?: { customGrade?: boolean };
  attributes: Record<string, string>;
  moq: string;
  /** null khi giá đang bị cổng ẩn (chưa opt-in / nhà cung cấp chưa đồng ý chia sẻ giá). */
  price: string | null;
  pricePoint: { value: number; unit: string | null; currency: string | null; updatedAt: string | null } | null;
  province: string;
  leadTimeDays: number | null;
  incoterm: string | null;
  oem: boolean;
  odm: boolean;
  samples: boolean;
  verificationCount: number;
  /**
   * Số bước xác minh CÒN HIỆU LỰC (0-3) — do caller tính từ evidence của NCC bằng
   * evidenceValidVerificationSteps. Thiếu/undefined (đường dẫn không xếp hạng) thì
   * tín hiệu tin cậy = 0: không tự suy "đã từng duyệt = còn hiệu lực".
   */
  evidenceValidSteps?: number | null;
  imagePaths: string[];
}

/**
 * Chỉ những trường chứng nhận cần cho việc đếm evidence còn hiệu lực; Certificate
 * thật (lib/types.ts) thoả mãn cấu trúc này. Dạng structural để module giữ tính thuần.
 */
export interface RankableCertificate {
  /** Duyệt trạng thái duyệt của luồng review; chỉ "approved" mới là chứng cứ. */
  review_status?: string | null;
  /** Nhân viên ẩn chứng nhận (đang xét lại/gỡ) — không còn là chứng cứ sống. */
  staff_hidden?: boolean;
  /** Ngày hết hạn YYYY-MM-DD; null = giấy tờ không có hạn. */
  valid_until?: string | null;
}

/** Trọng số 5 nhóm tín hiệu của B3. Tổng mục tiêu trong đặc tả = 100. */
export interface RankingWeights {
  /** Tin cậy còn hiệu lực: số bước xác minh còn chứng cứ sống (evidenceValidSteps trên thẻ). */
  trustAlive: number;
  /** Chào hàng có giá: giá công khai (opt-in sản phẩm + nhà cung cấp đồng ý chia sẻ giá). */
  offerAlive: number;
  /** Độ khớp có cấu trúc với bộ lọc buyer đang áp (grade/tỉnh); không lọc thì tính việc đã khai grade. */
  structuredMatch: number;
  /** Đầy đủ dữ liệu: grade, giá, MOQ, thời gian giao, incoterm, ảnh. */
  dataCompleteness: number;
  /** Dịch vụ: OEM / ODM / mẫu. */
  service: number;
}

/** GĐ1: mọi tín hiệu tắt — dùng để tái tạo thứ tự sort cũ (property test dựa vào đây). */
export const ZERO_RANKING_WEIGHTS: RankingWeights = {
  trustAlive: 0, offerAlive: 0, structuredMatch: 0, dataCompleteness: 0, service: 0,
};

/** Trọng số mục tiêu của đặc tả — GĐ2: trang danh mục truyền vào làm trọng số thật. */
export const SPEC_RANKING_WEIGHTS: RankingWeights = {
  trustAlive: 30, offerAlive: 30, structuredMatch: 15, dataCompleteness: 15, service: 10,
};

/**
 * Trọng số đang dùng trên sàn từ 12/2026 (chủ dự án quyết định 07/12/2026: "Equal visibility.
 * Transparent verification. Competitive capability."). Xác thực KHÔNG cộng điểm xếp hạng:
 * trustAlive = 0 và tầng xác minh B2 tắt (xem compareMarketplaceProducts). Thứ tự chỉ dựa vào
 * những gì mọi nhà cung cấp tự làm được, không tốn tiền: giá còn hiệu lực, khớp bộ lọc, hồ sơ
 * đầy đủ, dịch vụ. Xác thực chỉ còn ở nhãn Verified, bảng chi tiết và bộ lọc của người mua.
 */
export const MARKETPLACE_RANKING_WEIGHTS: RankingWeights = {
  trustAlive: 0, offerAlive: 30, structuredMatch: 15, dataCompleteness: 15, service: 10,
};

/** Tuỳ chọn của bộ so sánh. `verificationTier: false` tắt tầng xác minh cứng (B2). */
export interface RankingOptions {
  verificationTier?: boolean;
}

/** Bối cảnh optional cho B3; các tín hiệu không cần ngữ cảnh thì tự đọc từ thẻ. */
export interface RankingContext {
  /** Bộ lọc buyer đang áp sau B1. */
  filter?: { grade?: string | null; province?: string | null };
}

export const MAX_VERIFICATION_STEPS = 3;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Đếm số bước xác minh CÒN HIỆU LỰC từ evidence của NCC — thuần, "hôm nay" là tham số.
 *
 * Quy tắc (chốt GĐ2, quyết định 2 — trừ điểm, KHÔNG cổng ẩn):
 *   - L2/L3 là xác minh theo sự kiện (bằng chứng giao hàng, hồ sơ nhà máy đã duyệt):
 *     đã duyệt là còn hiệu lực, dữ liệu không có khái niệm hết hạn.
 *   - Xác thực doanh nghiệp L1 dựa trên GCN ĐKKD. Tách biệt với quyết định đó, nếu NCC
 *     có chứng nhận đã duyệt và TẤT CẢ đều quá hạn thì trừ một tín hiệu xếp hạng; việc này
 *     không thu hồi hay thay đổi kết quả xác thực doanh nghiệp L1.
 *   - Fail-open có chủ đích: NCC legacy được duyệt L1 khi chưa có chứng nhận đã duyệt,
 *     hoặc lỗi đọc CSDL ở caller, thì giữ nguyên số bước — hết hạn là tín hiệu xếp hạng,
 *     không phải lý do giấu NCC khỏi lưới. Cổng hiển thị công khai vẫn là chuyện của
 *     publicSupplierCertificates (publicly_visible, file media, holder...), còn đây
 *     chỉ đo độ tin cậy.
 *   - valid_until null hoặc sai dạng ISO: coi như còn hạn (không trừ) — không phạt
 *     NCC vì dữ liệu ngày bị thiếu/sai định dạng.
 *   - staff_hidden: chứng nhận bị nhân viên ẩn không còn là chứng cứ sống; nếu ẩn
 *     hết thì rơi về nhánh "không còn chứng nhận nào đếm được" → fail-open.
 */
export function evidenceValidVerificationSteps(
  approvedSteps: readonly number[],
  certificates: readonly RankableCertificate[],
  today: string,
): number {
  const count = approvedSteps.length;
  if (!approvedSteps.includes(1)) return count;
  const countable = certificates.filter((c) =>
    c != null && c.review_status === "approved" && c.staff_hidden !== true);
  if (countable.length === 0) return count;
  const alive = countable.some((c) =>
    !c.valid_until || !ISO_DATE.test(c.valid_until) || c.valid_until >= today);
  return alive ? count : Math.max(0, count - 1);
}

/** B2 — tầng xác minh: cao hơn luôn thắng, bất kể điểm. */
export function rankingTier(card: Pick<RankableProductCard, "verificationCount">): number {
  return card.verificationCount;
}

const clamp01 = (ratio: number) => Math.max(0, Math.min(1, ratio));

/**
 * Tin cậy còn hiệu lực — tính từ evidenceValidSteps của từng thẻ (caller điền theo
 * NCC bằng evidenceValidVerificationSteps). Thẻ không có dữ liệu evidence thì tín
 * hiệu bằng 0 — không tự suy "đã từng duyệt = còn hiệu lực".
 */
export function trustAliveSignal(card: RankableProductCard): number {
  return clamp01((card.evidenceValidSteps ?? 0) / MAX_VERIFICATION_STEPS);
}

/**
 * Chào hàng có giá công khai. Trường `price` chỉ khác null khi cổng giá đã thoả:
 * opt-in sản phẩm + nhà cung cấp đồng ý chia sẻ giá (xem publicProductPrice trong
 * lib/public/product-selection.ts). Giá không có hạn dùng theo thời gian: nhà cung
 * cấp tự cập nhật, người mua thấy ngày cập nhật.
 */
export function offerAliveSignal(card: RankableProductCard): number {
  return card.price != null ? 1 : 0;
}

/**
 * Độ khớp có cấu trúc. Có bộ lọc buyer thì khớp theo grade/tỉnh (khớp mới có điểm);
 * không có bộ lọc thì thưởng việc đã khai grade có cấu trúc thay vì tên gõ tay.
 */
export function structuredMatchSignal(card: RankableProductCard, context?: RankingContext): number {
  const grade = context?.filter?.grade ?? null;
  const province = context?.filter?.province ?? null;
  const structuredGrade = card.quantityOffer?.customGrade ? null : card.grade;
  if (grade == null && province == null) return structuredGrade != null ? 1 : 0;
  const checks: boolean[] = [];
  if (grade != null) checks.push(structuredGrade === grade);
  if (province != null) checks.push(card.province === province);
  return checks.length ? checks.filter(Boolean).length / checks.length : 0;
}

/**
 * Đầy đủ dữ liệu — đúng nhóm "điểm hồ sơ" trong đặc tả: tính server-side từ các
 * trường có cấu trúc, KHÔNG đếm ký tự mô tả. Thiếu mục nào thì NCC thấy lời nhắc
 * "còn thiếu N mục" ở cổng NCC (GĐ2), không hiện vòng tròn 0-5 hay sao.
 */
export function dataCompletenessSignal(card: RankableProductCard): number {
  const checks = [
    card.grade != null,
    card.price != null,
    !!card.moq && card.moq !== "On request",
    card.leadTimeDays != null,
    card.incoterm != null,
    card.imagePaths.length > 0,
  ];
  return checks.filter(Boolean).length / checks.length;
}

/** Dịch vụ: OEM / ODM / cung mẫu. */
export function serviceSignal(card: RankableProductCard): number {
  return (Number(card.oem) + Number(card.odm) + Number(card.samples)) / 3;
}

/** B3 — tổng điểm theo trọng số; chỉ có ý nghĩa so sánh TRONG CÙNG TẦNG (B2 đã chặn trước). */
export function rankingScore(card: RankableProductCard, weights: RankingWeights, context?: RankingContext): number {
  return weights.trustAlive * trustAliveSignal(card) +
    weights.offerAlive * offerAliveSignal(card) +
    weights.structuredMatch * structuredMatchSignal(card, context) +
    weights.dataCompleteness * dataCompletenessSignal(card) +
    weights.service * serviceSignal(card);
}

/**
 * Luân phiên khi hoà hoàn toàn (B4). Chỉ những thẻ CÙNG TẦNG và CÙNG ĐIỂM mới đổi
 * chỗ cho nhau; thẻ điểm cao hơn không bao giờ bị xếp dưới. Thay cho tên A-Z, vì xếp
 * theo tên làm nhà cung cấp có tên bắt đầu bằng chữ A luôn đứng đầu và khuyến khích
 * đổi tên sản phẩm để leo hạng.
 *
 * Trang danh mục xoay theo NGÀY (UTC) để phân trang và việc so sánh trong một buổi
 * không bị đảo giữa chừng. Thứ tự mỗi ngày là băm (id + ngày), không xoay vòng tròn,
 * nên không ai bị khoá vào một thứ trong tuần. "Ngày" do caller truyền vào: module
 * vẫn không đọc đồng hồ.
 */
export interface RankingTieBreak {
  /** Mã cửa sổ luân phiên, ví dụ categoryTieWindow(Date.now()). */
  window: number;
}

/** Độ dài cửa sổ luân phiên khi hoà ở trang danh mục, tính bằng giờ. */
export const CATEGORY_TIE_ROTATION_HOURS = 24;

/** Mã cửa sổ luân phiên khi hoà ở trang danh mục tại thời điểm `nowMs`. */
export function categoryTieWindow(nowMs: number, hours: number = CATEGORY_TIE_ROTATION_HOURS): number {
  return Math.floor(nowMs / (Math.max(1, Math.trunc(hours)) * 3_600_000));
}

/** Khoá luân phiên của một thẻ: FNV-1a rồi trộn fmix32 để các chuỗi chỉ khác đuôi vẫn tản đều. */
export function rankingTieKey(id: string, window: number): number {
  let value = fnv1a(`${id}:${window}`);
  value ^= value >>> 16;
  value = Math.imul(value, 0x85ebca6b);
  value ^= value >>> 13;
  value = Math.imul(value, 0xc2b2ae35);
  value ^= value >>> 16;
  return value >>> 0;
}

/**
 * Bộ so sánh đầy đủ: tầng → điểm → (luân phiên khi có `tieBreak`, không thì tên A-Z) → giữ thứ tự vào.
 * Với ZERO_RANKING_WEIGHTS, hai bậc đầu trung hoà (điểm mọi thẻ = 0) nên kết quả
 * rơi về đúng `b.verificationCount - a.verificationCount || a.name.localeCompare(b.name)`
 * của product-catalog hôm nay — kể cả hành vi sort ổn định khi trùng hoàn toàn.
 */
export function compareRankedProducts<T extends RankableProductCard>(
  a: T, b: T, weights: RankingWeights = ZERO_RANKING_WEIGHTS, context?: RankingContext, tieBreak?: RankingTieBreak,
  options?: RankingOptions,
): number {
  if (options?.verificationTier !== false) {
    const tier = rankingTier(b) - rankingTier(a);
    if (tier !== 0) return tier;
  }
  const score = rankingScore(b, weights, context) - rankingScore(a, weights, context);
  if (score !== 0) return score;
  if (tieBreak) {
    const rotated = rankingTieKey(a.id, tieBreak.window) - rankingTieKey(b.id, tieBreak.window);
    if (rotated !== 0) return rotated;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }
  return a.name.localeCompare(b.name);
}

/**
 * Bộ so sánh của sàn: không tầng xác minh, trọng số MARKETPLACE_RANKING_WEIGHTS (xác thực = 0).
 * Trang danh mục, tìm kiếm, gợi ý tương tự và danh sách gộp đều dùng hàm này.
 */
export function compareMarketplaceProducts<T extends RankableProductCard>(
  a: T, b: T, context?: RankingContext, tieBreak?: RankingTieBreak,
): number {
  return compareRankedProducts(a, b, MARKETPLACE_RANKING_WEIGHTS, context, tieBreak, { verificationTier: false });
}

/** Xếp hạng của sàn — thuần: không đổi mảng đầu vào. */
export function rankMarketplaceProducts<T extends RankableProductCard>(
  cards: readonly T[], context?: RankingContext, tieBreak?: RankingTieBreak,
): T[] {
  return [...cards].sort((a, b) => compareMarketplaceProducts(a, b, context, tieBreak));
}

/** Xếp hạng lưới tự nhiên — thuần: không đổi mảng đầu vào. */
export function rankPublicCategoryProducts<T extends RankableProductCard>(
  cards: readonly T[], weights: RankingWeights = ZERO_RANKING_WEIGHTS, context?: RankingContext, tieBreak?: RankingTieBreak,
): T[] {
  return [...cards].sort((a, b) => compareRankedProducts(a, b, weights, context, tieBreak));
}

/**
 * Băm ổn định FNV-1a 32-bit: cùng chuỗi luôn ra cùng số, trên mọi máy. Dùng cho
 * luân phiên khi hoà (rankingTieKey); không có `tieBreak` thì bộ so sánh vẫn xếp
 * theo tên như cũ, giữ lời hứa tái tạo thứ tự cũ với ZERO_RANKING_WEIGHTS.
 */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
