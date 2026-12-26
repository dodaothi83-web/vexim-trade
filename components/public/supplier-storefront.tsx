import Link from "next/link";
import { ArrowRight, Check, Clock3, Info, MapPin, Package, Users } from "lucide-react";
import { supplierTypeIcon } from "@/components/brand/vexim-icons";
import { VeximMinimumOrderIcon, VeximExportPortIcon, VeximLeadTimeIcon, VeximCapacityIcon, VeximPaymentIcon, VeximMarketsIcon } from "@/components/brand/vexim-icons";
import type { ReactNode } from "react";

import { cardTitleGrades, PublicProductCard } from "@/components/public-product-card";
import { SupplierProductRail } from "@/components/public/supplier-product-rail";
import { SUPPLIER_RAIL_ITEM } from "@/components/public/supplier-rail-item";
import { FeaturedProductTile } from "@/components/public/featured-product-tile";
import { SupplierWebsiteLink } from "@/components/public/supplier-website-link";
import { SupplierCertificateRail } from "@/components/public/supplier-certificate-rail";
import { VerifiedAttributeChips } from "@/components/verified-attribute-chips";
import { hasVietnameseLegalForm, supplierShortName, withoutVietnameseMarks } from "@/lib/public/supplier-name";
import type { PublicSupplierCertificate } from "@/lib/public/certificates";
import type { PublicSupplierCard } from "@/lib/public/catalog";
import type { Category } from "@/lib/types";
import { factoryReviewLabel, type PublicL2Scope } from "@/lib/verification-status";
import { verificationAttributes } from "@/lib/verification-attributes";
import { publicProductTitle } from "@/lib/public/display-name";
import { formatMoney, priceRangeText } from "@/lib/products/price-display";
import { productBelongsToCategory, publicProductPrice, withoutDirectContacts } from "@/lib/public/product-selection";
import { supplierPlanRules } from "@/lib/supplier-plans";
import { publicShowcaseBlocks } from "@/lib/supplier-showcase";
import { ProductAplus } from "@/components/public/product-aplus";
import { PremiumProductGrid } from "@/components/public/premium-product-grid";
import { aplusImagePaths, COMPANY_APLUS_ID, readAplusModules } from "@/lib/products/aplus";
import { normalizeStorefrontTheme, STOREFRONT_MAX_FEATURED } from "@/lib/storefront-theme";
import { PremiumStorefront } from "@/components/public/premium-storefront";
import { publicMediaUrl, publicMediaUrlAt } from "@/lib/media/public-url";
import { SupplierActivityBadge } from "@/components/public/supplier-activity";
import { attributeDetail, attributeLabel, factoryReviewLabelVi, fill, monthYear, supplierHref, supplierProfileCopy, supplierTypeName, type SupplierLang } from "@/lib/i18n/supplier-profile";
import { supplierText } from "@/lib/public/supplier-display";

const mediaUrl = publicMediaUrl;
const safe = (value: string | null | undefined) => withoutDirectContacts(value || "");

// Keep structured MOQ authoritative on storefront cards, including unsupported
// or incomplete container/package units. Never substitute a conflicting text weight.
function storefrontStructuredMoq(source: { moq_qty?: unknown; moq_unit?: unknown }): string | null {
  if (source.moq_qty == null && source.moq_unit == null) return null;
  const qty = source.moq_qty;
  const unit = source.moq_unit;
  if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 || (unit !== "kg" && unit !== "mt")) return "On request";
  return `${qty} ${unit === "mt" ? "MT" : "kg"}`;
}


function Fact({ icon: Icon, label, value, empty = "On request" }: { icon: typeof Package; label: string; value: string; empty?: string }) {
  return <div className="flex gap-3 border-b border-ink-100 py-3 last:border-0">
    <Icon aria-hidden size={20} strokeWidth={2.6} className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
    <div className="min-w-0"><dt className="text-xs text-ink-500">{label}</dt><dd className="mt-0.5 break-words text-sm font-semibold text-ink-800">{safe(value) || empty}</dd></div>
  </div>;
}

/**
 * Toàn bộ phần nội dung trang nhà cung cấp mà buyer nhìn thấy.
 *
 * Dùng chung cho trang công khai `/suppliers/[slug]` và bản “Trang của tôi” trong cổng
 * NCC, để hai nơi không bao giờ lệch nhau. Trang công khai tự lo SEO, JSON-LD, đếm lượt
 * xem và danh sách nhà cung cấp liên quan; khung này chỉ vẽ hồ sơ.
 *
 * Cổng NCC truyền thêm `coverAction` và `avatarAction` để đặt nút thêm ảnh đúng vị trí
 * buyer nhìn thấy, và tắt các nút gửi RFQ để nhà cung cấp không tự gửi yêu cầu cho mình.
 */
export function SupplierStorefront({
  supplier: s, certificates, productCertificates = {}, categories, coverUrl, avatarUrl, synthetic,
  productLinks = true, rfqActions = true, chatAction, coverAction, avatarAction, verificationActions, nameTag = "h1", reportAction,
  showcaseImageUrl, companyAplusImageUrl, nameAside, ownerActions, avatarHint, pdfAction, lang = "en",
}: {
  /** Ngôn ngữ giao diện (?lang=vi). Cổng nhà cung cấp không truyền nên giữ tiếng Anh như người mua quốc tế thấy. */
  lang?: SupplierLang;
  /** Nút tải hồ sơ dạng PDF (trang công khai truyền vào), đặt dưới các nút báo giá. */
  pdfAction?: ReactNode;
  /** Chỉ cổng nhà cung cấp: badge gói + nút xem trang, đặt cạnh tên công ty. */
  nameAside?: ReactNode;
  /** Chỉ cổng nhà cung cấp: nút nâng cấp gói, đặt dưới link website. */
  ownerActions?: ReactNode;
  /** Chỉ cổng nhà cung cấp: nhãn và kích thước gợi ý dưới ảnh đại diện. */
  avatarHint?: ReactNode;
  /** Đường dẫn ảnh khối nội dung; cổng nhà cung cấp dùng bản xem trước có đăng nhập. */
  showcaseImageUrl?: (path: string) => string;
  /** Cổng nhà cung cấp: ảnh A+ doanh nghiệp đi qua bản xem trước có đăng nhập. */
  companyAplusImageUrl?: (path: string) => string;
  /** Nút tải báo cáo xác minh nhà máy (PDF) cho từng mã báo cáo; trang công khai truyền vào. */
  reportAction?: (code: string) => ReactNode;
  supplier: PublicSupplierCard;
  certificates: PublicSupplierCertificate[];
  /** Tên chứng nhận áp cho từng sản phẩm (theo id), hiện trên thẻ sản phẩm. */
  productCertificates?: Record<string, string[]>;
  categories: Category[];
  coverUrl: string | null;
  avatarUrl: string | null;
  synthetic: boolean;
  /** Tắt đường dẫn sản phẩm khi hồ sơ chưa công khai để không dẫn tới trang 404. */
  productLinks?: boolean;
  /** Tắt nút gửi RFQ ở bản xem trước của chính nhà cung cấp. */
  rfqActions?: boolean;
  /** Nút Chat with supplier; trang công khai chỉ truyền khi nhà cung cấp trả lời chat được. */
  chatAction?: ReactNode;
  coverAction?: ReactNode;
  avatarAction?: ReactNode;
  /**
   * Khối chỉ nhà cung cấp thấy, chèn ngay dưới phần “Verification Status”.
   * Trang công khai không truyền prop này nên buyer không bao giờ thấy nút nộp bằng chứng.
   */
  verificationActions?: ReactNode;
  /** Cấp thẻ cho tên nhà cung cấp. Trang xem trước đã có h1 riêng nên dùng h2. */
  nameTag?: "h1" | "h2";
}) {
  const NameTag = nameTag;
  const name = safe(supplierShortName(s, lang));
  const t = supplierProfileCopy[lang];
  const text = supplierText(s, lang);
  const typeLabel = supplierTypeName(s.supplier_type, lang);
  const place = safe(text.province) ? `${safe(text.province)}, ${t.vietnam}` : t.vietnam;
  const quoteHref = (sample = false) => supplierHref(`/rfq?suppliers=${encodeURIComponent(s.id)}${sample ? "&sample=1" : ""}`, lang);
  const summary = safe(text.summary);
  const statedProducts = safe(text.products);
  const businessDetails = [
    { label: t.mainProducts, value: statedProducts, wide: false },
    { label: t.marketsServed, value: safe(text.markets), wide: false },
  ].filter((item) => item.value);
  const steps = s.approved_verification_steps;
  // Nút ở đầu trang Premium: cao 44px; điện thoại xếp dọc, rộng cả hàng; desktop mỗi nút đúng nửa
  // hàng, có hay không có nút Chat (bản xem trước trong cổng không có) đều cùng kích thước.
  const rfqWidth = "h-11 w-full sm:w-auto sm:flex-none sm:basis-[calc(50%-0.25rem)]";
  const l2Scope: PublicL2Scope = s.approved_l2_scope ?? null;
  const SupplierTypeIcon = supplierTypeIcon(s.supplier_type);
  // Xác thực theo thuộc tính (12/2026): đầu trang chỉ chip đã xác thực, mục #verification liệt kê đủ.
  const certificateNames = certificates.map((certificate) => certificate.shortName);
  const verifiedChips = <VerifiedAttributeChips detailsHref="#verification" lang={lang}
    input={{ levels: steps, l2Scope, supplierType: s.supplier_type, factoryReviews: s.factory_reviews, certificates: certificateNames }} />;
  // Giao diện cao cấp và khối nội dung chỉ khi gói Premium/Pro còn hiệu lực; hết hạn thì
  // về bản thường, nội dung vẫn giữ trong hồ sơ.
  const premium = supplierPlanRules(s).premiumStorefront;
  // A+ doanh nghiệp (gói cao cấp) hiện ngay dưới About; có A+ thì không hiện khối Showcase cũ nữa.
  const companyAplus = premium ? readAplusModules(s.company_aplus, { supplierId: s.id, productId: COMPANY_APLUS_ID }) : [];
  const showcase = premium && !companyAplus.length ? publicShowcaseBlocks(s.showcase_blocks) : [];
  const theme = normalizeStorefrontTheme(s.storefront_theme);
  const productCategory = (p: typeof s.main_products[number]) =>
    categories.find((c) => productBelongsToCategory(p, c, categories));

  /**
   * Thẻ một sản phẩm (dùng chung cho dải ngang gói Basic và lưới gói cao cấp). Không truyền
   * `supplierHref`: tên nhà cung cấp trên thẻ chỉ là chữ, không phải link mở tab mới về chính trang này.
   */
  // Thứ tự ghim trong các sản phẩm đang hiện (giống thanh "Featured products"): #1, #2…
  const visibleFeatured = theme.featured.filter((id) => s.main_products.some((p) => p.id === id)).slice(0, STOREFRONT_MAX_FEATURED);
  const featuredRank = (id: string) => visibleFeatured.indexOf(id) + 1 || undefined;
  /** `featured`: thẻ nhỏ cho thanh sản phẩm ghim (gói cao cấp) thay cho thẻ đầy đủ. */
  const productCard = (p: typeof s.main_products[number], itemClass: string, featured = false) => {
          const rank = featured ? featuredRank(p.id) : undefined;
          const category = productCategory(p);
          const href = synthetic
            ? `/suppliers/${encodeURIComponent(s.slug || s.id)}/products/${encodeURIComponent(p.id)}`
            : category ? `/products/${encodeURIComponent(category.slug)}/${encodeURIComponent(p.id)}` : null;
          if (!href) return null;
          const approvedForm = s.form_product_cards?.[p.id];
          if (approvedForm) {
            const productName = safe(approvedForm.name);
            if (featured) return <FeaturedProductTile key={p.id} href={href} name={productName} imagePath={approvedForm.cardImagePath ?? approvedForm.imagePaths[0]}
              moq={approvedForm.moq || "On request"} leadTime={approvedForm.leadTimeText || (approvedForm.leadTimeDays ? `${approvedForm.leadTimeDays} days` : "On request")} linkable={productLinks} rank={rank} />;
            return <li key={p.id} className={itemClass}>
              <PublicProductCard lang={lang} href={href} imagePath={approvedForm.cardImagePath ?? approvedForm.imagePaths[0]}
                name={productName} grades={cardTitleGrades(approvedForm)} gradeRows={approvedForm.gradeRows}
                moq={approvedForm.moq} price={synthetic ? null : approvedForm.price} incoterm={approvedForm.incoterm}
                fob={approvedForm.incoterm?.toUpperCase() === "FOB"} volumePricing={approvedForm.quantityOffer?.hasVolumePricing}
                leadTimeDays={approvedForm.leadTimeDays} leadTimeText={approvedForm.leadTimeText} supplierName={name}
                verificationSteps={steps} l2Scope={l2Scope} certificates={productCertificates[p.id]} test={synthetic} linkable={productLinks} />
            </li>;
          }
          const productName = safe(publicProductTitle(p));
          const translateMoq = (rawMoq: string | null | undefined) => {
            const val = (rawMoq ?? "").replace(/\s+/g, " ").trim();
            if (!val) return "";
            const m = val.match(/^(\d+(?:[.,]\d+)?)\s*(tấn|tan|thùng|thung|bộ|bo|túi|tui|bao)(?=\s|$|[,;])(.*)$/i);
            if (!m) return val;
            const unitMap: Record<string, [string, string]> = {
              "tấn": ["metric ton", "metric tons"],
              tan: ["metric ton", "metric tons"],
              "thùng": ["carton", "cartons"],
              thung: ["carton", "cartons"],
              "bộ": ["set", "sets"],
              bo: ["set", "sets"],
              "túi": ["bag", "bags"],
              tui: ["bag", "bags"],
              bao: ["bag", "bags"],
            };
            const pair = unitMap[m[2].toLowerCase()];
            if (!pair) return val;
            const qty = Number(m[1].replace(",", "."));
            return `${m[1]} ${qty === 1 ? pair[0] : pair[1]}${m[3]}`;
          };
          const slugText = (category?.slug || "").toLowerCase();
          const configuredUnit = (category?.price_unit || "").toLowerCase();
          const isMtCategory = configuredUnit === "mt" || configuredUnit === "t" || (!configuredUnit && /rice|coffee|pepper|cassia|cinnamon|anise|spice|coconut|fruit|bean|tea|sugar/.test(slugText));
          const unitSuffix = isMtCategory ? "/MT" : "/kg";
          const canonicalOptions = (() => {
            const fromFields = category?.product_fields?.find((f) => f.key === "grade" || f.key === "product_type")?.options;
            if (fromFields?.length) return fromFields;
            const fromFilters = category?.filters?.find((f) => f.key === "grade")?.options?.map((o) => o.value);
            if (fromFilters?.length) return fromFilters;
            if (/cashew/.test(slugText)) return ["W180", "W210", "W240", "W320", "W450", "SW", "WS", "LP", "SP"];
            if (/pepper/.test(slugText)) return ["500 g/L", "550 g/L", "570 g/L", "580 g/L", "White pepper"];
            if (/rice/.test(slugText)) return ["ST25", "Jasmine", "Japonica", "5% Broken", "15% Broken", "25% Broken", "Glutinous"];
            if (/coffee/.test(slugText)) return ["Robusta G1", "Robusta G2", "Arabica G1", "Wet Polished", "Instant"];
            if (/cassia|cinnamon/.test(slugText)) return ["Cassia split", "Cassia cigarette", "Cassia whole", "Cassia powder"];
            return [];
          })();
          const optionOrder = new Map(canonicalOptions.map((opt, idx) => [opt.trim().toLowerCase(), idx]));
          const rawGradeRows = Array.isArray((p.specs as Record<string, unknown> | undefined)?.grade_rows)
            ? ((p.specs as Record<string, unknown>).grade_rows as Array<Record<string, unknown>>)
            : [];
          // Giữ metadata grade của sản phẩm cũ; tên hiển thị không bị xóa grade.
          const legacyGradeText = typeof (p.specs as Record<string, unknown> | undefined)?.grade === "string"
            ? String((p.specs as Record<string, unknown>).grade).trim()
            : "";
          const rawPrice = synthetic ? null : publicProductPrice(p, s);
          const canShowPrice = Boolean(rawPrice);
          const storefrontGradeRows = rawGradeRows
            .filter((row) => row && typeof row.grade === "string" && String(row.grade).trim() !== "")
            .map((row) => {
              const gradeText = safe(String(row.grade)).trim();
              const isCustom = row.is_custom === true;
              const minRaw = typeof row.price_min === "number" && Number.isFinite(row.price_min) ? row.price_min : null;
              const maxRaw = typeof row.price_max === "number" && Number.isFinite(row.price_max) ? row.price_max : null;
              const validPrice = canShowPrice && minRaw !== null && maxRaw !== null && minRaw > 0 && maxRaw >= minRaw;
              const rowMoq = storefrontStructuredMoq(row) ?? (safe(translateMoq(typeof row.moq === "string" ? row.moq : null)).trim() || "On request");
              const rowIncoterm = typeof row.incoterm === "string" && row.incoterm.trim() ? safe(row.incoterm).trim() : null;
              return {
                grade: gradeText,
                isCustom,
                priceMin: validPrice ? minRaw : null,
                priceMax: validPrice ? maxRaw : null,
                priceText: validPrice ? `${formatMoney(minRaw!, "USD")}${unitSuffix}` : null,
                incoterm: rowIncoterm,
                moq: rowMoq,
              };
            });
          const seenStorefrontGrades = new Set<string>();
          const storefrontGrades = storefrontGradeRows
            .filter((row) => !row.isCustom && row.grade)
            .map((row) => row.grade)
            .filter((g) => {
              const k = g.toLowerCase();
              if (seenStorefrontGrades.has(k)) return false;
              seenStorefrontGrades.add(k);
              return true;
            })
            .sort((a, b) => (optionOrder.get(a.toLowerCase()) ?? 999) - (optionOrder.get(b.toLowerCase()) ?? 999));
          const storefrontPrice = (() => {
            if (!rawPrice) return null;
            const rawCurrency = (p.currency || "USD").trim().toUpperCase();
            const unitSource = `${p.unit || ""} ${p.currency || ""}`.toLowerCase();
            const sourceIsLb = /(^|[^a-z])lb(s)?([^a-z]|$)|pound/.test(unitSource);
            const sourceIsKg = !sourceIsLb && (/(^|[^a-z])kg([^a-z]|$)|kilogram|kilo/.test(unitSource));
            const sourceIsMt = !sourceIsLb && !sourceIsKg && (/(^|[^a-z])(mt|t|ton|tonne|tons|tonnes|tấn|tan)([^a-z]|$)/.test(unitSource));
            if ((rawCurrency === "USD" || rawCurrency.startsWith("USD/")) && typeof p.ref_price === "number" && p.ref_price > 0 && (sourceIsLb || sourceIsKg || sourceIsMt)) {
              const kgFactor = sourceIsLb ? 0.45359237 : sourceIsMt ? 1000 : 1;
              const lowKg = p.ref_price / kgFactor;
              const highRaw = typeof p.ref_price_max === "number" && p.ref_price_max >= p.ref_price ? p.ref_price_max : p.ref_price;
              const highKg = highRaw / kgFactor;
              const targetFactor = isMtCategory ? 1000 : 1;
              const lowVal = lowKg * targetFactor;
              const highVal = highKg * targetFactor;
              return `${priceRangeText(lowVal, highVal, "USD")}${unitSuffix}`;
            }
            return rawPrice
              .replace(/\/\s*(mt|tonnes?|tons?|t|tấn|tan)(?=\s|$|[,;])/gi, "/MT")
              .replace(/\/\s*(thùng|thung)(?=\s|$|[,;])/gi, "/carton")
              .replace(/\/\s*(bộ|bo)(?=\s|$|[,;])/gi, "/set")
              .replace(/\/\s*(túi|tui|bao)(?=\s|$|[,;])/gi, "/bag");
          })();
          const storefrontMoq = storefrontGradeRows.length
            ? (storefrontGradeRows.find((r) => r.moq !== "On request")?.moq || "On request")
            : (storefrontStructuredMoq(p) ?? (safe(translateMoq(p.moq)).trim() || "On request"));
          const storefrontIncoterm = storefrontGradeRows[0]?.incoterm || (p.incoterm ? safe(p.incoterm).trim() : null);
          const storefrontLeadTime = (() => {
            const rawLt = p.specs && typeof p.specs === "object" ? (p.specs as Record<string, unknown>).lead_time : null;
            if (rawLt && typeof rawLt === "object") {
              const rec = rawLt as Record<string, unknown>;
              const val = typeof rec.value === "number" && Number.isFinite(rec.value) && rec.value > 0 ? Math.round(rec.value) : null;
              if (rec.unit === "on_request") return "On request";
              if (rec.unit === "weeks" && val !== null) return val === 1 ? "1 week" : `${val} weeks`;
              if (rec.unit === "days" && val !== null) return val === 1 ? "1 day" : `${val} days`;
            }
            if (typeof p.lead_time_days === "number" && p.lead_time_days > 0) {
              return p.lead_time_days === 1 ? "1 day" : `${p.lead_time_days} days`;
            }
            return "On request";
          })();
          if (featured) return <FeaturedProductTile key={p.id} href={href} name={productName} imagePath={s.product_card_image_paths?.[p.id] ?? s.product_image_paths[p.id]}
            moq={storefrontMoq} leadTime={storefrontLeadTime} linkable={productLinks} rank={rank} />;
          return <li key={p.id} className={itemClass}>
            <PublicProductCard lang={lang} href={href} imagePath={s.product_card_image_paths?.[p.id] ?? s.product_image_paths[p.id]}
              name={productName} grades={[...storefrontGrades, ...(legacyGradeText ? [legacyGradeText] : [])]} gradeRows={storefrontGradeRows} moq={storefrontMoq}
              price={storefrontPrice} incoterm={storefrontIncoterm} fob={storefrontIncoterm?.toUpperCase() === "FOB"}
              leadTimeDays={p.lead_time_days ?? null} leadTimeText={storefrontLeadTime} supplierName={name}
              verificationSteps={steps} l2Scope={l2Scope} certificates={productCertificates[p.id]} test={synthetic} linkable={productLinks} />
          </li>;
  };

  return <>
    {premium ? <PremiumStorefront
      supplier={s}
      theme={theme}
      name={name}
      nameTag={nameTag}
      lang={lang}
      typeBadge={<span className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2.5 py-1 text-xs font-medium text-ink-700"><SupplierTypeIcon className="h-5 w-5 shrink-0" aria-hidden="true" />{typeLabel}{s.private_label ? ` · ${t.privateLabel}` : ""}</span>}
      location={place}
      checks={verifiedChips}
      actions={!synthetic ? <>
        {/* Hai nút mỗi nút nửa hàng; không có nút Chat thì nút báo giá vẫn nửa hàng, không kéo hết khung. */}
        {rfqActions
          ? <Link href={quoteHref()} className={`inline-flex ${rfqWidth} items-center justify-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-[var(--sf-dark)] shadow-sm transition hover:bg-white/90`}>{t.requestQuote} <ArrowRight className="h-4 w-4" /></Link>
          : <span className={`inline-flex ${rfqWidth} items-center justify-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-[var(--sf-dark)] shadow-sm`}>{t.requestQuote} <ArrowRight className="h-4 w-4" /></span>}
        {/* Nút phụ trên nền ảnh: viền trắng, chữ trắng, để không lẫn với nút báo giá (nền trắng). */}
        {chatAction && <div className={`${rfqWidth} [&>button]:h-full [&>button]:w-full [&>button]:border-white/70 [&>button]:bg-transparent [&>button]:text-white [&>button]:hover:border-white [&>button]:hover:bg-white/10 [&>button]:hover:text-white`}>{chatAction}</div>}
      </> : null}
      coverUrl={coverUrl}
      avatarUrl={avatarUrl}
      coverAction={coverAction}
      avatarAction={avatarAction}
      avatarHint={avatarHint}
      nameAside={nameAside}
      ownerActions={ownerActions}
      showcase={showcase}
      fallbackImageUrl={aplusImagePaths(companyAplus).slice(0, 1).map(companyAplusImageUrl ?? ((path) => `/public-media/${path}`))[0] ?? null}
      imageUrl={showcaseImageUrl ?? mediaUrl}
    /> : <>
    <section className="mt-5 overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-card" aria-labelledby="supplier-name">
      {/* Ảnh bìa đúng tỷ lệ ảnh bìa Facebook (820 × 312); giới hạn chiều cao để trên màn hình rộng không quá cao. */}
      {(coverUrl || coverAction) && <div className={`relative bg-ink-50 ${coverUrl ? "aspect-[820/312] max-h-80 w-full" : "h-16"}`}>
        {coverUrl && <img src={coverUrl} alt={fill(t.coverAlt, { name })} fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
        {coverAction}
      </div>}
      <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:gap-6 sm:p-8">
        <div className="min-w-0 flex-1">
          {/* Logo gọn bên trái (44px điện thoại, 56px desktop), căn giữa theo cụm tên công ty + địa chỉ. */}
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="relative w-fit shrink-0">
              <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-lg border border-ink-200 bg-ink-50 text-lg font-semibold text-ink-400 sm:h-14 sm:w-14 sm:rounded-xl sm:text-xl">
                {avatarUrl ? <img src={avatarUrl} alt={fill(t.logoAlt, { name })} className="h-full w-full object-cover" /> : name.slice(0, 1).toUpperCase()}
              </div>
              {avatarAction}
            </div>
            <div className="min-w-0 flex-1">
              {nameAside
                ? <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <NameTag id="supplier-name" className="break-words text-left text-[21px] font-semibold leading-7 tracking-tight text-ink-900 sm:text-[30px] sm:leading-[38px]">{name}</NameTag>
                  {nameAside}
                </div>
                : <NameTag id="supplier-name" className="break-words text-left text-[21px] font-semibold leading-7 tracking-tight text-ink-900 sm:text-[30px] sm:leading-[38px]">{name}</NameTag>}
              {text.province && <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-ink-600"><MapPin className="h-4 w-4 text-brand-700" aria-hidden="true" />{place}</p>}
            </div>
          </div>
          {avatarHint}
          {(s.founded_year || (typeof s.employees === "number" && s.employees > 0) || !synthetic) && <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-600">
            {!synthetic && <SupplierActivityBadge supplierId={s.id} />}
            {s.founded_year && <span className="inline-flex items-center gap-1.5"><Clock3 className="h-4 w-4 text-brand-700" />{fill(t.founded, { year: s.founded_year })}</span>}
            {typeof s.employees === "number" && s.employees > 0 && <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4 text-brand-700" />{fill(t.employees, { n: s.employees })}</span>}
          </div>}
          <div className="mt-4 flex flex-wrap items-center gap-2" aria-label={t.supplierType}>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-1 text-xs font-medium text-ink-700"><SupplierTypeIcon className="h-5 w-5 shrink-0" aria-hidden="true" />{typeLabel}</span>
            {s.private_label && <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800">{t.privateLabel}</span>}
          </div>
          <div className="mt-3">{verifiedChips}</div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:w-56">
          {rfqActions && !synthetic && <Link href={quoteHref()} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-700 px-5 text-sm font-semibold text-white transition hover:bg-brand-800">{t.requestQuote} <ArrowRight className="h-4 w-4" /></Link>}
          {!rfqActions && !synthetic && <span className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-700 px-5 text-sm font-semibold text-white">{t.requestQuote} <ArrowRight className="h-4 w-4" /></span>}
          {!synthetic && chatAction && <div className="[&>button]:h-11 [&>button]:w-full">{chatAction}</div>}
          {!synthetic && <SupplierWebsiteLink website={s.website} plain lang={lang} className="justify-center sm:max-w-64" />}
          {ownerActions}
        </div>
      </div>
    </section>
    </>}

    {/* Thanh mục: điện thoại cuộn ngang sát mép màn hình (không cắt chữ ở lề), ẩn thanh cuộn để không
        lộ vệt lạ bên dưới, mờ dần ở mép phải cho biết còn mục để cuộn. */}
    <nav aria-label={t.sections} className="-mx-4 mt-5 flex gap-1 overflow-x-auto border-b border-ink-200 px-4 pb-2 text-sm font-medium text-ink-600 [mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)] [scrollbar-width:none] sm:mx-0 sm:px-0 sm:[mask-image:none] [&::-webkit-scrollbar]:hidden">
      {[
        [t.nav.products, "products"],
        ...(showcase.length > 0 ? [[t.nav.showcase, "showcase"] as const] : []),
        [t.nav.about, "about"],
        ...(companyAplus.length > 0 ? [[t.nav.capabilities, "capabilities"] as const] : []),
        [t.nav.verification, "verification"],
        ...(certificates.length > 0 ? [[t.nav.certificates, "certificates"] as const] : []),
        ...(!synthetic ? [[t.nav.details, "company-details"] as const] : []),
      ].map(([label, id]) =>
        <a key={id} href={`#${id}`} className="shrink-0 whitespace-nowrap rounded-lg px-3 py-2 leading-5 hover:bg-white hover:text-brand-700">{label}</a>)}
      <span className="w-4 shrink-0 sm:hidden" aria-hidden="true" />
    </nav>

    {/* Hai cột từ mục Sản phẩm: cột phải (Trade overview, hỏi giá) đứng ngay đầu, bám theo khi cuộn. */}
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-6">
        <section id="products" className="min-w-0 scroll-mt-24 rounded-xl border border-ink-200 bg-white p-5 sm:p-6" aria-labelledby="products-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-widest text-brand-700">{t.catalogue}</p>
          <h2 id="products-title" className="mt-1 text-xl font-bold tracking-tight text-ink-900">{t.productsTitle} <span className="text-base font-medium text-ink-500">({s.main_products.length})</span></h2>
          <p className="mt-1 text-sm text-ink-600">{synthetic ? t.testEntries : t.listingsNote}</p></div>
      </div>
      {s.main_products.length ? (premium
        // Gói cao cấp: sản phẩm ghim, lọc theo danh mục khi nhiều sản phẩm, lưới tự cân đối.
        ? <PremiumProductGrid featuredIds={theme.featured} lang={lang} items={s.main_products.map((p) => {
            const category = productCategory(p);
            return { id: p.id, category: category ? { key: category.slug, label: (lang === "vi" ? category.name_i18n?.vi : null) || category.name_i18n?.en || category.name_i18n?.vi || category.slug } : null,
              node: productCard(p, `min-w-0 ${SUPPLIER_RAIL_ITEM}`), featuredNode: productCard(p, "", true) };
          })} />
        : <SupplierProductRail productCount={s.main_products.length} lang={lang}>
          {s.main_products.map((p) => productCard(p, `min-w-0 ${SUPPLIER_RAIL_ITEM}`))}
        </SupplierProductRail>) : <div className="mt-5 flex items-center gap-4 rounded-xl border border-dashed border-ink-300 bg-white p-6 text-sm text-ink-600"><Package className="h-8 w-8 shrink-0 text-ink-400" /><p>{statedProducts && !synthetic
        ? t.noListings
        : t.noProducts}</p></div>}
    </section>

        <section id="about" className="scroll-mt-24 rounded-xl border border-ink-200 bg-white p-5 sm:p-6" aria-labelledby="about-title">
          <h2 id="about-title" className="text-lg font-bold text-ink-900">{t.aboutTitle}</h2>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-ink-700">{summary || (businessDetails.length
            ? t.noIntro
            : t.noInfo)}</p>
          {businessDetails.length > 0 && <div className="mt-5 rounded-xl border border-ink-200 bg-ink-50/70 p-4 sm:p-5">
            <div className="border-b border-ink-200 pb-3">
              <h3 className="text-sm font-bold text-ink-900">{t.businessDetails}</h3>
              <p className="mt-0.5 text-xs leading-5 text-ink-500">{t.providedConfirmDetails}</p>
            </div>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              {businessDetails.map((item) => <div key={item.label} className={item.wide ? "sm:col-span-2" : undefined}>
                <dt className="text-xs text-ink-500">{item.label}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-sm font-bold leading-6 text-ink-900">{item.value}</dd>
              </div>)}
            </dl>
          </div>}
        </section>
        {companyAplus.length > 0 && <section id="capabilities" className="scroll-mt-24 rounded-xl border border-ink-200 bg-white p-5 sm:p-6" aria-labelledby="capabilities-title">
          <h2 id="capabilities-title" className="text-lg font-bold text-ink-900">{t.insideCompany}</h2>
          <ProductAplus lang={lang} modules={companyAplus} productName={name} imageUrl={companyAplusImageUrl ?? ((path) => `/public-media/${path}`)} />
          <p className="mt-6 text-xs leading-5 text-ink-500">{t.aplusNote}</p>
        </section>}
        <VerificationDetails supplier={s} l2Scope={l2Scope} certificates={certificates} reportAction={reportAction} lang={lang} />
        {verificationActions}
        {certificates.length > 0 && (
          <section id="certificates" className="scroll-mt-24 rounded-xl border border-ink-200 bg-white p-5 sm:p-6" aria-labelledby="certificates-title">
            <h2 id="certificates-title" className="text-lg font-bold text-ink-900">{t.certificatesTitle}</h2>
            <p className="mt-1 text-xs leading-5 text-ink-600">{t.certificatesNote}</p>
            <SupplierCertificateRail certificates={certificates} lang={lang} />
          </section>
        )}
        {s.gallery_images.length > 0 && <section className="rounded-xl border border-ink-200 bg-white p-5 sm:p-6" aria-labelledby="gallery-title">
          <h2 id="gallery-title" className="text-lg font-bold text-ink-900">{t.galleryTitle}</h2>
          <p className="mt-1 text-xs text-ink-500">{t.galleryNote}</p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">{s.gallery_images.map((path) => <a key={path} href={publicMediaUrlAt(path, 1600)} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg bg-ink-50 ring-1 ring-ink-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}<img src={publicMediaUrlAt(path, 400)} alt={fill(t.galleryAlt, { name })} loading="lazy" className="h-32 w-full object-cover transition hover:scale-105 sm:h-40" />
          </a>)}</div>
        </section>}
      </div>
      <aside id="trade" className="scroll-mt-24 space-y-4 lg:sticky lg:top-24" aria-label={t.tradeAside}>
        <div className="rounded-xl border border-ink-200 bg-white p-5 shadow-card">
          <h2 className="text-base font-bold text-ink-900">{t.tradeTitle}</h2>
          <p className="mt-2 text-xs leading-5 text-ink-500">{t.providedConfirmTerms}</p>
          <dl className="mt-2"><Fact icon={VeximMinimumOrderIcon} label={t.minimumOrder} value={text.moq} empty={t.onRequest} />
            <Fact icon={VeximExportPortIcon} label={t.portsIncoterms} value={[...text.ports, ...text.incoterms].join(" · ")} empty={t.onRequest} />
            <Fact icon={VeximLeadTimeIcon} label={t.leadTime} value={s.lead_time_days ? fill(t.days, { n: s.lead_time_days }) : ""} empty={t.onRequest} />
            <Fact icon={VeximCapacityIcon} label={text.annualKind ? (text.annualKind === "output" ? t.annualOutput : t.annualRevenue) : t.monthlyCapacity} value={text.annualKind ? text.annualOutput : text.capacity} empty={t.onRequest} />
            <Fact icon={VeximPaymentIcon} label={t.paymentTerms} value={text.paymentTerms} empty={t.onRequest} />
            <Fact icon={VeximMarketsIcon} label={t.exportMarkets} value={text.exportMarkets.join(", ")} empty={t.onRequest} /></dl>
          {rfqActions && !synthetic && <div className="mt-4 space-y-2"><Link href={quoteHref()} className="flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-800">{t.requestQuote} <ArrowRight className="h-4 w-4" /></Link>
            <Link href={quoteHref(true)} className="flex items-center justify-center rounded-lg border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-800 hover:bg-ink-50">{t.askSamples}</Link></div>}
          {!rfqActions && !synthetic && <div className="mt-4 space-y-2"><span className="flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-bold text-white">{t.requestQuote} <ArrowRight className="h-4 w-4" /></span>
            <span className="flex items-center justify-center rounded-lg border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-800">{t.askSamples}</span></div>}
          <p className="mt-3 text-xs leading-5 text-ink-500">{t.enquiriesNote}</p>
          {!synthetic && pdfAction && <div className="mt-2 border-t border-ink-100 pt-2">{pdfAction}</div>}
        </div>
        {!synthetic && <div id="company-details" className="scroll-mt-24 rounded-xl border border-ink-200 bg-white p-5 shadow-card">
          <h2 className="text-base font-bold text-ink-900">{t.detailsTitle}</h2>
          <dl className="mt-2">
            <div className="border-b border-ink-100 py-3"><dt className="text-xs text-ink-500">{t.legalName}</dt><dd className="mt-0.5 break-words text-sm font-semibold text-ink-800">{safe(text.legalName)}</dd></div>
            {s.trade_name && s.trade_name !== s.name && (lang === "vi" || !hasVietnameseLegalForm(s.trade_name)) && <div className="border-b border-ink-100 py-3"><dt className="text-xs text-ink-500">{t.tradeName}</dt><dd className="mt-0.5 break-words text-sm font-semibold text-ink-800">{safe(lang === "vi" ? s.trade_name : withoutVietnameseMarks(s.trade_name))}</dd></div>}
            <div className="border-b border-ink-100 py-3"><dt className="text-xs text-ink-500">{t.registeredAddress}</dt><dd className="mt-0.5 break-words text-sm font-semibold text-ink-800">{safe(text.address) || (text.province ? place : t.askAddress)}</dd></div>
            <div className="py-3"><dt className="text-xs text-ink-500">{t.contact}</dt><dd className="mt-0.5 text-sm font-semibold text-ink-800">{t.introduction}</dd></div>
          </dl>
          <p className="text-xs leading-5 text-ink-500">{t.detailsNote}</p>
          {rfqActions
            ? <Link href={`/khieu-nai?supplier=${encodeURIComponent(s.slug || s.id)}`} className="mt-3 inline-block text-sm font-semibold text-brand-700 underline">{t.report}</Link>
            : <span className="mt-3 inline-block text-sm font-semibold text-brand-700 underline">{t.report}</span>}
        </div>}
      </aside>
    </div>


  </>;
}


/**
 * "Verification details": mọi thuộc tính, kể cả chưa xác thực ("Not yet verified"), mỗi chứng nhận
 * một hàng. Giữ các neo #factory-visit, #partner-factory-contract, #delivery-history, và nút tải
 * báo cáo nhà máy. Xác thực không ảnh hưởng xếp hạng (12/2026).
 */
function VerificationDetails({ supplier: s, l2Scope, certificates, reportAction, lang }: {
  lang: SupplierLang;
  supplier: PublicSupplierCard;
  l2Scope: PublicL2Scope;
  certificates: readonly PublicSupplierCertificate[];
  reportAction?: (code: string) => ReactNode;
}) {
  const rows = verificationAttributes({ levels: s.approved_verification_steps, l2Scope, supplierType: s.supplier_type, factoryReviews: s.factory_reviews })
    .filter((row) => row.key !== "certificate");
  const anchor: Record<string, string | undefined> = { export_history: "delivery-history", factory: "factory-visit", partner_factory: "partner-factory-contract" };
  const reviews = s.factory_reviews ?? [];
  const summary = (key: string) => key === "export_history" ? safe(s.public_review_summaries[3])
    : key === "factory" ? safe(s.public_review_summaries[2])
    : key === "partner_factory" ? safe(s.partner_review_summary) : "";
  const t = supplierProfileCopy[lang].verification;
  const scopeNote = t.scope;
  const Row = ({ id, title, verified, status, children }: { id?: string; title: string; verified: boolean; status: string; children: ReactNode }) =>
    <li id={id} className="flex scroll-mt-24 gap-3 border-t border-ink-100 py-3 first:border-t-0">
      {verified
        ? <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white" aria-hidden="true"><Check className="h-3 w-3" strokeWidth={3.5} /></span>
        : <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full bg-ink-100" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="text-sm font-semibold text-ink-900">{title}</h3>
          <p className={`text-xs font-semibold ${verified ? "text-emerald-700" : "text-ink-500"}`}>{status}</p>
        </div>
        <div className="mt-0.5 text-[13px] leading-5 text-ink-600">{children}</div>
      </div>
    </li>;

  return <section id="verification" className="scroll-mt-24 rounded-xl border border-ink-200 bg-white p-5 sm:p-6" aria-labelledby="verification-title">
    <h2 id="verification-title" className="text-lg font-bold text-ink-900">{t.title}</h2>
    <p className="mt-1 text-sm leading-6 text-ink-600">{t.intro}</p>
    <ul className="mt-3">
      {rows.map((row) => {
        const own = row.key === "factory" ? reviews.filter((review) => !review.partner) : row.key === "partner_factory" ? reviews.filter((review) => review.partner) : [];
        const checkedOn = own.map((review) => review.reviewedOn).filter(Boolean).sort().at(-1);
        return <Row key={row.key} id={anchor[row.key]} title={attributeLabel(row.label, lang)} verified={row.verified}
          status={row.verified ? checkedOn ? fill(t.checked, { date: monthYear(checkedOn) }) : t.verified : t.notYet}>
          <p className="whitespace-pre-wrap break-words">{(row.verified && summary(row.key)) || attributeDetail(row.detail, lang)}</p>
          {row.verified && own.map((review) => <div key={review.code} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-ink-50 px-3 py-2 ring-1 ring-ink-200">
            <span className="text-xs font-semibold text-ink-800">{lang === "vi" ? factoryReviewLabelVi(review) : factoryReviewLabel(review)}</span>
            <span className="text-xs text-ink-500">{fill(t.reviewedBy, { name: safe(review.inspectorName) })}</span>
            {reportAction?.(review.code)}
          </div>)}
          {row.verified && scopeNote[row.key] && <p className="mt-1 text-xs leading-5 text-ink-500">{scopeNote[row.key]}</p>}
        </Row>;
      })}
      {certificates.length > 0
        ? certificates.map((certificate) => <Row key={certificate.id} title={fill(t.certificateRow, { name: certificate.shortName })} verified status={fill(t.validTo, { date: monthYear(certificate.validUntil) })}>
          {certificate.holderMatch === "partner" ? t.partnerHolder : t.ownHolder} {t.holderChecked}
        </Row>)
        : <Row title={t.certificate} verified={false} status={t.notYet}>{t.noCertificate}</Row>}
    </ul>
    <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-ink-500">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" aria-hidden="true" />
      <span>{t.footer} <Link href="/how-we-verify" className="font-semibold text-brand-700 hover:underline">{t.howWeVerify}</Link></span>
    </p>
  </section>;
}
