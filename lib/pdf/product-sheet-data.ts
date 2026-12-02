import "server-only";

import { getStore } from "@/lib/db";
import { listPublicCategoryProducts, shareableProductImages } from "@/lib/public/product-catalog";
import { productBelongsToCategory, withoutDirectContacts } from "@/lib/public/product-selection";
import { fieldsFor } from "@/lib/product-attributes";
import { parseProductSpecification, productSpecificationKey, publicProductLocationDisplay } from "@/lib/public/product-detail-display";
import { publicProductExportPortDisplay } from "@/lib/public/product-export-port";
import { packagingSummaryEnglish, samplePriceEnglish } from "@/lib/public/product-extras-display";
import { productShowsAplus, readAplusModules, type AplusModule } from "@/lib/products/aplus";
import { supplierPlanRules } from "@/lib/supplier-plans";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";
import { publicMediaUrl, publicMediaUrlAt } from "@/lib/media/public-url";
import type { PublicL2Scope } from "@/lib/verification-status";
import type { VerificationLevel } from "@/lib/types";
import { SITE_URL } from "@/lib/site";

/**
 * Dữ liệu bản PDF "Product sheet" (chủ dự án duyệt mẫu 02/12/2026). Đọc đúng những gì trang
 * sản phẩm công khai đang hiện, theo cùng điều kiện: danh mục đã công khai, sản phẩm có trong danh
 * sách công khai của danh mục, không phải hồ sơ thử. Không thêm liên hệ hay dữ liệu nội bộ nào.
 */
export interface ProductSheet {
  url: string;
  categoryName: string;
  name: string;
  summary: string;
  price: string | null;
  incoterm: string | null;
  quantity: { grade: string; incoterm: string; moq: string; tiers: Array<{ from: string; to: string | null; price: string }>; updatedAt: string | null } | null;
  gradeRows: Array<{ grade: string; price: string; incoterm: string; moq: string }>;
  options: string[];
  images: string[];
  terms: Array<[string, string]>;
  specs: Array<[string, string]>;
  detail: string | null;
  aplus: AplusModule[];
  premium: boolean;
  supplier: { name: string; logo: string | null; location: string; founded: number | null; website: string | null; steps: VerificationLevel[]; l2Scope: PublicL2Scope };
}

const clean = (value: string | null | undefined) => withoutDirectContacts((value ?? "").trim());

export async function loadProductSheet(slug: string, productId: string): Promise<ProductSheet | null> {
  const store = getStore();
  const [categories, product, media] = await Promise.all([
    store.listCategories({ publishedOnly: false }), store.getProduct(productId), store.listMedia("product", productId),
  ]);
  const category = categories.find((c) => c.slug === slug) ?? null;
  if (!category || category.status !== "published" || !category.is_published || !product) return null;
  const card = (await listPublicCategoryProducts(category)).find((p) => p.id === productId);
  if (!card || card.isDemo || product.supplier_id !== card.supplierId || !productBelongsToCategory(product, category, categories)) return null;
  const supplier = await store.getSupplier(card.supplierId);
  if (!supplier || supplier.status !== "published") return null;

  const planRules = supplierPlanRules(supplier, new Date(), await readPlanCatalog());
  const aplusAll = planRules.richContent ? readAplusModules(product.aplus_content, { supplierId: product.supplier_id, productId: product.id }) : [];
  const aplus = productShowsAplus(product, aplusAll, planRules.richContent) ? aplusAll.filter((m) => m.type !== "video") : [];

  const enSpec = product.spec_i18n?.en?.trim() || product.spec;
  const enPackaging = product.packaging_i18n?.en?.trim() || product.packaging;
  const parsed = parseProductSpecification(enSpec);
  const packaging = packagingSummaryEnglish(product) || parsed.find((r) => r.key === "packaging specification")?.value || enPackaging;
  const sample = product.sample_price_usd === 0 ? "Free sample" : samplePriceEnglish(product);
  const noGradeTable = !card.quantityOffer && card.gradeRows.length === 0;
  const terms: Array<[string, string]> = ([
    ...(noGradeTable ? [["Grade", card.attributes.grade ?? card.grade], ["MOQ", card.moq]] : []),
    ["Lead time", card.leadTimeText || (card.leadTimeDays !== null ? `${card.leadTimeDays} days` : "On request")],
    ...(noGradeTable ? [["Incoterm", card.incoterm]] : []),
    ["Packaging", packaging], ["Sample price", sample], ["Loading port", publicProductExportPortDisplay(product)],
    ["Raw material region", card.rawMaterialRegion], ["Input material origin", card.inputMaterialOrigin],
  ] as Array<[string, string | null | undefined]>).flatMap(([k, v]) => clean(v) ? [[k, clean(v)] as [string, string]] : []);

  const occupied = new Set(["grade", "product type", "product_type", "moq", "minimum order quantity (moq)", "packaging", "packaging specification",
    "reference price", "lead time", "incoterm", "export port", "loading port", ...terms.map(([k]) => productSpecificationKey(k))]);
  const fieldSpecs = fieldsFor(category).filter((f) => card.attributes[f.key]).map((f) => [f.label, card.attributes[f.key]] as [string, string]);
  const specs = [...parsed.map((r) => [r.label, r.value] as [string, string]), ...fieldSpecs]
    .filter(([label], i, all) => !occupied.has(productSpecificationKey(label)) && all.findIndex(([l]) => productSpecificationKey(l) === productSpecificationKey(label)) === i)
    .map(([k, v]) => [clean(k), clean(v)] as [string, string]).filter(([, v]) => v).slice(0, 14);

  const imagePaths = card.usesFormGallery ? card.imagePaths : shareableProductImages(media, product.id, product.featured_media_id, 3);
  const q = card.quantityOffer;
  return {
    url: `${SITE_URL}/products/${encodeURIComponent(category.slug)}/${encodeURIComponent(product.id)}`,
    categoryName: category.name_i18n?.en || category.name_i18n?.vi || category.slug,
    name: clean(card.name),
    summary: clean(product.description_i18n?.en?.trim() || product.description),
    price: card.price ? clean(card.price) : null,
    incoterm: card.incoterm,
    quantity: q ? { grade: clean(q.grade), incoterm: q.incoterm, moq: q.moq, tiers: q.tiers, updatedAt: q.updatedAt } : null,
    gradeRows: card.gradeRows.map((r) => ({ grade: clean(r.grade), price: r.priceText || "On request", incoterm: clean(r.incoterm || "FOB"), moq: clean(r.moq || "On request") })),
    options: [product.oem && "OEM", product.odm && "ODM", product.samples && "Samples available"].filter((x): x is string => !!x),
    images: imagePaths.slice(0, 3).map((path, i) => publicMediaUrlAt(path, i === 0 ? 1600 : 400)),
    terms, specs,
    detail: aplus.length ? null : clean(product.description_detail_i18n?.en?.trim() || product.description_detail) || null,
    aplus,
    premium: planRules.premiumStorefront,
    supplier: {
      name: clean(card.supplierName), logo: card.supplierProfileImage ? publicMediaUrl(card.supplierProfileImage) : null,
      location: publicProductLocationDisplay(card.province), founded: card.supplierFoundedYear,
      website: supplier.website?.replace(/^https?:\/\//, "").replace(/\/$/, "") || null,
      steps: card.verificationSteps, l2Scope: card.l2Scope ?? null,
    },
  };
}
