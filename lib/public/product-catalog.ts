import type { PublicL2Scope } from "@/lib/verification-status";
import { categoryPathOf, certificateLabelsForProducts } from "@/lib/public/certificate-badges";
import { readCategoryCertificateData, type CategoryCertificateData } from "@/lib/public/category-certificate-data";
import "server-only";

import { unstable_cache } from "next/cache";
import * as Sentry from "@sentry/nextjs";
import { packCatalogBase, unpackCatalogBase, encodeCachePayload, decodeCachePayload, slimSupplierCards, cacheSizeAlert } from "@/lib/public/catalog-cache-codec";
import { getStore } from "@/lib/db";
import { publicProductAttributes } from "@/lib/product-attributes";
import { isExpired, productReadiness } from "@/lib/media/readiness";
import { publicImagePath, publicSupplierImagePath } from "@/lib/media/public-image-path";
import { listPublicSuppliers, type PublicSupplierCard } from "@/lib/public/catalog";
import { supplierPublicName } from "@/lib/public/supplier-name";
import { isSyntheticSupplier } from "@/lib/public/supplier-seo";
import { isTestOnlyProduct, productBelongsToCategory, productPriceBlockers, productReviewApproved, publicProductCategorySlug, publicProductPrice, publicProductPricePoint, withoutDirectContacts } from "@/lib/public/product-selection";
import { resolveGrade } from "@/lib/public/grade-resolution";
import {
  formatLeadTimeBuyer,
  formatStructuredMoqBuyer,
  isMoqUnit,
  projectPublicGradeData,
  type MoqUnit,
  type PublicProductGradeRow,
} from "@/lib/products/grade-pricing";
import { categoryTieWindow, evidenceValidVerificationSteps, rankMarketplaceProducts } from "@/lib/public/ranking";
import { publicProductTitle } from "@/lib/public/display-name";
import { publicProductMoqDisplay, publicProductPlaceDisplay, publicProductPriceDisplay, UNSPECIFIED_SOURCING_REGION } from "@/lib/public/product-detail-display";
import type { Certificate, Category, MediaAsset, SupplierProduct, VerificationLevel } from "@/lib/types";

/**
 * Approved quantity prices are part of the buyer catalogue now that suppliers publish
 * through the quantity flow. The old rollout flag survives only as an escape hatch:
 * `VEXIM_QUANTITY_BUYER_PREVIEW=false` turns the projection off.
 */
async function quantityPriceProjectionEnabled(): Promise<boolean> {
  return process.env.VEXIM_QUANTITY_BUYER_PREVIEW !== "false";
}

/**
 * Áp giá theo số lượng đã duyệt lên thẻ, đúng như danh mục công khai. Dùng ở nơi khác
 * cần đọc giá/MOQ người mua thấy (ví dụ điều kiện gói đẩy) mà không dựng cả danh mục.
 */
export async function projectPublicProductPrices(records: PublicProductRecord[]): Promise<PublicProductRecord[]> {
  return await quantityPriceProjectionEnabled()
    ? (await import("@/lib/public/quantity-catalog-legacy-preview")).projectQuantityCatalogPreview(records)
    : records;
}

/** The client receives only a public projection — never supplier contacts, private media or internal notes. */
export interface PublicCategoryProduct {
  id: string;
  name: string;
  grade: string | null;
  /** Standard grades declared on the product (used for filters and search). Custom grades are excluded. */
  grades: string[];
  /** Standard grades strictly from the Grade & giá table in canonical category order (never inferred from product name). */
  cardGrades: string[];
  hasGradeRows: boolean;
  /** Per-grade commercial rows for buyer PDP / comparison (prices redacted unless price gates pass). */
  gradeRows: PublicProductGradeRow[];
  /** Per-standard-grade price points for the category reference price range strip. */
  gradePricePoints: Array<{
    grade: string;
    value: number;
    highValue: number | null;
    unit: string | null;
    currency: string | null;
    updatedAt: string | null;
  }>;
  attributes: Record<string, string>;
  moq: string;
  moqUnit: MoqUnit | null;
  moqMtEquivalent: number | null;
  price: string | null;
  /** Only present in the opt-in, approved quantity pricing preview. */
  quantityOffer?: import("@/lib/products/quantity-public-projection").PublicQuantityOffer;
  /** Số liệu thô để tính khoảng giá tham khảo; null khi giá chưa được phép công khai. */
  pricePoint: { value: number; highValue?: number | null; unit: string | null; currency: string | null; updatedAt: string | null } | null;
  /** Hồ sơ demo không được tham gia vào khoảng giá thị trường. */
  isDemoSupplier: boolean;
  province: string;
  /** Saved product English only; empty when this product's source has not been translated. */
  rawMaterialRegion: string;
  inputMaterialOrigin: string;
  verificationCount: number;
  verificationSteps: VerificationLevel[];
  /** Tên chứng nhận đã duyệt áp cho sản phẩm (HACCP, ISO 22000…), hiện trên thẻ. */
  certificates?: string[];
  l2Scope?: PublicL2Scope;
  /**
   * Số bước xác minh còn hiệu lực (0-3): L2/L3 đã duyệt là còn; L1 chỉ còn khi NCC
   * có chứng nhận đã duyệt còn hạn (hoặc không có chứng nhận nào để đối chiếu —
   * NCC legacy). Chỉ dùng cho xếp hạng, không phải cổng hiển thị.
   */
  evidenceValidSteps: number;
  supplierName: string;
  supplierId: string;
  supplierSlug: string | null;
  supplierProfileImage: string | null;
  supplierFoundedYear: number | null;
  leadTimeDays: number | null;
  leadTimeText: string;
  incoterm: string | null;
  oem: boolean;
  odm: boolean;
  samples: boolean;
  /**
   * Từ khoá nhà cung cấp tự khai (tiếng Anh, chữ thường) để người mua tìm thấy
   * sản phẩm. Chỉ dùng cho tìm kiếm/gợi ý; KHÔNG phải điều kiện công bố sản phẩm.
   */
  keywords: string[];
  isDemo: boolean;
  imagePaths: string[];
  cardImagePath: string | null;
  /** A proven form manifest determines image order in the quantity preview. */
  usesFormGallery?: boolean;
  imageThumbnailPaths?: string[];
}

export function shareableProductImages(media: MediaAsset[], productId: string, featuredMediaId?: string | null, limit = 6, thumbnail = false): string[] {
  return media.filter((m) => m.owner_type === "product" && m.product_id === productId &&
    m.kind === "image" && m.audience === "buyer" && m.storage_path && !isExpired(m))
    .sort((a, b) => Number(b.id === featuredMediaId) - Number(a.id === featuredMediaId) ||
      a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
    .map((m) => publicImagePath(m, thumbnail ? "card" : "detail")!)
    .slice(0, limit);
}

export function projectPublicCategoryProduct(
  p: SupplierProduct,
  s: PublicSupplierCard,
  category: Category,
  media: MediaAsset[],
  evidenceValidSteps?: number,
): PublicCategoryProduct {
  const images = shareableProductImages(media, p.id, p.featured_media_id);
  // A product marked ready can have only a catalogue; in that case show a neutral placeholder.
  const attributes = publicProductAttributes(category, p.specs);
  const tradeEnglish = p.translation_meta?.fields;
  const priceVisible = productPriceBlockers(p, s).length === 0;
  const gradeData = projectPublicGradeData(p, category, {
    canShowPrice: priceVisible,
    sanitizeText: withoutDirectContacts,
    translateMoq: (moq) => publicProductMoqDisplay(moq),
    fallbackMoq: p.moq,
    fallbackUpdatedAt: p.updated_at,
  });
  const legacyGrade = resolveGrade({
    name: p.name, spec: p.spec, categorySlug: category.slug, attributes,
  }).value;
  const primaryGrade = gradeData.hasGradeRows
    ? gradeData.primaryGrade
    : legacyGrade;
  const grades = gradeData.hasGradeRows
    ? gradeData.standardGrades
    : (legacyGrade ? [legacyGrade] : []);
  const firstGradePoint = gradeData.gradePricePoints[0] ?? null;
  const legacyPricePoint = publicProductPricePoint(p, s);
  const effectivePricePoint = gradeData.hasGradeRows
    ? (firstGradePoint ?? legacyPricePoint)
    : legacyPricePoint;
  const rawFallbackPrice = publicProductPrice(p, s);
  const normalizedFallbackPrice = rawFallbackPrice ? publicProductPriceDisplay(rawFallbackPrice) : null;
  const effectivePrice = gradeData.summaryPrice ?? normalizedFallbackPrice;
  const specWeight = p.specs && typeof p.specs === "object" && typeof (p.specs as Record<string, unknown>).moq_unit_weight_kg === "number"
    ? ((p.specs as Record<string, unknown>).moq_unit_weight_kg as number)
    : null;
  const legacyStructuredMoq = typeof p.moq_qty === "number" && p.moq_qty > 0 && isMoqUnit(p.moq_unit)
    ? formatStructuredMoqBuyer(p.moq_qty, p.moq_unit, specWeight)
    : "";
  const hasStructuredMoq = p.moq_qty != null || p.moq_unit != null;
  const fallbackMoqDisplay = hasStructuredMoq ? (legacyStructuredMoq || "On request") : (publicProductMoqDisplay(p.moq) || "On request");
  const effectiveMoq = gradeData.hasGradeRows
    ? (gradeData.gradeRows.find((r) => r.moq !== "On request")?.moq ?? "On request")
    : fallbackMoqDisplay;
  const effectiveIncoterm = gradeData.hasGradeRows
    ? (gradeData.gradeRows[0]?.incoterm ?? p.incoterm ?? null)
    : (p.incoterm ?? null);
  // `province` is the product's sourcing region (raw_material_region), NOT the
  // supplier's registered address (supplierProvinceDisplay). The two are often
  // different — a Hanoi-registered trading company's cashew kernels may actually
  // be sourced from Dong Nai — and buyers filtering/comparing by location care
  // about the latter. Products whose supplier hasn't filled this in yet fall back
  // to UNSPECIFIED_SOURCING_REGION rather than silently showing the company's
  // address, so the gap stays visible until the supplier updates the product.
  const rawMaterialRegionDisplay = publicProductPlaceDisplay(tradeEnglish?.raw_material_region);
  return {
    // Tên công khai: bản soạn sẵn nếu có, không thì tên gốc. Danh mục vẫn
    // suy từ tên gốc (productBelongsToCategory ở trên), không suy từ tên này.
    id: p.id, name: withoutDirectContacts(publicProductTitle(p)),
    grade: primaryGrade,
    grades,
    cardGrades: gradeData.cardGrades,
    hasGradeRows: gradeData.hasGradeRows,
    gradeRows: gradeData.gradeRows,
    gradePricePoints: !s.is_demo ? gradeData.gradePricePoints : [],
    attributes,
    moq: effectiveMoq,
    moqUnit: gradeData.moqUnit,
    moqMtEquivalent: gradeData.moqMtEquivalent,
    price: effectivePrice,
    pricePoint: effectivePricePoint,
    isDemoSupplier: !!s.is_demo,
    province: rawMaterialRegionDisplay || UNSPECIFIED_SOURCING_REGION,
    rawMaterialRegion: rawMaterialRegionDisplay,
    inputMaterialOrigin: tradeEnglish?.input_material_origin?.trim() || "",
    verificationCount: s.approved_verification_steps.length, verificationSteps: s.approved_verification_steps,
    l2Scope: s.approved_l2_scope ?? null,
    evidenceValidSteps: evidenceValidSteps ?? s.approved_verification_steps.length,
    supplierName: withoutDirectContacts(supplierPublicName(s)),
    supplierId: s.id, supplierSlug: s.slug || null, supplierProfileImage: publicSupplierImagePath(s, "profile"), supplierFoundedYear: s.founded_year ?? null,
    leadTimeDays: p.lead_time_days ?? null, leadTimeText: formatLeadTimeBuyer(p), incoterm: effectiveIncoterm, oem: !!p.oem, odm: !!p.odm, samples: !!p.samples,
    isDemo: !!s.is_demo,
    // Giữ tại chỗ, không import thêm: form đã chuẩn hoá từ khoá khi lưu; ở đây chỉ
    // lọc rác và cắt đúng 3 từ để bản ghi cũ hoặc cột chưa có không làm vỡ trang.
    keywords: Array.isArray(p.keywords)
      ? p.keywords.filter((keyword): keyword is string => typeof keyword === "string" && keyword.trim().length > 0)
        .map((keyword) => keyword.trim()).slice(0, 3)
      : [],
    imagePaths: images,
    cardImagePath: shareableProductImages(media, p.id, p.featured_media_id, 1, true)[0] ?? null,
  };
}

/** Server-only snapshot for callers that need the same gated catalogue across several categories. */
export interface PublicProductCatalogSnapshot {
  suppliers: PublicSupplierCard[];
  products: SupplierProduct[];
  categories: Category[];
  /** Each product's category uses the same rules and category list for this request. */
  categoryByProduct: Map<string, string | null>;
  /** Request-scoped promises only; raw evidence stays on the server. */
  mediaByProduct: Map<string, Promise<MediaAsset[]>>;
  certificatesBySupplier: Map<string, Promise<Certificate[]>>;
  /** Chứng nhận trên thẻ: đọc một lần cho mọi nhà cung cấp công khai của lượt tải. */
  certificateBadgeData?: Promise<import("@/lib/public/category-certificate-data").CategoryCertificateData>;
}

/**
 * Phần nặng nhất của trang danh mục/sản phẩm: liệt kê TOÀN BỘ nhà cung cấp + sản phẩm +
 * danh mục rồi lọc/xếp hạng công khai (listPublicSuppliers) — giống hệt chi phí mà trang chủ
 * từng trả trên mỗi request. Trang danh mục (app/(public)/products/[slug]/page.tsx) vẫn phải
 * render động (kiểm tra `isStaff` để cho xem trước danh mục nháp — một tính năng có thật,
 * không chỉ là hiển thị), nên không dùng ISR ở tầng trang được; bọc riêng phần tính toán này
 * bằng unstable_cache để nhiều request (nhiều danh mục, nhiều người xem) trong cùng 1 giờ
 * dùng chung một kết quả thay vì mỗi request tự liệt kê + xếp hạng lại từ đầu.
 *
 * Lưu ý: unstable_cache yêu cầu kết quả tuần tự hoá được (JSON) — vì vậy chỉ cache ba mảng dữ
 * liệu thô (suppliers/products/categories), KHÔNG cache cả snapshot gồm các Map<string,
 * Promise<...>> (categoryByProduct/mediaByProduct/certificatesBySupplier) vốn được tạo mới,
 * rỗng, cho từng lượt gọi để dùng làm bộ nhớ đệm NỘI BỘ của một request.
 */
/** Mỗi cache báo tối đa một lần mỗi 6 giờ trên một tiến trình server, để không tốn quota Sentry. */
const CACHE_ALERT_INTERVAL_MS = 6 * 60 * 60 * 1000;
const lastCacheAlertAt = new Map<string, number>();

/**
 * Đo dung lượng thật của mục cache mỗi lần tạo lại (tối đa 1 giờ một lần). Khi chạm 60% giới hạn
 * 2 MB của Vercel thì ghi log và gửi Sentry, để kịp chia nhỏ cache trước khi Vercel âm thầm
 * ngừng lưu. Chỉ đo và báo, không thay đổi dữ liệu trả về.
 */
export function watchCacheSize(name: string, payload: string): string {
  try {
    const alert = cacheSizeAlert(name, payload);
    if (!alert) return payload;
    const now = Date.now();
    if (now - (lastCacheAlertAt.get(name) ?? 0) < CACHE_ALERT_INTERVAL_MS) return payload;
    lastCacheAlertAt.set(name, now);
    console.warn(`[cache-size] ${alert.message} (${alert.bytes} bytes, ${alert.percent}%)`);
    Sentry.captureMessage(alert.message, {
      level: alert.level,
      tags: { cache: name },
      extra: { bytes: alert.bytes, percent: alert.percent },
    });
  } catch {
    // Đo/báo lỗi thì bỏ qua: không bao giờ được làm hỏng trang công khai.
  }
  return payload;
}

const getCachedPublicCatalogPayload = unstable_cache(
  async () => {
    const store = getStore();
    const [rawSuppliers, products, categories] = await Promise.all([
      store.listSuppliers(), store.listProducts(), store.listCategories({ publishedOnly: false }),
    ]);
    const suppliers = await listPublicSuppliers({ source: { suppliers: rawSuppliers, products, categories } });
    // Đóng gói gọn và nén để mục cache luôn dưới giới hạn 2 MB của Vercel (xem catalog-cache-codec.ts).
    return watchCacheSize("public-catalog-snapshot", packCatalogBase({ suppliers, products, categories }));
  },
  ["public-catalog-snapshot-v2"],
  { revalidate: 3600, tags: ["public-catalog"] },
);

async function getCachedPublicCatalogBase(): Promise<{ suppliers: PublicSupplierCard[]; products: SupplierProduct[]; categories: Category[] }> {
  return unpackCatalogBase<PublicSupplierCard, SupplierProduct, Category>(await getCachedPublicCatalogPayload());
}

export async function loadPublicProductCatalogSnapshot(options?: { categories?: Category[] }): Promise<PublicProductCatalogSnapshot> {
  let suppliers: PublicSupplierCard[];
  let products: SupplierProduct[];
  let categories: Category[];
  if (options?.categories) {
    // Gọi với danh mục đã biết sẵn (ví dụ danh sách danh mục của trang khác đã tải) — giữ
    // nguyên hành vi cũ, không đi qua lớp cache theo "danh mục mặc định" ở trên.
    const store = getStore();
    const [rawSuppliers, allProducts] = await Promise.all([store.listSuppliers(), store.listProducts()]);
    categories = options.categories;
    products = allProducts;
    suppliers = await listPublicSuppliers({ source: { suppliers: rawSuppliers, products, categories } });
  } else {
    ({ suppliers, products, categories } = await getCachedPublicCatalogBase());
  }
  return { suppliers, products, categories, categoryByProduct: new Map(), mediaByProduct: new Map(), certificatesBySupplier: new Map() };
}

/**
 * Danh sách nhà cung cấp công khai từ cùng bản cache 1 giờ của trang chủ/danh mục. Dùng cho
 * trang chỉ đọc (hồ sơ nhà cung cấp, sitemap, form RFQ); thao tác ghi vẫn dùng listPublicSuppliers().
 */
export async function listCachedPublicSuppliers(): Promise<PublicSupplierCard[]> {
  return (await getCachedPublicCatalogBase()).suppliers;
}

/** Share a single in-flight batch among overlapping categories in the same request. */
async function cachedByOwner<T>(
  ids: readonly string[], cache: Map<string, Promise<T[]>>,
  read: (ids: string[]) => Promise<T[]>, owner: (row: T) => string | null | undefined,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  const missing = unique.filter((id) => !cache.has(id));
  if (missing.length) {
    const grouped = read(missing).then((rows) => {
      const map = new Map<string, T[]>();
      for (const row of rows) {
        const id = owner(row);
        if (!id) continue;
        const group = map.get(id) ?? [];
        if (!map.has(id)) map.set(id, group);
        group.push(row);
      }
      return map;
    });
    for (const id of missing) cache.set(id, grouped.then((map) => map.get(id) ?? []));
  }
  return (await Promise.all(unique.map((id) => cache.get(id)!))).flat();
}

export async function listPublicCategoryProducts(category: Category, options?: {
  today?: string;
  snapshot?: PublicProductCatalogSnapshot;
  /** Nhận dữ liệu chứng nhận đã đọc cho danh sách này (trang sản phẩm dùng lại, không đọc lần nữa). */
  onCertificateData?: (data: Promise<CategoryCertificateData>) => void;
}): Promise<PublicCategoryProduct[]> {
  const store = getStore();
  const snapshot = options?.snapshot ?? await loadPublicProductCatalogSnapshot();
  const { suppliers, products: allProducts, categories: knownCategories } = snapshot;
  // "Hôm nay" do server truyền vào (chuỗi YYYY-MM-DD UTC) — module xếp hạng thuần không
  // đọc đồng hồ; check script bơm ngày cố định để assert được kết quả.
  const today = options?.today ?? new Date().toISOString().slice(0, 10);
  const byId = new Map(suppliers.map((s) => [s.id, s]));
  const categoryFor = (product: SupplierProduct) => {
    if (!snapshot.categoryByProduct.has(product.id)) {
      snapshot.categoryByProduct.set(product.id, publicProductCategorySlug(product, knownCategories));
    }
    return snapshot.categoryByProduct.get(product.id);
  };
  const candidates = allProducts.filter((p) =>
    byId.has(p.supplier_id) &&
    // A published test profile can be inspected at its own URL, but is not a market listing.
    (!isSyntheticSupplier(byId.get(p.supplier_id)!) || byId.get(p.supplier_id)?.is_demo) &&
    productReviewApproved(p) && !isTestOnlyProduct(p.name) &&
    (p.ready_for_buyer || byId.get(p.supplier_id)?.is_demo) &&
    categoryFor(p) === category.slug);
  // Ảnh và giấy chứng nhận không phụ thuộc nhau: đọc cùng lúc thay vì đợi lần lượt.
  const mediaRead = cachedByOwner(candidates.map((p) => p.id), snapshot.mediaByProduct,
    (ids) => store.listMediaForProducts(ids), (asset) => asset.product_id);
  // Only L1 needs the existing certificate validity check. Failed pages must be
  // surfaced, not treated as "no certificates" and silently change ranking.
  // Đọc giấy của mọi nhà cung cấp trong danh mục trong cùng một lượt: kết quả dùng lại cho
  // chứng nhận trên thẻ bên dưới (trước đây đọc hai lần). Nhà cung cấp chưa có L1 thì
  // evidenceValidVerificationSteps bỏ qua giấy, nên thứ hạng không đổi.
  const certificateSupplierIds = [...new Set(candidates.map((p) => p.supplier_id))];
  const certificateRead = cachedByOwner(certificateSupplierIds, snapshot.certificatesBySupplier, async (ids) => {
    if (typeof store.listCertificatesForSuppliers === "function") return store.listCertificatesForSuppliers(ids);
    const rows: Certificate[] = [];
    for (let i = 0; i < ids.length; i += 40) {
      rows.push(...(await Promise.all(ids.slice(i, i + 40).map((id) => store.listCertificates(id)))).flat());
    }
    return rows;
  }, (cert) => cert.supplier_id);
  const [media, certificates] = await Promise.all([mediaRead, certificateRead]);
  const byProduct = new Map<string, MediaAsset[]>();
  for (const asset of media) {
    if (!asset.product_id) continue;
    const group = byProduct.get(asset.product_id) ?? [];
    if (!byProduct.has(asset.product_id)) byProduct.set(asset.product_id, group);
    group.push(asset);
  }
  const certsBySupplier = new Map<string, Certificate[]>();
  for (const cert of certificates) {
    const group = certsBySupplier.get(cert.supplier_id) ?? [];
    if (!certsBySupplier.has(cert.supplier_id)) certsBySupplier.set(cert.supplier_id, group);
    group.push(cert);
  }
  const evidenceBySupplier = new Map(suppliers.map((s) =>
    [s.id, evidenceValidVerificationSteps(s.approved_verification_steps, certsBySupplier.get(s.id) ?? [], today)]));
  // Xếp hạng (12/2026): xác thực không cộng điểm, không tầng (rankMarketplaceProducts).
  // Bậc xen kẽ NCC (arrangeSupplierProducts) và cổng công khai giữ nguyên chỗ cũ.
  const readyRecords = candidates.filter((p) => byId.get(p.supplier_id)?.is_demo || productReadiness(byProduct.get(p.id) ?? []).ready)
    .map((product) => ({
      product, supplier: byId.get(product.supplier_id)!, category, media: byProduct.get(product.id) ?? [],
      card: projectPublicCategoryProduct(product, byId.get(product.supplier_id)!, category, byProduct.get(product.id) ?? [], evidenceBySupplier.get(product.supplier_id)!),
    }));
  const projected = await quantityPriceProjectionEnabled()
    ? await (await import("@/lib/public/quantity-catalog-legacy-preview")).projectQuantityCatalogPreview(readyRecords)
    : readyRecords;
  const ranked = rankMarketplaceProducts(projected.map(({ card }) => card));
  // Chứng nhận trên thẻ: lỗi đọc giấy không được làm hỏng danh sách sản phẩm.
  const path = categoryPathOf(category.id, knownCategories);
  if (options?.snapshot && !snapshot.certificateBadgeData) {
    snapshot.certificateBadgeData = readCategoryCertificateData(store, suppliers.map((supplier) => supplier.id));
  }
  const badgeData = options?.snapshot ? snapshot.certificateBadgeData
    : readCategoryCertificateData(store, ranked.map((card) => card.supplierId), { certificates });
  if (badgeData) options?.onCertificateData?.(badgeData);
  const labels = await certificateLabelsForProducts(store, ranked.map((card) => ({ id: card.id, supplierId: card.supplierId, categoryPath: path })),
    badgeData)
    .catch((error) => { console.error("[catalog] certificate labels", error); return new Map<string, string[]>(); });
  return labels.size ? ranked.map((card) => labels.has(card.id) ? { ...card, certificates: labels.get(card.id) } : card) : ranked;
}

/**
 * Chỉ mục cho trang tìm kiếm: thẻ công khai của mọi danh mục đang công khai, đã qua đúng
 * cổng duyệt/ảnh/giá/xếp hạng của listPublicCategoryProducts. Phần này KHÔNG phụ thuộc từ
 * khoá, nên mỗi lượt tìm chỉ còn lọc trong bộ nhớ thay vì đọc ảnh + chứng nhận của từng
 * danh mục. Dữ liệu cũ tối đa 60 giây, đúng như trang danh mục (ISR 60 giây).
 */
export interface PublicSearchIndex {
  categories: Category[];
  suppliers: PublicSupplierCard[];
  productsByCategory: Record<string, PublicCategoryProduct[]>;
}

const SEARCH_INDEX_BATCH_SIZE = 6;

async function buildPublicSearchIndex(today: string): Promise<PublicSearchIndex> {
  const snapshot = await loadPublicProductCatalogSnapshot();
  const visible = snapshot.categories.filter((category) => category.status === "published" && category.is_published);
  const productsByCategory: Record<string, PublicCategoryProduct[]> = {};
  // Giới hạn số danh mục đọc đồng thời để không tạo bão truy vấn ảnh/chứng nhận.
  // Một danh mục lỗi làm hỏng cả lượt dựng: lỗi không được lưu vào cache, và trang tìm
  // kiếm tự quay về cách đọc từng danh mục để báo "một số kết quả chưa tải được".
  for (let i = 0; i < visible.length; i += SEARCH_INDEX_BATCH_SIZE) {
    const batch = visible.slice(i, i + SEARCH_INDEX_BATCH_SIZE);
    const lists = await Promise.all(batch.map((category) => listPublicCategoryProducts(category, { snapshot, today })));
    batch.forEach((category, j) => { productsByCategory[category.slug] = lists[j]; });
  }
  return { categories: snapshot.categories, suppliers: snapshot.suppliers, productsByCategory };
}

const getCachedPublicSearchIndex = unstable_cache(
  async (today: string) => {
    const index = await buildPublicSearchIndex(today);
    // Cùng lý do với bản chụp catalogue: bỏ trường nặng của sản phẩm chính rồi nén.
    return watchCacheSize("public-search-index", encodeCachePayload({ ...index, suppliers: slimSupplierCards(index.suppliers) }));
  },
  ["public-search-index-v2"],
  { revalidate: 3600, tags: ["public-catalog"] },
);

export async function loadPublicSearchIndex(): Promise<PublicSearchIndex> {
  return decodeCachePayload<PublicSearchIndex>(await getCachedPublicSearchIndex(new Date().toISOString().slice(0, 10)));
}

export type PublicCategoryFamilyProduct = PublicCategoryProduct & {
  /** Danh mục lá chứa sản phẩm: dùng cho đường dẫn sản phẩm và các lượt đếm. */
  categorySlug: string;
};

/**
 * Sản phẩm của danh mục cùng các nhóm nhỏ đang công khai, xếp hạng lại chung một danh sách.
 * Mỗi thẻ mang slug danh mục lá của nó để đường dẫn trỏ thẳng tới trang sản phẩm (không
 * qua chuyển hướng 301) và để các lượt đếm phía server tra đúng danh mục.
 */
export async function listPublicCategoryFamilyProducts(category: Category, options?: {
  today?: string;
  snapshot?: PublicProductCatalogSnapshot;
}): Promise<PublicCategoryFamilyProduct[]> {
  const snapshot = options?.snapshot ?? await loadPublicProductCatalogSnapshot();
  const children = snapshot.categories
    .filter((c) => c.parent_id === category.id && c.status === "published" && c.is_published);
  const family = [category, ...children];
  const lists = await Promise.all(family.map(async (member) =>
    (await listPublicCategoryProducts(member, { ...options, snapshot }))
      .map((product): PublicCategoryFamilyProduct => ({ ...product, categorySlug: member.slug }))));
  if (lists.length === 1) return lists[0];
  const seen = new Set<string>();
  const merged = lists.flat().filter((product) => !seen.has(product.id) && !!seen.add(product.id));
  // Mỗi danh mục đã xếp hạng riêng; gộp lại phải xếp hạng lại cả danh sách (giống trang danh mục).
  return rankMarketplaceProducts(merged, undefined, { window: categoryTieWindow(Date.now()) });
}

export interface PublicProductRecord {
  card: PublicCategoryProduct;
  product: SupplierProduct;
  supplier: PublicSupplierCard;
  category: Category;
  /** Server-only source media for validating an approved form manifest. */
  media?: MediaAsset[];
}

/**
 * Resolve a small ID list through the same publication, review, category, media and
 * price projection as the category catalogue. Raw records stay on the server.
 */
export async function getPublicProductRecordsByIds(ids: readonly string[], options?: {
  /**
   * Chỉ để hiển thị (thẻ sản phẩm trong chat, gọi lại mỗi lần khung chat tự tải tin mới):
   * dùng danh sách nhà cung cấp/danh mục đã cache 60 giây thay vì dựng lại cả catalogue.
   * Bước có tính chất kiểm quyền (mở chat, gắn sản phẩm) để mặc định: đọc dữ liệu mới.
   */
  cachedCatalog?: boolean;
}): Promise<PublicProductRecord[]> {
  const uniqueIds = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, 20);
  if (!uniqueIds.length) return [];
  const store = getStore();
  const base = options?.cachedCatalog ? await getCachedPublicCatalogBase() : null;
  const [products, suppliers, categories] = await Promise.all([
    Promise.all(uniqueIds.map((id) => store.getProduct(id))),
    base ? Promise.resolve(base.suppliers) : listPublicSuppliers(),
    base ? Promise.resolve(base.categories) : store.listCategories({ publishedOnly: false }),
  ]);
  const bySupplier = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
  const candidates: Array<Omit<PublicProductRecord, "card">> = [];
  for (const product of products) {
    if (!product) continue;
    const supplier = bySupplier.get(product.supplier_id);
    if (!supplier || supplier.is_demo || isSyntheticSupplier(supplier) ||
      !productReviewApproved(product) || isTestOnlyProduct(product.name) || !product.ready_for_buyer) continue;
    const category = categories.find((candidate) =>
      candidate.status === "published" && candidate.is_published && productBelongsToCategory(product, candidate, categories));
    if (category) candidates.push({ product, supplier, category });
  }
  if (!candidates.length) return [];

  const media = await store.listMediaForProducts(candidates.map(({ product }) => product.id));
  const readyRecords = candidates.filter(({ product }) =>
    productReadiness(media.filter((asset) => asset.product_id === product.id)).ready)
    .map(({ product, supplier, category }) => ({
      product,
      supplier,
      category,
      media: media.filter((asset) => asset.product_id === product.id),
      card: projectPublicCategoryProduct(product, supplier, category, media.filter((asset) => asset.product_id === product.id)),
    }));
  const records = await quantityPriceProjectionEnabled()
    ? await (await import("@/lib/public/quantity-catalog-legacy-preview")).projectQuantityCatalogPreview(readyRecords)
    : readyRecords;
  const labels = await certificateLabelsForProducts(store, records.map(({ card, category }) => ({
    id: card.id, supplierId: card.supplierId, categoryPath: categoryPathOf(category.id, categories),
  }))).catch((error) => { console.error("[catalog] certificate labels", error); return new Map<string, string[]>(); });
  return labels.size ? records.map((record) => labels.has(record.card.id) ? { ...record, card: { ...record.card, certificates: labels.get(record.card.id) } } : record) : records;
}

/**
 * Đường dẫn trang chi tiết của MỌI sản phẩm đang công khai (đọc bản cache catalog), dùng để dựng
 * sẵn khi deploy. Sản phẩm chưa đủ ảnh vẫn có thể lọt vào danh sách: trang đó tự trả 404 như cũ.
 */
export async function allPublicProductRouteParams(): Promise<Array<{ slug: string; productId: string }>> {
  const { products } = await getCachedPublicCatalogBase();
  return publicProductRouteParams(products.map((product) => product.id));
}

/**
 * Đường dẫn trang chi tiết (danh mục + id) của các sản phẩm đang công khai, giữ đúng thứ tự `ids`.
 * Dùng cho generateStaticParams: chỉ đọc bản cache catalog, bỏ qua sản phẩm không còn công khai.
 */
export async function publicProductRouteParams(ids: readonly string[]): Promise<Array<{ slug: string; productId: string }>> {
  if (!ids.length) return [];
  const { suppliers, products, categories } = await getCachedPublicCatalogBase();
  const productById = new Map(products.map((product) => [product.id, product]));
  const supplierById = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
  const params: Array<{ slug: string; productId: string }> = [];
  for (const id of ids) {
    const product = productById.get(id);
    const supplier = product ? supplierById.get(product.supplier_id) : undefined;
    if (!product || !supplier || supplier.is_demo || isSyntheticSupplier(supplier) ||
      !productReviewApproved(product) || isTestOnlyProduct(product.name) || !product.ready_for_buyer) continue;
    const slug = publicProductCategorySlug(product, categories);
    if (!slug || !categories.some((category) => category.slug === slug && category.status === "published" && category.is_published)) continue;
    params.push({ slug, productId: product.id });
  }
  return params;
}

/** Một sản phẩm khác của cùng nhà cung cấp, kèm danh mục để dựng đúng đường dẫn trang chi tiết. */
export interface SupplierSiblingProduct {
  card: PublicCategoryProduct;
  categorySlug: string;
}

/**
 * "More from this supplier": tối đa `limit` sản phẩm công khai KHÁC của cùng nhà cung cấp,
 * loại trừ sản phẩm đang xem. Ưu tiên cùng danh mục (đã có sẵn, đúng thứ tự xếp hạng), rồi bổ
 * sung từ các danh mục khác qua đúng cổng công khai của getPublicProductRecordsByIds. Trả mảng
 * rỗng khi nhà cung cấp chỉ có một sản phẩm, để trang ẩn hẳn khối này.
 */
export async function listMoreFromSupplier(
  current: PublicCategoryProduct,
  categorySlug: string,
  categoryProducts: readonly PublicCategoryProduct[],
  options?: { limit?: number },
): Promise<SupplierSiblingProduct[]> {
  const limit = options?.limit ?? 5;
  const picked: SupplierSiblingProduct[] = categoryProducts
    .filter((item) => item.supplierId === current.supplierId && item.id !== current.id && item.isDemo === current.isDemo)
    .slice(0, limit)
    .map((card) => ({ card, categorySlug }));
  // Hồ sơ demo không có trang ở danh mục khác; đủ số lượng thì không đọc thêm.
  if (picked.length >= limit || current.isDemo) return picked;
  try {
    const { products, categories } = await getCachedPublicCatalogBase();
    const seen = new Set([current.id, ...picked.map((item) => item.card.id)]);
    const ids = products
      .filter((p) => p.supplier_id === current.supplierId && !seen.has(p.id) &&
        p.ready_for_buyer && productReviewApproved(p) && !isTestOnlyProduct(p.name) &&
        publicProductCategorySlug(p, categories) !== categorySlug)
      .map((p) => p.id)
      // Đọc dư một chút vì vài sản phẩm có thể chưa đủ ảnh để công khai.
      .slice(0, Math.min(20, (limit - picked.length) * 2));
    if (!ids.length) return picked;
    const records = await getPublicProductRecordsByIds(ids, { cachedCatalog: true });
    for (const record of records) {
      if (picked.length >= limit) break;
      if (seen.has(record.card.id) || record.card.supplierId !== current.supplierId) continue;
      seen.add(record.card.id);
      // Cùng nhà cung cấp: dùng đúng cấp xác minh đã đối chiếu bằng chứng của thẻ đang xem.
      picked.push({
        card: { ...record.card, verificationSteps: current.verificationSteps, l2Scope: current.l2Scope },
        categorySlug: record.category.slug,
      });
    }
  } catch (error) {
    // Gợi ý thêm không được làm hỏng trang sản phẩm.
    console.error("[catalog] more from supplier", error);
  }
  return picked;
}

/** Một lựa chọn trong ô "Which product?" của form RFQ gửi từ trang nhà cung cấp. */
export interface SupplierRfqProductChoice {
  id: string;
  name: string;
  categorySlug: string;
  imagePath: string | null;
}

/**
 * Sản phẩm công khai của MỘT nhà cung cấp để người mua chọn khi gửi RFQ từ trang nhà cung cấp.
 * Đi qua đúng cổng công khai của getPublicProductRecordsByIds (đã duyệt, đủ ảnh, đúng danh mục),
 * nên mọi lựa chọn đều mở được thẻ sản phẩm và qua được bước kiểm tra source_product_id khi gửi.
 * Lỗi đọc dữ liệu trả mảng rỗng: form vẫn gửi được như yêu cầu chung.
 */
export async function listSupplierRfqProductChoices(supplierId: string, limit = 8): Promise<SupplierRfqProductChoice[]> {
  try {
    const { products } = await getCachedPublicCatalogBase();
    const ids = products
      .filter((p) => p.supplier_id === supplierId && p.ready_for_buyer && productReviewApproved(p) && !isTestOnlyProduct(p.name))
      .map((p) => p.id)
      .slice(0, 20);
    if (!ids.length) return [];
    const records = await getPublicProductRecordsByIds(ids, { cachedCatalog: true });
    return records
      .filter((record) => record.card.supplierId === supplierId && !record.card.isDemo)
      .slice(0, limit)
      .map((record) => ({
        id: record.card.id,
        name: record.card.name,
        categorySlug: record.category.slug,
        imagePath: record.card.cardImagePath ?? record.card.imagePaths[0] ?? null,
      }));
  } catch (error) {
    console.error("[catalog] supplier RFQ product choices", error);
    return [];
  }
}
