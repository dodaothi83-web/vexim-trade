import "server-only";

import { getStore } from "@/lib/db";
import { getPublicSupplierBySlug, supplierTypeLabel } from "@/lib/public/catalog";
import { listCachedPublicSuppliers, listPublicCategoryProducts } from "@/lib/public/product-catalog";
import { productBelongsToCategory, withoutDirectContacts } from "@/lib/public/product-selection";
import { publicSupplierCertificates } from "@/lib/public/certificates";
import { isSyntheticSupplier } from "@/lib/public/supplier-seo";
import { supplierShortName } from "@/lib/public/supplier-name";
import {
  supplierAddressDisplay, supplierAnnualFigureLabel, supplierAnnualOutputDisplay, supplierCapacityDisplay, supplierExportMarketsDisplay,
  supplierIncotermsDisplay, supplierLegalNameDisplay, supplierMarketsDisplay, supplierMoqDisplay, supplierPaymentTermsDisplay,
  supplierPortsDisplay, supplierProductsDisplay, supplierProvinceDisplay, supplierSummaryDisplay,
} from "@/lib/public/supplier-english";
import { storefrontStatLabel, storefrontStatValue } from "@/components/public/premium-storefront";
import { normalizeStorefrontTheme } from "@/lib/storefront-theme";
import { supplierPlanRules } from "@/lib/supplier-plans";
import { publicSupplierImagePath } from "@/lib/media/public-image-path";
import { publicMediaUrl, publicMediaUrlAt } from "@/lib/media/public-url";
import { verificationLabel, type PublicL2Scope } from "@/lib/verification-status";
import { VERIFICATION_DISPLAY_ORDER, type VerificationLevel } from "@/lib/types";
import { SITE_URL } from "@/lib/site";

/**
 * Dữ liệu bản PDF "Company profile" (chủ dự án duyệt mẫu 02/12/2026). Cùng điều kiện và cùng nội
 * dung với trang hồ sơ công khai: chỉ hồ sơ đang công khai, không phải hồ sơ thử; không có email,
 * số điện thoại hay tài liệu xác minh nội bộ.
 */
export interface CompanyProfile {
  url: string;
  premium: boolean;
  name: string;
  location: string;
  type: string;
  website: string | null;
  logo: string | null;
  cover: string | null;
  facts: string[];
  stats: Array<{ label: string; value: string }>;
  about: string;
  business: Array<[string, string]>;
  company: Array<[string, string]>;
  trade: Array<[string, string]>;
  checks: Array<{ title: string; text: string; done: boolean }>;
  steps: VerificationLevel[];
  certificates: Array<{ name: string; image: string | null; valid: string; issuer: string | null }>;
  products: Array<{ name: string; image: string | null; price: string | null; incoterm: string | null; moq: string; leadTime: string }>;
}

const safe = (value: string | null | undefined) => withoutDirectContacts((value ?? "").trim());
const rows = (pairs: Array<[string, string | null | undefined]>) => pairs.flatMap(([k, v]) => safe(v) ? [[k, safe(v)] as [string, string]] : []);

export async function loadCompanyProfile(slug: string): Promise<CompanyProfile | null> {
  const s = await getPublicSupplierBySlug(slug, await listCachedPublicSuppliers());
  if (!s || isSyntheticSupplier(s)) return null;
  const store = getStore();
  const [allCategories, rawCerts, rawMedia] = await Promise.all([
    store.listCategories({ publishedOnly: true }),
    store.listCertificates(s.id).catch(() => []),
    store.listMedia("supplier", s.id).catch(() => []),
  ]);
  const categories = allCategories.filter((c) => c.status === "published" && c.is_published);
  const premium = supplierPlanRules(s).premiumStorefront;
  const theme = normalizeStorefrontTheme(s.storefront_theme);
  const l2Scope: PublicL2Scope = s.approved_l2_scope ?? null;
  const steps = s.approved_verification_steps;

  // Thẻ sản phẩm lấy từ danh sách công khai của từng danh mục, cùng giá/MOQ với trang sản phẩm.
  const byCategory = new Map<string, string[]>();
  for (const p of s.main_products) {
    const category = categories.find((c) => productBelongsToCategory(p, c, categories));
    if (category) byCategory.set(category.slug, [...(byCategory.get(category.slug) ?? []), p.id]);
  }
  const cards = (await Promise.all([...byCategory].map(async ([catSlug, ids]) => {
    const category = categories.find((c) => c.slug === catSlug)!;
    return (await listPublicCategoryProducts(category)).filter((card) => ids.includes(card.id));
  }))).flat();
  const order = new Map(s.main_products.map((p, i) => [p.id, i]));
  cards.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

  const cover = premium ? publicSupplierImagePath(s, "cover") : null;
  const logo = publicSupplierImagePath(s, "profile");
  const location = safe(supplierProvinceDisplay(s)) ? `${safe(supplierProvinceDisplay(s))}, Vietnam` : "Vietnam";
  const capacityLabel = s.annual_output?.trim() ? supplierAnnualFigureLabel(supplierAnnualOutputDisplay(s)) : "Monthly capacity";
  const plannedScope: PublicL2Scope = s.supplier_type === "trading" ? "partner_contract" : s.supplier_type === "manufacturer" || s.supplier_type === "cooperative" ? "factory" : null;

  return {
    url: `${SITE_URL}/suppliers/${encodeURIComponent(s.slug || s.id)}`,
    premium,
    name: safe(supplierShortName(s)),
    location,
    type: `${supplierTypeLabel(s)}${s.private_label ? " · Private label stated" : ""}`,
    website: s.website ? s.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : null,
    logo: logo ? publicMediaUrl(logo) : null,
    cover: cover ? publicMediaUrlAt(cover, 1600) : null,
    facts: [s.founded_year ? `Founded ${s.founded_year}` : "", typeof s.employees === "number" && s.employees > 0 ? `${s.employees} employees` : ""].filter(Boolean),
    stats: premium ? theme.stats.map((stat) => ({ label: storefrontStatLabel(s, stat), value: storefrontStatValue(s, stat) })).filter((x) => x.value).slice(0, 4) : [],
    about: safe(supplierSummaryDisplay(s)),
    business: rows([["Main products", supplierProductsDisplay(s)], ["Markets served", supplierMarketsDisplay(s)]]),
    company: rows([["Legal name", supplierLegalNameDisplay(s)], ...(s.trade_name && s.trade_name !== s.name ? [["Trade name", s.trade_name] as [string, string]] : []),
      ["Registered address", supplierAddressDisplay(s) || location]]),
    trade: rows([
      ["Minimum order", supplierMoqDisplay(s)],
      ["Export ports / Incoterms", [...supplierPortsDisplay(s), ...supplierIncotermsDisplay(s)].join(" · ")],
      ["Lead time", s.lead_time_days ? `${s.lead_time_days} days` : ""],
      [capacityLabel, s.annual_output?.trim() ? supplierAnnualOutputDisplay(s) : supplierCapacityDisplay(s)],
      ["Payment terms", supplierPaymentTermsDisplay(s)],
      ["Export markets", supplierExportMarketsDisplay(s).join(", ")],
    ]),
    // Ghi đúng phạm vi từng bước như trang công khai; bước chưa xong không gợi ý là đã kiểm.
    checks: VERIFICATION_DISPLAY_ORDER.map((level) => {
      const done = steps.includes(level);
      const scope = level === 2 ? (done ? l2Scope : plannedScope) : null;
      const title = level === 1 ? "Business registration" : level === 2 ? verificationLabel(2, scope) : verificationLabel(3, null);
      const text = level === 1 ? (done ? "Business registration documents reviewed by Vexim." : "Business registration documents have not been reviewed yet.")
        : level === 2 ? (done ? safe(s.public_review_summaries[2]) || safe(s.partner_review_summary) || "Applies only to the reviewed scope." : "Covers a specific facility or partner contract.")
        : (done ? safe(s.public_review_summaries[3]) || "Applies only to the evidence reviewed." : "Covers delivery documents and the reviewed shipment scope.");
      return { title, text, done };
    }),
    steps,
    certificates: publicSupplierCertificates(s.id, rawCerts, rawMedia).slice(0, 4).map((c) => ({
      name: safe(c.shortName || c.name), image: c.imageUrl, valid: `Valid until ${c.validUntil}`,
      issuer: c.issuer ? safe(c.issuer) : null,
    })),
    products: cards.slice(0, 9).map((card) => ({
      name: safe(card.name), image: card.cardImagePath ?? card.imagePaths[0] ? publicMediaUrlAt((card.cardImagePath ?? card.imagePaths[0])!, 400) : null,
      price: card.price ? safe(card.price) : null, incoterm: card.incoterm, moq: safe(card.moq) || "On request",
      leadTime: card.leadTimeText || (card.leadTimeDays !== null ? `${card.leadTimeDays} days` : "On request"),
    })),
  };
}
