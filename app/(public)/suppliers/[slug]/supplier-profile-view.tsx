import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { categoryPathOf, certificateLabelsForProducts } from "@/lib/public/certificate-badges";
import { readCategoryCertificateData } from "@/lib/public/category-certificate-data";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";

import { Breadcrumbs } from "@/components/ui";
import { SupplierStorefront } from "@/components/public/supplier-storefront";
import { DownloadPagePdf } from "@/components/download-page-pdf";
import { DownloadFactoryReport } from "@/components/download-factory-report";
import { VerifiedAttributeBadge } from "@/components/verified-attribute-badge";
import { getPublicSupplierBySlug } from "@/lib/public/catalog";
import { supplierChatAvailable } from "@/lib/chat/service";
import { SupplierChatButton } from "@/components/public/supplier-chat-button";
import { MobileActionBar } from "@/components/public/mobile-action-bar";
import { cache, Suspense } from "react";
import { getStore } from "@/lib/db";
import { publicSupplierCertificates } from "@/lib/public/certificates";
import { productBelongsToCategory, withoutDirectContacts } from "@/lib/public/product-selection";
import { publicProductTitle } from "@/lib/public/display-name";
import { supplierNameCase, supplierPublicName, supplierShortName } from "@/lib/public/supplier-name";
import { supplierAddressDisplay, supplierProvinceDisplay } from "@/lib/public/supplier-english";
import { supplierText } from "@/lib/public/supplier-display";
import { fill, supplierHref, supplierProfileCopy, supplierTypeName, type SupplierLang } from "@/lib/i18n/supplier-profile";
import { isSyntheticSupplier, safeJsonLd, supplierProfileIndexable } from "@/lib/public/supplier-seo";
import { SITE_URL } from "@/lib/site";
import { SupplierTrafficBeacon } from "@/components/supplier-traffic-beacon";
import { listCachedPublicSuppliers } from "@/lib/public/product-catalog";
import { absolutePublicMediaUrl, publicMediaUrl } from "@/lib/media/public-url";
import { publicSupplierImagePath } from "@/lib/media/public-image-path";

/**
 * Thân trang hồ sơ nhà cung cấp, dùng chung cho bản tiếng Anh (app/(public)/suppliers/[slug]) và bản
 * tiếng Việt dựng sẵn (app/(public)/suppliers/supplier-render/vi/[slug], xem lib/public/supplier-route.ts).
 * Không đọc cookie/phiên để cả hai bản đều dựng sẵn được (ISR).
 */
// Ảnh đại diện/ảnh bìa mới trỏ thẳng tới R2; ảnh khác vẫn qua /public-media (xem lib/media/public-url.ts).
const mediaUrl = publicMediaUrl;
const safe = (value: string | null | undefined) => withoutDirectContacts(value || "");

/**
 * Danh sách nhà cung cấp công khai dựng MỘT lần cho mỗi request (React cache): thẻ meta,
 * nội dung trang và khối "Explore other suppliers" trước đây dựng lại ba lần.
 */
const publicSuppliersForRequest = cache(() => listCachedPublicSuppliers());
const supplierBySlug = cache(async (slug: string) => getPublicSupplierBySlug(slug, await publicSuppliersForRequest()));

/**
 * Hồ sơ chưa có slug dùng địa chỉ theo id (/suppliers/<id>); Google và người mua có thể đã lưu
 * địa chỉ đó. Khi hồ sơ được đặt slug sau này, chuyển hướng vĩnh viễn (308) sang địa chỉ slug
 * thay vì báo 404. Chỉ áp dụng cho hồ sơ đang công khai.
 */
async function redirectLegacySupplierUrl(param: string, lang: SupplierLang): Promise<void> {
  const supplier = (await publicSuppliersForRequest()).find((s) => s.id === param && s.slug && s.slug !== param);
  if (supplier?.slug) permanentRedirect(supplierHref(`/suppliers/${encodeURIComponent(supplier.slug)}`, lang));
}

export async function supplierProfileMetadata(slug: string, lang: SupplierLang): Promise<Metadata> {
  const t = supplierProfileCopy[lang];
  const s = await supplierBySlug(slug);
  if (!s) {
    await redirectLegacySupplierUrl(slug, lang);
    return { title: t.notFound, robots: { index: false } };
  }
  const text = supplierText(s, lang);
  // Cùng cách viết tên với tiêu đề H1 (không để "TINIMEX COMPANY LIMITED" viết hoa toàn bộ).
  const name = safe(supplierShortName(s, lang));
  const base = `${SITE_URL}/suppliers/${encodeURIComponent(s.slug || s.id)}`;
  // Bản tiếng Việt (?lang=vi) tự trỏ canonical về chính nó, như trang danh mục; hai bản khai hreflang cho nhau.
  const url = lang === "vi" ? `${base}?lang=vi` : base;
  const summary = safe(text.summary).replace(/\s+/g, " ").trim();
  const description = summary.length > 155 ? `${summary.slice(0, 152).trimEnd()}…` :
    summary || fill(t.metaFallback, { name });
  const title = fill(t.metaTitle, { name, type: supplierTypeName(s.supplier_type, lang), province: safe(text.province) || t.vietnam });
  const index = process.env.PUBLIC_SITE_INDEXABLE === "true" && supplierProfileIndexable(s);
  return {
    title, description,
    alternates: { canonical: url, languages: { en: base, vi: `${base}?lang=vi`, "x-default": base } },
    robots: { index, follow: index },
    openGraph: { type: "profile", title, description, url, siteName: "Vexim Trade", locale: lang === "vi" ? "vi_VN" : "en_US",
      ...(s.profile_image ? { images: [{ url: absolutePublicMediaUrl(publicSupplierImagePath(s, "profile", 1024)!, SITE_URL), alt: name }] } : {}) },
  };
}

export async function SupplierProfileView({ slug, lang }: { slug: string; lang: SupplierLang }) {
  const t = supplierProfileCopy[lang];
  const s = await supplierBySlug(slug);
  if (!s) {
    await redirectLegacySupplierUrl(slug, lang);
    notFound();
  }
  const pagePath = supplierHref(`/suppliers/${encodeURIComponent(slug)}`, lang);

  const store = getStore();
  const [allCategories, rawCerts, rawSupplierMedia] = await Promise.all([
    store.listCategories({ publishedOnly: true }),
    store.listCertificates ? store.listCertificates(s.id).catch(() => []) : [],
    store.listMedia ? store.listMedia("supplier", s.id).catch(() => []) : [],
  ]);
  const categories = allCategories.filter((c) => c.status === "published" && c.is_published);
  const supplierCertificates = publicSupplierCertificates(s.id, rawCerts, rawSupplierMedia);
  const productCategory = (p: typeof s.main_products[number]) =>
    categories.find((c) => productBelongsToCategory(p, c, categories));
  // Chứng nhận trên thẻ sản phẩm của gian hàng: cùng luật với thẻ ở danh mục và trang chủ.
  const productCertificates = Object.fromEntries(await certificateLabelsForProducts(store, s.main_products.flatMap((p) => {
    const category = productCategory(p);
    return category ? [{ id: p.id, supplierId: s.id, categoryPath: categoryPathOf(category.id, categories) }] : [];
  }), readCategoryCertificateData(store, [s.id], { certificates: rawCerts, media: rawSupplierMedia }))
    .catch(() => new Map<string, string[]>()));
  const name = safe(supplierShortName(s, lang));
  // JSON-LD luôn dùng bản tiếng Anh (cùng dữ liệu có cấu trúc cho mọi bản).
  const summary = safe(supplierText(s, "en").summary);
  const synthetic = isSyntheticSupplier(s);
  const structured = supplierProfileIndexable(s);
  const profileUrl = `${SITE_URL}/suppliers/${encodeURIComponent(s.slug || s.id)}`;
  const coverPath = publicSupplierImagePath(s, "cover");
  const avatarPath = publicSupplierImagePath(s, "profile");
  const coverUrl = coverPath ? mediaUrl(coverPath) : null;
  const avatarUrl = avatarPath ? mediaUrl(avatarPath) : null;
  const steps = s.approved_verification_steps;
  // Chỉ mở chat khi nhà cung cấp có tài khoản cổng đang hoạt động để trả lời.
  const canChat = await supplierChatAvailable(store, s.id).catch(() => false);
  const related = (await publicSuppliersForRequest()).filter((r) => r.id !== s.id && !isSyntheticSupplier(r)).slice(0, 4);
  // A supplier directory lists links, not Product rich-result entities without offers/reviews.
  // Keep the existing public-product gates; never invent prices or ratings for RFQ listings.
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${profileUrl}#organization`, name, url: profileUrl,
        description: summary, ...(avatarUrl ? { image: avatarUrl.startsWith("/") ? `${SITE_URL}${avatarUrl}` : avatarUrl } : {}),
        // Năm thành lập và quy mô nhân sự chỉ đưa vào khi vòng kiểm tra giấy tờ
        // đã được phê duyệt, tức hai dữ kiện này đã đối chiếu với hồ sơ doanh nghiệp.
        ...(steps.includes(1) && s.founded_year ? { foundingDate: String(s.founded_year) } : {}),
        ...(steps.includes(1) && s.employees ? { numberOfEmployees: { "@type": "QuantitativeValue", value: s.employees } } : {}),
        address: { "@type": "PostalAddress", ...(safe(supplierAddressDisplay(s)) ? { streetAddress: safe(supplierAddressDisplay(s)) } : {}), addressRegion: safe(supplierProvinceDisplay(s)) || undefined, addressCountry: "VN" } },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
        { "@type": "ListItem", position: 2, name, item: profileUrl },
      ] },
      { "@type": "ItemList", name: `Products from ${name}`, itemListElement: s.main_products.flatMap((p) => {
        const category = productCategory(p);
        return category ? [{ "@type": "ListItem", name: safe(s.form_product_cards?.[p.id]?.name ?? publicProductTitle(p)),
            url: `${SITE_URL}/products/${encodeURIComponent(category.slug)}/${encodeURIComponent(p.id)}`,
            ...(s.product_image_paths[p.id] ? { image: absolutePublicMediaUrl(s.product_image_paths[p.id], SITE_URL) } : {}) }] : [];
      }).map((item, index) => ({ ...item, position: index + 1 })) },
    ],
  };

  const countView = !synthetic; // Lượt xem của nhân viên/NCC do /api/public/traffic loại (đọc phiên ở đó).
  return <div className="mx-auto max-w-7xl px-4 pb-20 pt-7 sm:px-6 lg:px-8">
    {countView && <SupplierTrafficBeacon pageKey={`profile:${s.id}`} profile={{ supplierId: s.id, slug: s.slug || s.id }} />}
    {structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />}
    <Breadcrumbs items={[{ label: t.home, href: supplierHref("/", lang) }, { label: name }]} />
    {synthetic && <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">{t.testProfile}</p>}

    <SupplierStorefront
      supplier={s}
      certificates={supplierCertificates}
      productCertificates={productCertificates}
      categories={categories}
      coverUrl={coverUrl}
      avatarUrl={avatarUrl}
      synthetic={synthetic}
      lang={lang}
      reportAction={synthetic ? undefined : (code) => <DownloadFactoryReport lang={lang} code={code} nextPath={`${pagePath}#factory-visit`} />}
      pdfAction={synthetic ? undefined : <DownloadPagePdf lang={lang} href={`/api/public/pdf/supplier/${encodeURIComponent(s.slug || s.id)}`}
        nextPath={pagePath} label={t.pdf} />}
      chatAction={canChat ? <Suspense fallback={null}><SupplierChatButton lang={lang} supplierId={s.id} supplierName={name} /></Suspense> : undefined}
    />

    {/* Điện thoại: hai nút bám đáy màn hình thay cho thanh menu. Hồ sơ thử không có nút liên hệ. */}
    {!synthetic && <MobileActionBar
      chat={canChat ? <Suspense fallback={null}><SupplierChatButton lang={lang} autoOpen={false} label={t.chat} supplierId={s.id} supplierName={name} /></Suspense> : undefined}
      quote={<Link href={supplierHref(`/rfq?suppliers=${encodeURIComponent(s.id)}`, lang)} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-3 text-sm font-bold text-white hover:bg-brand-800">{t.requestQuote} <ArrowRight className="h-4 w-4" /></Link>} />}

    {related.length > 0 && <section className="mt-12" aria-labelledby="related-title">
      <h2 id="related-title" className="text-left text-base font-semibold text-ink-900">{t.related}</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{related.map((r) => {
        const relatedName = supplierNameCase(safe(supplierPublicName(r, lang)));
        const relatedLogoPath = publicSupplierImagePath(r, "profile");
        const relatedLogoUrl = relatedLogoPath ? mediaUrl(relatedLogoPath) : null;
        // Thẻ cao bằng nhau: tên tối đa 2 dòng, hàng huy hiệu ghim đáy nên bốn thẻ luôn thẳng hàng.
        return <li key={r.id} className="h-full"><Link href={supplierHref(`/suppliers/${encodeURIComponent(r.slug || r.id)}`, lang)}
          className="flex h-full flex-col rounded-xl border border-ink-200 bg-white p-4 text-left transition hover:border-brand-200 hover:shadow-card">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-ink-100 bg-white text-lg font-bold text-brand-700">
              {relatedLogoUrl ? <>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={relatedLogoUrl} alt={fill(t.logoAlt, { name: relatedName })} loading="lazy" className="h-full w-full object-contain p-1" /></> : relatedName.charAt(0).toUpperCase() || "S"}
            </div>
            <div className="min-w-0 flex-1">
              <p title={relatedName} className="line-clamp-2 break-words text-left text-base font-semibold leading-6 text-ink-900">{relatedName}</p>
              <p className="mt-1 text-xs text-ink-600">{safe(supplierText(r, lang).province) || t.vietnam} · {supplierTypeName(r.supplier_type, lang)}</p>
            </div>
          </div>
          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3"><VerifiedAttributeBadge lang={lang} levels={r.approved_verification_steps} l2Scope={r.approved_l2_scope ?? null} align="left" /></div>
        </Link></li>;
      })}</ul>
    </section>}
  </div>;
}
