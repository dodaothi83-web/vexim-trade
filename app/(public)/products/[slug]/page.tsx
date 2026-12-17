import { cache, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import Image from "next/image";
import {
  Anchor,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Factory,
  FileCheck2,
  PackageCheck,
  Scale,
  ShieldCheck,
  Ship,
  Users,
} from "lucide-react";

import { Breadcrumbs } from "@/components/ui";
import { CategoryProductGrid } from "@/components/category-product-grid";
import { CertificateFacetChips, MOBILE_CHIP_ROW, VerifiedFacetChips } from "@/components/certificate-facet-chips";
import { buildVerifiedFacets, matchesVerifiedFilters, parseVerifiedFilterQuery, type VerifiedFacet, type VerifiedFilterCode } from "@/lib/verification-attributes";
import { readCategoryCertificateData } from "@/lib/public/category-certificate-data";
import { HarvestCalendarSection } from "@/components/harvest-calendar";
import { categoryFaqs } from "@/lib/public/category-faq";
import { PriceRangeStrip } from "@/components/price-range";
import { buildPriceBlock, type GradePricePoint } from "@/lib/public/price-range";
import { displayUnitsForCategory } from "@/lib/public/price-units";
import { normalizeHarvest } from "@/lib/public/harvest";
import { pilotPlacement, type PilotPlacement } from "@/lib/sponsored/pilot";
import { categorySlotConfig, categorySponsoredSlots } from "@/lib/sponsored/category-slots";
import { getStore } from "@/lib/db";
import { pickSponsoredBand, type SponsoredBandItem } from "@/lib/public/sponsored-band";
import { listPublicCategoryFamilyProducts, listPublicCategoryProducts, type PublicCategoryProduct } from "@/lib/public/product-catalog";
import { categoryTieWindow, compareMarketplaceProducts } from "@/lib/public/ranking";
import { hasTranslation, t } from "@/lib/public/i18n";
import { normalizeCategoryFilters } from "@/lib/category-filters";
import { categoryKeywordSearches } from "@/lib/public/category-searches";
import {
  buildCertificateFacets,
  certificateSchemesByProduct,
  parseCertificateSchemeQuery,
  productMatchesCertificateSchemes,
  type CertificateFacet,
} from "@/lib/public/certificate-facets";
import type { CertificateScheme } from "@/lib/certificate-scheme";
import type { Category, CategoryColumn, CategoryFact, CategoryFilter, CategoryRow } from "@/lib/types";
import { getSession } from "@/lib/auth/session";
import { isPrebuiltCategoryRender } from "@/lib/public/category-render-mode";
import { hasPermission } from "@/lib/auth/permissions";
import { sanitizeHtml } from "@/lib/public/sanitize";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { safeJsonLd } from "@/lib/public/supplier-seo";
import { categoryShareImage, productImageUrl } from "@/lib/public/seo-images";
import {
  CATEGORY_CHOSEN_SUPPLIER_COMPLEMENT,
  CATEGORY_META_SUFFIX,
  CATEGORY_OPEN_REQUEST_COMPLEMENT,
  categoryMetaFallback,
  hasChosenSupplierPath,
  hasOpenRequestPath,
} from "@/lib/public/meta-copy";

/**
 * Bản ĐỘNG của trang danh mục: lọc chứng nhận (?cert=), trang 2 trở đi (?page=) và người có cookie
 * phiên (nhân viên xem trước danh mục nháp). Lượt xem "trần" của khách được middleware viết lại sang
 * bản dựng sẵn app/(public)/products/category-render/[lang]/[slug] — dùng chung component này, xem
 * lib/public/category-route.ts.
 */
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
  /** `?cert=haccp,halal` — bộ lọc chứng nhận đã kiểm cho danh sách sản phẩm. */
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Một tab nhóm nhỏ trong thanh 1 dòng phía trên lưới sản phẩm. */
interface SubcategoryTab {
  key: string;
  label: string;
  href: string;
  count: number;
  active: boolean;
}

interface ChildCategoryWithCount {
  category: Category;
  name: string;
  intro: string;
  productCount: number;
}


function categoryDisplayName(cat: Category, lang?: string): string {
  return t(cat.name_i18n, "", lang) || cat.slug;
}

/** `?lang=` chỉ nhận "vi", mọi giá trị khác (kể cả thiếu) đều là tiếng Anh mặc định. */
function categoryLangParam(value: string | string[] | undefined): "en" | "vi" {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "vi" ? "vi" : "en";
}

/**
 * Tiêu đề thẻ mặc định. Tên danh mục thủy sản đã kết thúc bằng "Products", ghép thêm
 * " Products & Verified Suppliers" sẽ ra "Products Products". Bỏ phần thừa thay vì
 * bắt người biên tập phải nhớ điền seo_title cho từng danh mục.
 *
 * Bản tiếng Việt dùng công thức ngắn gọn riêng vì các quy tắc ghép hậu tố tiếng Anh
 * ở trên không áp dụng được cho câu tiếng Việt.
 */
/**
 * Danh mục đã có bản tiếng Việt thật hay chưa (dùng cho hreflang, xem
 * app/sitemap.ts nơi khai cùng điều kiện).
 */
function categoryHasVietnameseTranslation(cat: Category): boolean {
  return hasTranslation(cat.name_i18n, "vi")
    || hasTranslation(cat.seo_title_i18n, "vi")
    || hasTranslation(cat.seo_desc_i18n, "vi");
}

function categorySeoTitle(name: string, storedTitle: string, isVi = false): string {
  const stored = storedTitle.trim();
  if (stored) return stored;
  if (isVi) return `${name} tại Việt Nam | Nhà Cung Cấp Đã Xác Minh | Vexim Trade`;
  const suffix = /\bproducts?$/i.test(name.trim()) ? "" : " Products";
  return `${name}${suffix} & Verified Suppliers in Vietnam | Vexim Trade`;
}

/**
 * Bản tiếng Việt: trả thẳng mô tả đã lưu (seo_desc_i18n.vi) hoặc một câu dự phòng
 * ngắn gọn. Không áp dụng các quy tắc nhận diện/ghép câu "chosen supplier"/"open
 * request" bên dưới vì chúng dò theo cụm từ tiếng Anh, sẽ ghép nhầm câu tiếng Anh
 * vào cuối một mô tả tiếng Việt nếu áp dụng chung.
 */
function categoryMetaDescription(name: string, storedDescription: string, isVi = false): string {
  const base = storedDescription.trim();
  if (isVi) {
    if (base) return base;
    return `${name} từ Việt Nam: nhà cung cấp đã xác thực, đầy đủ quy cách và điều kiện mua hàng. Gửi yêu cầu báo giá trực tiếp cho nhà cung cấp.`;
  }
  const fallback = categoryMetaFallback(name);
  if (!base) return fallback;

  const chosen = hasChosenSupplierPath(base);
  const open = hasOpenRequestPath(base);
  if (chosen && open) return base;

  if (!chosen && !open) {
    const withSuffix = `${base.replace(/[\s.]+$/, "")}. ${CATEGORY_META_SUFFIX}`;
    return withSuffix.length <= 185 ? withSuffix : fallback;
  }

  const complement = chosen ? CATEGORY_OPEN_REQUEST_COMPLEMENT : CATEGORY_CHOSEN_SUPPLIER_COMPLEMENT;
  const withComplement = `${base.replace(/[\s.]+$/, "")}. ${complement}`;
  if (withComplement.length <= 185) return withComplement;

  const firstSentence = base.match(/^[^.]+\./)?.[0]?.trim();
  const shortened = firstSentence ? `${firstSentence} ${CATEGORY_META_SUFFIX}` : fallback;
  return shortened.length <= 185 ? shortened : fallback;
}

/**
 * Đường dẫn danh mục kèm `page`/`lang` khi cần. Dùng chung cho canonical và
 * `alternates.languages` để tự URL luôn khớp quy tắc giữ/bỏ tham số như nhau.
 */
function categoryPath(slug: string, opts: { page?: number; lang?: "en" | "vi" } = {}): string {
  const params = new URLSearchParams();
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  if (opts.lang === "vi") params.set("lang", "vi");
  const qs = params.toString();
  return `/products/${slug}${qs ? `?${qs}` : ""}`;
}

/**
 * Điểm giá dùng để tính khoảng tham khảo: bỏ hồ sơ demo và bỏ sản phẩm mà giá
 * chưa được phép công khai. Cùng một cổng kiểm tra với giá hiện trên thẻ sản phẩm.
 *
 * Câu hỏi thường gặp đã chuyển sang lib/public/category-faq.ts để kiểm thử được.
 */
function pricePointsFrom(products: PublicCategoryProduct[]): GradePricePoint[] {
  return products
    .filter((p) => !p.isDemoSupplier && p.pricePoint)
    .flatMap((p) => {
      if (p.gradePricePoints && p.gradePricePoints.length > 0) {
        return p.gradePricePoints.map((point) => ({
          value: point.value,
          highValue: point.highValue,
          unit: point.unit,
          currency: point.currency,
          updatedAt: point.updatedAt,
          grade: point.grade,
          supplierId: p.supplierId,
        }));
      }
      return [{
        value: p.pricePoint!.value,
        highValue: p.pricePoint!.highValue ?? null,
        unit: p.pricePoint!.unit,
        currency: p.pricePoint!.currency,
        updatedAt: p.pricePoint!.updatedAt,
        grade: p.grade,
        supplierId: p.supplierId,
      }];
    });
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const query = (await searchParams) ?? {};
  // Trang đã lọc là một cách xem khác của cùng danh mục; chỉ trang gốc được index.
  const filtered = parseCertificateSchemeQuery(query.cert).length > 0 || parseVerifiedFilterQuery(query.verified).length > 0;
  const page = categoryPageParam(query.page);
  const lang = categoryLangParam(query.lang);
  const isVi = lang === "vi";
  const { cat, resolvedSlug, isPreview } = await resolveCategory(slug);
  if (!cat) return { title: "Category not found | Vexim Trade", robots: { index: false, follow: false } };
  const name = categoryDisplayName(cat, lang);
  const seoTitle = categorySeoTitle(name, t(cat.seo_title_i18n, "", lang), isVi);
  const seoDesc = categoryMetaDescription(name, t(cat.seo_desc_i18n, "", lang), isVi);
  const indexable = !isPreview && !!cat.seo_indexable;
  // Ảnh chia sẻ: ảnh hero của CMS → ảnh sản phẩm thật đầu tiên → ảnh trung tính.
  // Trước đây mọi danh mục thiếu hero đều dùng ảnh hạt điều, nên trang trái cây
  // cấp đông cũng hiện ảnh hạt điều trên mạng xã hội và với các hệ thống AI.
  const shareProducts = cat.hero_image ? [] : await listPublicCategoryProducts(cat).catch(() => []);
  const heroImage = categoryShareImage(cat.hero_image, shareProducts);
  const heroAlt = t(cat.hero_alt_i18n, "", lang) || (isVi ? `${name} và nhà cung cấp đã xác thực tại Việt Nam` : `${name} products and verified suppliers in Vietnam`);
  const images = [{ url: heroImage, alt: heroAlt }];
  // Trang hai trở đi tự trỏ canonical về chính nó; bản tiếng Việt (?lang=vi) cũng tự trỏ
  // về chính nó (giữ lang=vi) thay vì gập về bản tiếng Anh, để hreflang khai đúng cặp URL.
  const canonicalPath = categoryPath(resolvedSlug, { page, lang: isVi ? "vi" : undefined });
  return {
    title: { absolute: page > 1 ? `${seoTitle} · ${isVi ? "trang" : "page"} ${page}` : seoTitle },
    description: seoDesc,
    alternates: {
      canonical: canonicalPath,
      // Chỉ khai alternate `vi` khi danh mục THẬT SỰ có bản dịch. Trước đây cặp
      // hreflang được khai vô điều kiện, nên danh mục chưa dịch vẫn tự nhận
      // ?lang=vi là bản tiếng Việt trong khi nội dung vẫn là tiếng Anh.
      languages: {
        en: categoryPath(resolvedSlug, { page }),
        ...(categoryHasVietnameseTranslation(cat)
          ? { vi: categoryPath(resolvedSlug, { page, lang: "vi" }) }
          : {}),
        "x-default": categoryPath(resolvedSlug, { page }),
      },
    },
    openGraph: { title: seoTitle, description: seoDesc, url: canonicalPath, siteName: SITE_NAME, type: "website", images, locale: isVi ? "vi_VN" : "en_US" },
    twitter: { card: "summary_large_image", title: seoTitle, description: seoDesc, images: [heroImage] },
    robots: { index: indexable && !filtered, follow: !isPreview },
  };
}

/** `?page=` là số nguyên dương; giá trị lạ rơi về trang một. */
function categoryPageParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
}

/** Giữ các tham số lọc hiện có khi chuyển trang, bỏ chính `page`. */
function withoutPageParam(query: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "page" || value == null) continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, item);
  }
  return params.toString();
}

/** Tìm category theo slug hoặc previous_slug — nếu trúng previous_slug sẽ 301 sang slug hiện tại. */
/** Một lần cho mỗi request: generateMetadata và trang dùng chung (React cache). */
const resolveCategory = cache(async (slug: string) => {
  const store = (await import("@/lib/db")).getStore();
  // Bản dựng sẵn cho khách không đọc phiên (đọc cookie sẽ buộc render động, mất cache CDN).
  const session = isPrebuiltCategoryRender() ? null : await getSession();
  const isStaff = !!(session && hasPermission(session.role, "categories.manage"));
  const all = typeof store.listCategories === "function" ? ((await store.listCategories({ publishedOnly: false })) as Category[]) : [];
  let cat = all.find((c) => c.slug === slug);
  if (!cat) {
    // Tìm trong previous_slugs → 301
    cat = all.find((c) => Array.isArray(c.previous_slugs) && c.previous_slugs.includes(slug));
    if (cat) permanentRedirect(`/products/${cat.slug}`);
    // Danh mục hạt điều từng mang slug "cashew" trước khi đổi thành
    // "cashew-kernels". Nếu bản ghi chưa có slug cũ đó trong previous_slugs (dữ
    // liệu seed/migration cũ), URL đã được Google lập chỉ mục vẫn phải về đúng
    // trang thay vì 404. Chỉ áp dụng khi danh mục đích tồn tại và đang công khai
    // — không tự tạo chuyển hướng cho slug không có thật.
    if (slug === "cashew") {
      const kernels = all.find((c) => c.slug === "cashew-kernels"
        && c.status === "published" && c.is_published);
      if (kernels) permanentRedirect("/products/cashew-kernels");
    }
  }
  if (!cat) return { cat: null, allCategories: all, resolvedSlug: slug, isStaff, isPreview: false };
  const isPublished = cat.status === "published" && cat.is_published;
  // Người ngoài chỉ xem được category published; staff có categories.manage được xem trước nháp.
  if (!isPublished && !isStaff) return { cat: null, allCategories: all, resolvedSlug: slug, isStaff, isPreview: false };
  return { cat, allCategories: all, resolvedSlug: cat.slug, isStaff, isPreview: !isPublished };
});

export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const query = (await searchParams) ?? {};
  const lang = categoryLangParam(query.lang);
  const isVi = lang === "vi";
  const { cat, allCategories, isStaff, isPreview, resolvedSlug } = await resolveCategory(slug);
  if (!cat) notFound();

  const isVisibleCategory = (c: Category) => isStaff || (c.status === "published" && c.is_published);

  // Kiểm tra quan hệ Nhóm cha (Danh mục lớn) ↔ Nhóm nhỏ (Danh mục con) từ CRM
  const parentCategory = cat.parent_id
    ? (allCategories.find((c) => c.id === cat.parent_id && isVisibleCategory(c)) ?? null)
    : null;

  const childCategories = allCategories
    .filter((c) => c.parent_id === cat.id && isVisibleCategory(c))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.slug.localeCompare(b.slug));

  const siblingCategories = parentCategory
    ? allCategories
        .filter((c) => c.parent_id === parentCategory.id && isVisibleCategory(c))
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.slug.localeCompare(b.slug))
    : [];

  // Lấy sản phẩm trực tiếp của danh mục hiện tại + nếu là Danh mục lớn (Nhóm cha) thì tổng hợp cả sản phẩm của các Nhóm nhỏ trực thuộc
  const directProducts = await listPublicCategoryProducts(cat);
  const childProductsList = await Promise.all(
    childCategories.map(async (child) => ({
      child,
      products: await listPublicCategoryProducts(child),
    })),
  );

  const childGroups: ChildCategoryWithCount[] = childProductsList.map(({ child, products: items }) => ({
    category: child,
    name: categoryDisplayName(child, lang),
    intro: t(child.intro_i18n, "", lang) || "",
    productCount: items.length,
  }));

  // Danh mục của từng sản phẩm (để khớp phạm vi chứng nhận duyệt theo danh mục). Nhóm
  // cha phủ cả nhóm con nên đường dẫn luôn gồm danh mục hiện tại và danh mục cha.
  const parentPath = parentCategory ? [cat.id, parentCategory.id] : [cat.id];
  const categoryPathByProduct = new Map<string, string[]>();
  const seenProductIds = new Set<string>();
  const products: PublicCategoryProduct[] = [];
  for (const item of directProducts) {
    if (!seenProductIds.has(item.id)) {
      seenProductIds.add(item.id);
      products.push(item);
      categoryPathByProduct.set(item.id, parentPath);
    }
  }
  // Thẻ của nhóm nhỏ trỏ thẳng tới đường dẫn của nhóm nhỏ (không qua chuyển hướng 301).
  const productCategorySlugs: Record<string, string> = {};
  for (const { child, products: items } of childProductsList) {
    for (const item of items) {
      if (!seenProductIds.has(item.id)) {
        seenProductIds.add(item.id);
        products.push(item);
        categoryPathByProduct.set(item.id, [child.id, ...parentPath]);
        productCategorySlugs[item.id] = child.slug;
      }
    }
  }
  // Mỗi danh mục con đã xếp hạng riêng; gộp lại phải xếp hạng lại cả danh sách theo điểm hồ sơ
  // (xác thực không cộng điểm). Thẻ cùng điểm luân phiên theo ngày thay vì xếp theo tên A-Z.
  const tieBreak = { window: categoryTieWindow(Date.now()) };
  products.sort((a, b) => compareMarketplaceProducts(a, b, undefined, tieBreak));

  // Thanh nhóm nhỏ gọn 1 dòng ngay trên lưới sản phẩm (kiểu Shopee/Alibaba), thay cho khối thẻ to.
  // Danh mục lớn: "All" đang chọn + từng nhóm nhỏ. Nhóm nhỏ: "All" trỏ về danh mục lớn + các nhóm cùng cấp.
  // Mỗi tab là một liên kết thường tới trang danh mục riêng nên URL, routing và SEO giữ nguyên.
  const allTabLabel = isVi ? "Tất cả" : "All";
  let subcategoryTabs: SubcategoryTab[] = [];
  if (childGroups.length > 0) {
    subcategoryTabs = [
      { key: cat.id, label: allTabLabel, href: categoryPath(cat.slug, { lang }), count: products.length, active: true },
      ...childGroups.map(({ category: child, name, productCount }) => ({
        key: child.id, label: name, href: categoryPath(child.slug, { lang }), count: productCount, active: false,
      })),
    ];
  } else if (parentCategory && siblingCategories.length > 0) {
    const family = await listPublicCategoryFamilyProducts(parentCategory).catch(() => []);
    const countBySlug = new Map<string, number>();
    for (const item of family) countBySlug.set(item.categorySlug, (countBySlug.get(item.categorySlug) ?? 0) + 1);
    subcategoryTabs = [
      { key: parentCategory.id, label: allTabLabel, href: categoryPath(parentCategory.slug, { lang }), count: family.length, active: false },
      ...siblingCategories.map((sib) => ({
        key: sib.id, label: categoryDisplayName(sib, lang), href: categoryPath(sib.slug, { lang }),
        count: sib.id === cat.id ? products.length : (countBySlug.get(sib.slug) ?? 0), active: sib.id === cat.id,
      })),
    ];
  }
  // Nhóm nhỏ chưa có sản phẩm nào thì không hiện tab (tránh dẫn người mua vào trang trống).
  subcategoryTabs = subcategoryTabs.filter((tab, index) => index === 0 || tab.active || tab.count > 0);

  /*
   * Bộ lọc chứng nhận: chỉ chứng nhận đã duyệt, công khai, còn hạn và được gắn cho
   * đúng sản phẩm mới vào danh sách; số đếm trên chip tính từ tập sản phẩm này.
   */
  const {
    certificates: categoryCertificates,
    media: categoryCertificateMedia,
    scopes: categoryCertificateScopes,
    optouts: categoryCertificateOptouts,
  } = await readCategoryCertificateData(getStore(), products.map((product) => product.supplierId));
  const schemesByProduct = certificateSchemesByProduct(
    products.map((product) => ({
      id: product.id,
      supplierId: product.supplierId,
      categoryId: (categoryPathByProduct.get(product.id) ?? parentPath)[0],
      categoryPath: categoryPathByProduct.get(product.id) ?? parentPath,
    })),
    categoryCertificates,
    categoryCertificateMedia,
    undefined,
    { scopes: categoryCertificateScopes, optouts: categoryCertificateOptouts },
  );
  const certificateFacets = buildCertificateFacets(schemesByProduct);
  const selectedSchemes = parseCertificateSchemeQuery(query.cert);
  const certificateMatches = selectedSchemes.length === 0
    ? products
    : products.filter((product) => productMatchesCertificateSchemes(schemesByProduct, product.id, selectedSchemes));
  // Bộ lọc "Verified by Vexim" (?verified=export,factory,partner): không bật sẵn; số đếm theo danh sách
  // đã lọc chứng nhận. Chỉ lọc, không đổi thứ tự (xác thực không cộng điểm xếp hạng).
  const selectedVerified = parseVerifiedFilterQuery(query.verified);
  const verifiedFacets = buildVerifiedFacets(certificateMatches.filter((product) => !product.isDemo && !product.isDemoSupplier));
  const visibleProducts = selectedVerified.length === 0
    ? certificateMatches
    : certificateMatches.filter((product) => !product.isDemoSupplier && matchesVerifiedFilters(product.verificationSteps, product.l2Scope, selectedVerified));

  const sponsored = !isPreview ? await pilotPlacement(cat.slug, visibleProducts) : null;
  /*
   * Vùng đẩy sản phẩm của gói bán thật, chọn theo cửa sổ mười phút. Gói chạy trên
   * kho local để xem được khi phát triển; lên production thì đọc từ bảng
   * `sponsored_pushes`. Lưới tự nhiên bỏ ra đúng những sản phẩm đã lên vùng đẩy,
   * nên không thẻ nào xuất hiện hai lần; việc bỏ ra làm ở phía giao diện vì chỉ ở
   * đó mới biết người xem có đang bật bộ lọc hay không.
   */
  const nowMs = Date.now();
  const db = getStore();
  const livePushes = await db.listSponsoredPushes({
    surface: "category",
    categorySlug: cat.slug,
    now: new Date(nowMs).toISOString(),
  });
  const sponsoredBand = pickSponsoredBand({
    pushes: livePushes,
    products: visibleProducts,
    slots: categorySponsoredSlots(visibleProducts.filter((product) => !product.isDemo && !product.isDemoSupplier).length, categorySlotConfig()),
    surface: "category",
    categorySlug: cat.slug,
    nowMs,
  });
  const categoryName = categoryDisplayName(cat, lang);
  const parentName = parentCategory ? categoryDisplayName(parentCategory, lang) : null;
  const h1 =
    cat.slug === "cashew"
      ? (isVi ? "Hạt Điều Việt Nam" : "Vietnam Cashew")
      : (t(cat.h1_i18n, "", lang) || (isVi ? `${categoryName} tại Việt Nam` : `Vietnam ${categoryName}`));
  const intro =
    t(cat.intro_i18n, "", lang) ||
    (isVi
      ? `Khám phá các sản phẩm ${categoryName.toLowerCase()} xuất khẩu của Việt Nam và nhà cung cấp đã xác thực. So sánh quy cách, MOQ, giá FOB tham khảo và các mục Vexim đã xác thực (hồ sơ doanh nghiệp & tình trạng giữ chứng chỉ, kiểm tra nhà máy, lịch sử giao hàng xuất khẩu), rồi gửi yêu cầu báo giá cho nhà cung cấp bạn chọn hoặc gửi yêu cầu và chúng tôi tìm nhà cung cấp phù hợp.`
      : `Explore export-ready Vietnamese ${categoryName.toLowerCase()} products and verified suppliers. Compare specifications, MOQ, reference FOB pricing, and Vexim verification badges (business documents & certificate holder status, factory review, and export delivery history), then request a quote from the supplier you choose or send your requirements and we look for suppliers that match.`);

  // Sanitize body để chặn HTML/script độc từ CMS (chỉ cho p/h2-h4/ul/ol/li/a/strong/em/br).
  const bodyRaw = t(cat.body_i18n, "", lang);
  const body = bodyRaw ? sanitizeHtml(bodyRaw) : "";
  const isDemo = products.some((p) => p.isDemo);
  const hasProducts = products.length > 0;
  const rfqHref = `/rfq?category=${encodeURIComponent(cat.slug)}`;

  const columns: CategoryColumn[] = Array.isArray(cat.spec_columns) ? (cat.spec_columns as CategoryColumn[]) : [];
  const rows: CategoryRow[] = Array.isArray(cat.spec_rows) ? (cat.spec_rows as CategoryRow[]) : [];
  const facts: CategoryFact[] = Array.isArray(cat.buying_facts) ? (cat.buying_facts as CategoryFact[]) : [];
  const faqs = categoryFaqs(cat.faq_i18n);
  const filters: CategoryFilter[] = normalizeCategoryFilters(cat.filters);

  // Schema cho trang danh mục: đường dẫn breadcrumb luôn có (gồm cả Nhóm cha nếu đây là Nhóm nhỏ); ItemList chỉ khi đã có sản phẩm.
  const breadcrumbElements = [
    { "@type": "ListItem", position: 1, name: isVi ? "Trang chủ" : "Home", item: SITE_URL },
    { "@type": "ListItem", position: 2, name: isVi ? "Sản phẩm" : "Products", item: `${SITE_URL}/#categories` },
    ...(parentCategory && parentName
      ? [
          {
            "@type": "ListItem",
            position: 3,
            name: parentName,
            item: `${SITE_URL}/products/${encodeURIComponent(parentCategory.slug)}`,
          },
          {
            "@type": "ListItem",
            position: 4,
            name: categoryName,
            item: `${SITE_URL}/products/${encodeURIComponent(resolvedSlug)}`,
          },
        ]
      : [
          {
            "@type": "ListItem",
            position: 3,
            name: categoryName,
            item: `${SITE_URL}/products/${encodeURIComponent(resolvedSlug)}`,
          },
        ]),
  ];

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbElements,
  };
  // JSON-LD bám đúng danh sách đang hiển thị: trang đã lọc chỉ khai báo sản phẩm còn lại.
  const itemListJsonLd = visibleProducts.length > 0 ? {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${categoryName} products`,
    itemListElement: visibleProducts.map((p, index) => ({
      "@type": "ListItem", position: index + 1, name: p.name,
      url: `${SITE_URL}/products/${encodeURIComponent(productCategorySlugs[p.id] ?? cat.slug)}/${encodeURIComponent(p.id)}`,
      ...(productImageUrl(p) ? { image: productImageUrl(p) } : {}),
    })),
  } : null;

  const breadcrumbItems = [
    { label: isVi ? "Trang chủ" : "Home", href: "/" },
    { label: isVi ? "Sản phẩm" : "Products", href: "/#categories" },
    ...(parentCategory && parentName
      ? [{ label: parentName, href: `/products/${parentCategory.slug}` }]
      : []),
    { label: categoryName },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd) }} />
      {itemListJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(itemListJsonLd) }} />}
      {faqs.length > 0 && (
        <script
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{
            __html: safeJsonLd({
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            }),
          }}
        />
      )}
      {isPreview && (
        <div className="sticky top-[60px] z-20 bg-amber-100 px-4 py-2 text-center text-[12px] font-bold text-amber-900 shadow-sm ring-1 ring-amber-300">
          XEM TRƯỚC (NHÁP) – Chỉ nhân viên đăng nhập mới thấy trang này. Khách quốc tế sẽ thấy 404 cho đến khi Quản trị chuyển sang Đã đăng.
        </div>
      )}
      {isDemo && (
        <div className="sticky top-[60px] z-20 bg-amber-400 px-4 py-2 text-center text-[12px] font-bold text-amber-950 shadow-sm">
          DEMO DATA · Sample profiles for preview only. Not real suppliers.
        </div>
      )}
      <div className="mx-auto w-full max-w-7xl px-5 pb-16 pt-6 sm:px-6 lg:px-8">
        <Breadcrumbs items={breadcrumbItems} />

        {hasProducts ? (
          <StateA
            cat={cat}
            products={visibleProducts}
            productCategorySlugs={productCategorySlugs}
            productCount={products.length}
            certificateFacets={certificateFacets}
            selectedCertificateSchemes={selectedSchemes}
            verifiedFacets={verifiedFacets}
            selectedVerified={selectedVerified}
            sponsored={sponsored}
            sponsoredBand={sponsoredBand}
            categoryName={categoryName}
            h1={h1}
            intro={intro}
            childGroups={childGroups}
            subcategoryTabs={subcategoryTabs}
            body={body}
            columns={columns}
            rows={rows}
            facts={facts}
            faqs={faqs}
            filters={filters}
            rfqHref={rfqHref}
            comparisonEnabled={!isPreview}
            page={categoryPageParam(query.page)}
            keepQuery={withoutPageParam(query)}
            lang={lang}
          />
        ) : (
          <StateB
            cat={cat}
            categoryName={categoryName}
            h1={h1}
            intro={intro}
            subcategoryTabs={subcategoryTabs}
            rfqHref={rfqHref}
            columns={columns}
            rows={rows}
            facts={facts}
            faqs={faqs}
            body={body}
            lang={lang}
          />
        )}

        {/* Điện thoại: không còn thanh "Request a quote" kéo ngang; nút Sourcing ở thanh menu dưới đáy làm việc này. */}
      </div>
    </>
  );
}

/* ============ Thanh nhóm nhỏ 1 dòng (danh mục lớn và các nhóm nhỏ cùng cấp) ============ */

function SubcategoryTabs({ tabs, label }: { tabs: SubcategoryTab[]; label: string }) {
  if (tabs.length < 2) return null;
  return (
    <nav aria-label={label} className="-mx-5 mt-4 px-5 sm:mx-0 sm:px-0">
      <ul className="flex gap-2 overflow-x-auto whitespace-nowrap pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => (
          <li key={tab.key} className="shrink-0">
            <Link
              href={tab.href}
              aria-current={tab.active ? "page" : undefined}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition ${
                tab.active
                  ? "bg-brand-800 text-white shadow-2xs"
                  : "border border-ink-200 bg-white text-ink-700 hover:border-brand-400 hover:text-brand-800"
              }`}
            >
              {tab.label}
              <span className={`font-medium ${tab.active ? "text-white/75" : "text-ink-400"}`}>({tab.count})</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ================== STATE A — đã có NCC ================== */

function StateA({
  cat, products, productCount, certificateFacets, selectedCertificateSchemes, verifiedFacets, selectedVerified,
  sponsored, sponsoredBand, categoryName, h1, intro, childGroups, subcategoryTabs, body, columns, rows, facts, faqs, filters, rfqHref, comparisonEnabled,
  page, keepQuery, lang, productCategorySlugs,
}: {
  cat: Category;
  products: PublicCategoryProduct[];
  productCategorySlugs: Record<string, string>;
  /** Số sản phẩm của danh mục trước khi lọc, để báo "không có sản phẩm khớp". */
  productCount: number;
  certificateFacets: CertificateFacet[];
  selectedCertificateSchemes: CertificateScheme[];
  verifiedFacets: VerifiedFacet[]; selectedVerified: VerifiedFilterCode[];
  sponsored: PilotPlacement | null; sponsoredBand: SponsoredBandItem[];
  categoryName: string; h1: string; intro: string; childGroups: ChildCategoryWithCount[]; body: string | null;
  subcategoryTabs: SubcategoryTab[];
  comparisonEnabled: boolean;
  columns: CategoryColumn[];
  rows: CategoryRow[];
  facts: CategoryFact[];
  faqs: Array<{ q: string; a: string }>;
  filters: CategoryFilter[];
  rfqHref: string;
  page: number;
  keepQuery: string;
  lang: "en" | "vi";
}) {
  // Lịch mùa vụ: chuẩn hóa để dữ liệu cũ hoặc thiếu trường không làm vỡ trang.
  const harvest = normalizeHarvest(cat.harvest);
  // Gợi ý tìm kiếm lấy từ từ khoá nhà cung cấp đã khai trên sản phẩm trong danh mục;
  // rỗng thì không hiện khối này.
  const relatedSearches = categoryKeywordSearches(products, { categoryName });
  const unitConfig = displayUnitsForCategory(cat.slug, cat.price_unit);
  const priceRange = buildPriceBlock(pricePointsFrom(products), {
    unit: unitConfig.primary,
    secondaryUnit: unitConfig.secondary,
    // Dữ liệu giai đoạn đầu phần lớn do nhân viên nhập tay từ nguồn ngoài (vd
    // Alibaba), chưa quen hệ thống nên có thể gắn nhầm quy cách hoặc lặp giá
    // mồi ở nhiều dòng. Yêu cầu đủ 15 NCC khác nhau cho mỗi quy cách trước khi
    // công bố khoảng giá — quy cách nào chưa đủ sẽ tự hiện lại khi có thêm NCC
    // thật tham gia, không cần ai bật tay.
    minDistinctSuppliers: 15,
  });
  const grades: string[] = [];
  for (const f of filters) {
    // "product_type" là bí danh của "grade" cho các danh mục gộp nhiều loại mặt hàng
    // (vd quế thanh/quế chẻ/hoa hồi trong cinnamon-star-anise) — component bộ lọc đã
    // xử lý hai khoá này như nhau (xem productMatchesFieldOption, activeGrades trong
    // CategoryProductGrid); thiếu nhánh này thì bộ lọc đã cấu hình trong CRM không
    // bao giờ hiện lên trang, dù dữ liệu đã có sẵn.
    const key = (f.key || "").toLowerCase();
    if ((key.includes("grade") || key === "product_type") && Array.isArray(f.options)) {
      for (const o of f.options) grades.push(typeof o === "string" ? o : o.label);
    }
  }
  return (
    <>
      <section className="mt-4">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-700">
          <span className="inline-flex h-5 items-center rounded-full bg-brand-50 px-2 ring-1 ring-brand-200">Vietnamese {categoryName.toLowerCase()}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[32px] font-black leading-[1.05] text-ink-900 sm:text-[42px]">
              {h1}
            </h1>
            <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink-600">{intro}</p>
          </div>
          {/* Điện thoại đã có "45 of 45 products" ngay trên lưới: ẩn chip đếm cho gọn. */}
          <div className="hidden items-center gap-3 sm:flex">
            <span className="rounded-full bg-brand-50 px-3 py-1 text-[12.5px] font-semibold text-brand-800 ring-1 ring-brand-200">
              {products.length} product{products.length > 1 ? "s" : ""}
            </span>
            <Link href={rfqHref} className="hidden sm:inline-flex btn btn-primary">Request a quote <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>

        <PriceRangeStrip outcome={priceRange} categoryName={categoryName} rfqHref={rfqHref} />

        {relatedSearches.length > 0 && (
          // Điện thoại: một hàng vuốt ngang thay vì xuống 3 dòng (chủ dự án yêu cầu 04/12/2026); máy tính giữ xuống dòng.
          <nav aria-label="Related searches" className={`mt-4 text-[12.5px] ${MOBILE_CHIP_ROW}`}>
            <span className="shrink-0 font-semibold text-ink-500">Related searches:</span>
            {relatedSearches.map((keyword) => (
              <Link key={keyword} href={`/search?q=${encodeURIComponent(keyword)}&cat=${encodeURIComponent(cat.slug)}`}
                className="shrink-0 rounded-full border border-ink-200 bg-white px-3 py-1 font-medium text-ink-700 transition hover:border-brand-400 hover:text-brand-800">
                {keyword}
              </Link>
            ))}
          </nav>
        )}

        <VerifiedFacetChips slug={cat.slug} facets={verifiedFacets} selected={selectedVerified} certificates={selectedCertificateSchemes} />
        <CertificateFacetChips slug={cat.slug} facets={certificateFacets} selected={selectedCertificateSchemes} verified={selectedVerified} />

        <SubcategoryTabs tabs={subcategoryTabs} label={`Sub-categories in ${categoryName}`} />

        {products.length === 0 ? (
          <div className="mt-4 rounded-xl border border-ink-200 bg-white p-6 text-center">
            <p className="text-[15px] font-bold text-ink-900">No products match these filters yet.</p>
            <p className="mt-1 text-[13px] leading-6 text-ink-600">
              {productCount} product{productCount === 1 ? "" : "s"} in this category, but none matches every selected
              certificate and Vexim verification.
            </p>
            <Link href={`/products/${encodeURIComponent(cat.slug)}`} className="btn btn-primary btn-sm mt-3">
              Clear filter
            </Link>
          </div>
        ) : (
          <CategoryProductGrid products={products} categorySlug={cat.slug} grades={grades} sponsored={sponsored}
            sponsoredBand={sponsoredBand} comparisonEnabled={comparisonEnabled}
            // Danh mục lớn đã có tab nhóm nhỏ ở trên: bỏ bộ lọc "Product type" chung chung trùng ý nghĩa.
            productFields={(cat.product_fields ?? []).filter((field) => !(childGroups.length > 0 && field.key === "product_type"))}
            page={page} keepQuery={keepQuery} productCategorySlugs={productCategorySlugs} lang={lang} />
        )}
      </section>

      {/* Keep hero_image for category cards/social metadata, not a duplicate
          decorative banner below an existing product catalog. */}

      {harvest && (
        <HarvestCalendarSection
          categoryName={categoryName}
          harvest={harvest}
          note={t(harvest.note_i18n, "", lang)}
        />
      )}

      <CategoryContentSections columns={columns} rows={rows} facts={facts} faqs={faqs} body={body} categoryName={categoryName} />

      <CtaBlock slug={cat.slug} />
    </>
  );
}

/* ============ Nội dung CMS dùng chung cho cả hai trạng thái ============ */

function CategoryContentSections({ columns, rows, facts, faqs, body, categoryName }: {
  columns: CategoryColumn[]; rows: CategoryRow[]; facts: CategoryFact[];
  faqs: Array<{ q: string; a: string }>; body: string | null; categoryName: string;
}) {
  return (
    <>
      {columns.length > 0 && rows.length > 0 && (
        <CollapsibleSection id="specs" eyebrow="Grade reference" title={`${categoryName} specification`} subtitle="Reference spec from the supplier's spec sheet. Final terms are agreed in your contract.">
          <div className="overflow-x-auto rounded-xl border border-ink-200">
            <table className="w-full min-w-[640px] border-collapse text-[14px]">
              <thead>
                <tr className="bg-ink-50 text-[12px] uppercase tracking-[0.08em] text-ink-500">
                  {columns.map((c) => (
                    <th key={c.key} className={"px-4 py-3 text-left font-semibold " + (c.width ?? "")}>
                      {c.label || c.key}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {rows.map((r) => (
                  <tr key={r.key} className="hover:bg-ink-50/60">
                    {columns.map((c) => {
                      const val = r.values?.[c.key] ?? "";
                      return (
                        <td key={c.key} className={"px-4 py-3 " + (c.emphasis ? "font-black text-brand-800" : "text-ink-700")}>{val}</td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CollapsibleSection>
      )}

      {facts.length > 0 && (
        <CollapsibleSection id="basics" eyebrow="Sourcing basics" title={`Buying ${categoryName.toLowerCase()} from Vietnam`} subtitle="Typical terms. Each supplier confirms their own in the quote.">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {facts.map((f) => (
              <Fact key={f.key || f.label} icon={iconByName(f.icon)} label={f.label} value={f.value} />
            ))}
          </dl>
        </CollapsibleSection>
      )}

      {body && (
        <section id="about" className="mt-14">
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-700">About this category</p>
          <h2 className="mt-2 text-[24px] font-bold leading-tight text-ink-900 sm:text-[28px]">{categoryName} from Vietnam</h2>
          <div className="prose prose-ink mt-4 max-w-none text-[15px] leading-relaxed text-ink-700" dangerouslySetInnerHTML={{ __html: body }} />
        </section>
      )}

      {faqs.length > 0 && (
        <section id="faq" className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-700">Common questions</p>
              <h2 className="mt-2 text-[26px] font-bold leading-tight text-ink-900 sm:text-[30px]">Questions buyers ask</h2>
            </div>
          </div>
          <ul className="mt-6 divide-y divide-ink-200 rounded-xl border border-ink-200 bg-white">
            {faqs.map((f) => (
              <li key={f.q} className="p-5 sm:p-6">
                <h3 className="text-[15px] font-bold text-ink-900">{f.q}</h3>
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink-600">{f.a}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/* ================== STATE B — chưa có NCC ================== */

function StateB({ cat, categoryName, h1, intro, subcategoryTabs, rfqHref, columns, rows, facts, faqs, body, lang }: {
  cat: Category; categoryName: string; h1: string; intro: string; subcategoryTabs: SubcategoryTab[]; rfqHref: string;
  columns: CategoryColumn[]; rows: CategoryRow[]; facts: CategoryFact[];
  faqs: Array<{ q: string; a: string }>; body: string | null; lang: "en" | "vi";
}) {
  const harvest = normalizeHarvest(cat.harvest);
  return (
    <>
    <section className="mt-6 grid gap-8 lg:grid-cols-[1.05fr_1fr] lg:items-start">
      <div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-700">
          <span className="inline-flex h-5 items-center rounded-full bg-brand-50 px-2 ring-1 ring-brand-200">Vietnamese {categoryName.toLowerCase()}</span>
        </div>
        <h1 className="mt-4 text-[34px] font-black leading-[1.05] text-ink-900 sm:text-[44px]">{h1}</h1>
        <p className="mt-5 max-w-xl text-[15.5px] leading-relaxed text-ink-700">{intro}</p>
        <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-ink-600">
          This category is still being filled. A supplier only appears here once we have checked their papers and the
          product details they are willing to share openly. When they do, you buy from them directly, the way you would
          take something off a shelf. We are only needed for what is not on the page yet.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href={rfqHref} className="btn btn-primary">Request a quote <ArrowRight className="h-4 w-4" /></Link>
          <p className="text-[12.5px] text-ink-500">Reply within <strong className="text-ink-800">1 business day</strong>.</p>
        </div>
        <dl className="mt-8 grid max-w-lg grid-cols-3 gap-x-6 gap-y-3 border-t border-ink-200 pt-5 text-[13px]">
          <HeroStat k="Before listing" v="Product review" />
          <HeroStat k="Reply" v="1 business day" />
          <HeroStat k="Language" v="English · Vietnamese" />
        </dl>
        {cat.hero_image && (
          <figure className="mt-8 overflow-hidden rounded-xl border border-ink-200">
            <div className="relative aspect-[21/9] w-full bg-ink-50">
              <Image src={cat.hero_image} alt={t(cat.hero_alt_i18n, "", lang) || categoryName} fill sizes="100vw" className="object-cover" priority />
            </div>
            <figcaption className="bg-ink-50 px-3 py-2 text-xs text-ink-600">Category overview image, not a product listing. Individual product photos appear with buyer-ready offers.</figcaption>
          </figure>
        )}
      </div>
      <div className="rounded-2xl border border-ink-200 bg-white p-6 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-600">If it is not on the page</p>
        <h2 className="mt-2 text-[20px] font-bold leading-tight text-ink-900">Looking for something we have not listed?</h2>
        <p className="mt-1 text-[13.5px] text-ink-600">
          Start with the supplier whenever a listing fits: read their spec and send your request straight to them, no
          step through us. If the grade, the packing or the volume you need is not here, tell us and we will look at
          producers outside these pages. Sign in with an email code to post a free buying request and follow its progress in your account.
        </p>
        <ul className="mt-5 space-y-2 text-[13.5px] text-ink-700">
          <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />The product, the size or the grade you are after.</li>
          <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Volume, packing and the port it ships to.</li>
          <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Certificates your market asks for (HACCP, BRC, organic and so on).</li>
        </ul>
        <Link href={rfqHref} className="btn btn-primary mt-6 w-full justify-center">Send us the details <ArrowRight className="h-4 w-4" /></Link>
        <div className="mt-5 rounded-lg bg-ink-50 p-4 text-[12.5px] text-ink-600">
          <p className="font-semibold text-ink-800">Product listings coming soon.</p>
          <p className="mt-1 leading-relaxed">Suppliers are checked before they go up, which is why this page is still empty. Until the first listings are live, you can post a buying request and follow updates in your account.</p>
        </div>
      </div>
    </section>

    <SubcategoryTabs tabs={subcategoryTabs} label={`Sub-categories in ${categoryName}`} />

    {harvest && (
      <HarvestCalendarSection
        categoryName={categoryName}
        harvest={harvest}
        note={t(harvest.note_i18n, "", lang)}
      />
    )}

    <CategoryContentSections columns={columns} rows={rows} facts={facts} faqs={faqs} body={body} categoryName={categoryName} />
    <CtaBlock slug={cat.slug} />
    </>
  );
}

/* ================== Shared components ================== */

function CollapsibleSection({ id, eyebrow, title, subtitle, children }: { id: string; eyebrow: string; title: string; subtitle: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-14">
      <details open className="group">
        <summary className="flex cursor-pointer list-none items-start justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-700">{eyebrow}</p>
            <h2 className="mt-2 text-[24px] font-bold leading-tight text-ink-900 sm:text-[28px]">{title}</h2>
            <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink-600">{subtitle}</p>
          </div>
          <ChevronDown className="mt-2 h-5 w-5 shrink-0 text-ink-400 transition group-open:rotate-180" />
        </summary>
        <div className="mt-6">{children}</div>
      </details>
    </section>
  );
}

function CtaBlock({ slug, compact }: { slug: string; compact?: boolean }) {
  return (
    <section className={"overflow-hidden rounded-2xl border border-ink-200 bg-gradient-to-br from-brand-50 via-white to-white " + (compact ? "mt-10" : "mt-14")}>
      <div className="grid gap-6 p-8 sm:p-10 lg:grid-cols-[1.3fr_1fr] lg:items-center">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-700">Need a specific spec?</p>
          <h3 className="mt-2 text-[24px] font-bold leading-snug text-ink-900 sm:text-[28px]">Can&apos;t find what you need?</h3>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-ink-700">If nothing on this page fits, tell us the grade, the volume, the destination and the date you need it. We will look at producers who are not listed here and come back with options, each one marked with what we have checked.</p>
          <ul className="mt-4 grid gap-1.5 text-[13.5px] text-ink-700 sm:grid-cols-2">
            {["Matching grade and specs", "MOQ and price guidance", "Factory verification notes", "Help with samples"].map((it) => (
              <li key={it} className="flex items-start gap-1.5"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />{it}</li>
            ))}
          </ul>
        </div>
        <div className="flex lg:justify-end">
          <Link href={`/rfq?category=${encodeURIComponent(slug)}`} className="btn btn-primary">Request a quote <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </div>
    </section>
  );
}

function HeroStat({ k, v }: { k: string; v: string }) {
  return (<div><dt className="text-[11px] uppercase tracking-wider text-ink-400">{k}</dt><dd className="mt-0.5 text-[14.5px] font-bold text-ink-900">{v}</dd></div>);
}

function Fact({ icon: Icon, label, value }: { icon: ComponentType<{ className?: string }>; label: string; value: string }) {
  return (<div className="flex gap-3 rounded-xl border border-ink-200 bg-white p-5"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><Icon className="h-5 w-5" /></div><div><dt className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink-500">{label}</dt><dd className="mt-1 text-[14px] leading-relaxed text-ink-800">{value}</dd></div></div>);
}

function CardStat({ k, v }: { k: string; v: ReactNode }) {
  return (<div><dt className="text-[10.5px] uppercase tracking-wider text-ink-400">{k}</dt><dd className="text-[13px] font-medium text-ink-800">{v}</dd></div>);
}

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  scale: Scale, package: PackageCheck, ship: Ship, anchor: Anchor, calendar: CalendarRange, users: Users,
  factory: Factory, check: CheckCircle2, shield: ShieldCheck,
};
function iconByName(name?: string): ComponentType<{ className?: string }> {
  if (!name) return CheckCircle2;
  return ICON_MAP[name.toLowerCase()] ?? CheckCircle2;
}
