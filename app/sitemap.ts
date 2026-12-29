import type { MetadataRoute } from "next";

import { listPublishedNews, listPublishedViExport } from "@/lib/blog/queries";
import { getBlogCategory, VI_EXPORT_BLOG_CATEGORY } from "@/lib/blog/blog-categories";
import { getStore } from "@/lib/db";
import { getPublicSupplierBySlug, type PublicSupplierCard } from "@/lib/public/catalog";
import { listPublicCategoryProducts, loadPublicProductCatalogSnapshot, listCachedPublicSuppliers } from "@/lib/public/product-catalog";
import { hasTranslation } from "@/lib/public/i18n";
import { supplierProfileIndexable } from "@/lib/public/supplier-seo";
import { publicMediaPath, sitemapImages } from "@/lib/public/seo-images";
import { SITE_URL } from "@/lib/site";

/** Làm mới danh sách sau tối đa 60 giây */
export const revalidate = 60;

/** Cùng điều kiện với hreflang ở app/(public)/products/[slug]/page.tsx. */
const hasVietnameseTranslation = (c: { name_i18n?: Record<string, string>; seo_title_i18n?: Record<string, string>; seo_desc_i18n?: Record<string, string> }) =>
  hasTranslation(c.name_i18n, "vi") || hasTranslation(c.seo_title_i18n, "vi") || hasTranslation(c.seo_desc_i18n, "vi");

const NON_PRODUCTION = ["preview", "development"].includes(process.env.VERCEL_ENV ?? "") || process.env.VEXIM_DEPLOY_ENV === "staging";
const INDEXABLE = !NON_PRODUCTION && process.env.PUBLIC_SITE_INDEXABLE === "true";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Never advertise test pages or production canonical URLs from a staging host.
  if (NON_PRODUCTION) return [];
  // Blog pages always stay crawlable (existing content, unchanged for MVP).
  const posts = await listPublishedNews().catch(() => []);
  const viPosts = await listPublishedViExport().catch(() => []);
  const viBase = getBlogCategory(VI_EXPORT_BLOG_CATEGORY)!.basePath;
  const legalRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/privacy-policy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/cookie-policy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/terms-of-service`, changeFrequency: "yearly", priority: 0.3 },
    // Bản tiếng Anh của /quy-che-hoat-dong — trước đây có canonical + hreflang
    // nhưng không được khai trong sitemap, nên cặp song ngữ chỉ lộ một nửa.
    { url: `${SITE_URL}/platform-rules`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/thong-tin-chu-quan`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/quy-che-hoat-dong`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/dieu-khoan-su-dung`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/chinh-sach-bao-mat`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/khieu-nai`, changeFrequency: "yearly", priority: 0.3 },
  ];
  const blogRoutes: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/blog`,
      lastModified: posts[0]?.updated_at ? new Date(posts[0].updated_at) : new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    ...posts.map((post) => ({
      url: `${SITE_URL}/blog/${post.slug}`,
      lastModified: new Date(post.updated_at),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    // Mục Kiến thức xuất khẩu (tiếng Việt): chỉ khai khi đã có bài, tránh trang danh sách rỗng.
    ...(viPosts.length ? [{
      url: `${SITE_URL}${viBase}`,
      lastModified: new Date(viPosts[0].updated_at),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }] : []),
    ...viPosts.map((post) => ({
      url: `${SITE_URL}${viBase}/${post.slug}`,
      lastModified: new Date(post.updated_at),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];

  if (!INDEXABLE) {
    // Pre-launch / staging: don't advertise landing or public-catalog pages.
    return [...legalRoutes, ...blogRoutes];
  }

  const store = getStore();
  const [categories, publishedSuppliers] = await Promise.all([
    store.listCategories({ publishedOnly: true }).catch(() => []),
    listCachedPublicSuppliers().catch(() => []),
  ]);

  // Directory cards do not check product media. Confirm the actual public profile
  // before advertising it to crawlers; a test or catalogue-only empty profile stays out.
  const searchableSuppliers: PublicSupplierCard[] = [];
  for (let i = 0; i < publishedSuppliers.length; i += 20) {
    const batch = await Promise.all(publishedSuppliers.slice(i, i + 20)
      .filter(supplierProfileIndexable)
      .map(async (s) => {
        const detail = await getPublicSupplierBySlug(s.slug || s.id, publishedSuppliers).catch(() => null);
        return detail && supplierProfileIndexable(detail) ? s : null;
      }));
    searchableSuppliers.push(...batch.filter((s): s is (typeof publishedSuppliers)[number] => s !== null));
  }

  const indexableCategories = categories.filter((c) => c.seo_indexable);
  // Share one catalog snapshot across categories, just as public listings do.
  const snapshot = indexableCategories.length ? await loadPublicProductCatalogSnapshot().catch(() => null) : null;
  const categoryProductLists = await Promise.all(
    indexableCategories.map(async (c) => {
      const products = snapshot ? await listPublicCategoryProducts(c, { snapshot }).catch(() => []) : [];
      return { slug: c.slug, products: products.filter((p) => !p.isDemo && p.id) };
    }),
  );
  // Image sitemap: chỉ ảnh sản phẩm buyer-shareable (đã qua cổng /public-media) của
  // sản phẩm thật, để máy tìm kiếm và hệ thống AI lấy được ảnh kèm đúng trang.
  const productImagePaths = (p: { cardImagePath?: string | null; imagePaths?: string[]; isDemoSupplier?: boolean }) =>
    p.isDemoSupplier ? [] : [p.cardImagePath, ...(p.imagePaths ?? [])].filter((x): x is string => !!x).map(publicMediaPath);
  const categoryImages = new Map(categoryProductLists.map(({ slug, products }) => [
    slug,
    sitemapImages([
      indexableCategories.find((c) => c.slug === slug)?.hero_image,
      ...products.slice(0, 9).map((p) => productImagePaths(p)[0]),
    ]),
  ]));
  const productRoutes: MetadataRoute.Sitemap = categoryProductLists.flatMap(({ slug, products }) =>
    products.map((product) => ({ product, images: sitemapImages(productImagePaths(product)) })).map(({ product, images }) => ({
      url: `${SITE_URL}/products/${encodeURIComponent(slug)}/${encodeURIComponent(product.id)}`,
      changeFrequency: "weekly" as const,
      priority: 0.65,
      ...(images.length ? { images } : {}),
    })),
  );

  const publicRoutes: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
      // Trang chủ dựng bản tiếng Việt thật qua ?lang=vi (xem app/(public)/page.tsx) —
      // khai hreflang để Google biết đây là hai biến thể ngôn ngữ, không phải trùng lặp.
      alternates: { languages: { en: SITE_URL, vi: `${SITE_URL}/?lang=vi` } },
    },
    {
      url: `${SITE_URL}/how-it-works`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
      alternates: { languages: { en: `${SITE_URL}/how-it-works`, vi: `${SITE_URL}/how-it-works?lang=vi` } },
    },
    {
      url: `${SITE_URL}/how-we-verify`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/buying-requests`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.6,
      alternates: { languages: { en: `${SITE_URL}/buying-requests`, vi: `${SITE_URL}/buying-requests?lang=vi` } },
    },
    {
      url: `${SITE_URL}/pricing`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
      alternates: { languages: { en: `${SITE_URL}/pricing`, vi: `${SITE_URL}/pricing?lang=vi` } },
    },
    {
      url: `${SITE_URL}/about`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
      alternates: { languages: { en: `${SITE_URL}/about`, vi: `${SITE_URL}/about?lang=vi` } },
    },
    {
      url: `${SITE_URL}/for-suppliers`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
      alternates: { languages: { en: `${SITE_URL}/for-suppliers`, vi: `${SITE_URL}/for-suppliers?lang=vi` } },
    },
    {
      url: `${SITE_URL}/for-suppliers/plans`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
      alternates: { languages: { en: `${SITE_URL}/for-suppliers/plans`, vi: `${SITE_URL}/for-suppliers/plans?lang=vi` } },
    },
    ...indexableCategories.map((c) => ({
      url: `${SITE_URL}/products/${encodeURIComponent(c.slug)}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.7,
      ...(categoryImages.get(c.slug)?.length ? { images: categoryImages.get(c.slug) } : {}),
      // Trang danh mục dựng bản tiếng Việt qua ?lang=vi khi category đã có bản dịch
      // trong CMS (xem app/(public)/products/[slug]/page.tsx). Chỉ khai alternate
      // `vi` khi bản dịch đó tồn tại thật, cùng điều kiện với metadata của trang —
      // sitemap và thẻ hreflang phải nói giống nhau.
      ...(hasVietnameseTranslation(c)
        ? {
          alternates: {
            languages: {
              en: `${SITE_URL}/products/${encodeURIComponent(c.slug)}`,
              vi: `${SITE_URL}/products/${encodeURIComponent(c.slug)}?lang=vi`,
            },
          },
        }
        : {}),
    })),
    ...productRoutes,
    ...searchableSuppliers
      .map((s) => ({ supplier: s, routeKey: (s.slug ?? "").trim() || (s.id ?? "").trim() }))
      .filter(({ routeKey }) => routeKey.length > 0 && routeKey !== "null" && routeKey !== "undefined")
      .map(({ supplier, routeKey }) => ({
        url: `${SITE_URL}/suppliers/${encodeURIComponent(routeKey)}`,
        lastModified: supplier.updated_at ? new Date(supplier.updated_at) : new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.6,
      })),
  ];

  return [...publicRoutes, ...blogRoutes, ...legalRoutes];
}
