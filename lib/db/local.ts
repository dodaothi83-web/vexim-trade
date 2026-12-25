import type { ChatAttachment, ChatConversation, ChatMessage, SeoBrief, SeoBriefInput, SeoBriefRevision, SeoJob, SeoTopic, SeoTopicInput, SupplierServiceRequest, SupportConversation, SupportMessage } from "@/lib/types";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type {
  Activity,
  AppUser,
  AppUserInput,
  AppUserRecord,
  AuditLogEntry,
  Buyer,
  BuyerInput,
  BuyerRfqOutreach,
  BuyerSavedComparison,
  BuyerSavedList,
  BuyerSavedProduct,
  BuyerSignInToken,
  BuyerUser,
  BuyerUserInput,
  Category,
  Certificate,
  CertificateScope,
  Introduction,
  ProductCertificateOptout,
  Prospect,
  ProspectInput,
  ProspectActivity,
  ProspectActivityChannel,
  EmailAttachment,
  MailBlockedSender,
  EmailMessage,
  MediaAsset,
  MediaInput,
  MediaOwnerType,
  Post,
  PostStatus,
  SupplierGuide,
  BuyerService,
  Rfq,
  RfqAttachment,
  RfqBoardPost,
  RfqBoardStatus,
  SupplierBoardFollow,
  RfqMatch,
  RfqQuoteVersion,
  RfqThreadMessage,
  RfqPortalAlert,
  RfqLeadRating,
  SupplierNoticeRead,
  Supplier,
  SupplierCategory,
  SupplierCategoryRequest,
  SupplierInput,
  SupplierSubmission,
  SupplierSubmissionItem,
  SupplierSubmissionLink,
  SupplierVerificationRequest,
  SupplierProduct,
  SupplierProductInput,
  TemplateOverride,
  ProspectOutreachTemplate,
  SponsoredPush,
  SponsoredPushDaily,
  SponsoredRequest,
  Verification,
  PostRevision,
  SeoAgentSettings,
  AiUsageLog,
} from "@/lib/types";
import { SEED_BUYERS, SEED_PRODUCTS, SEED_SUPPLIERS } from "@/lib/db/seed";
import { DEFAULT_STUDIO_VALUES } from "@/lib/content-studio/settings-core";
import { STUDIO_TIMEZONE } from "@/lib/content-studio/constants";
import { PREVIEW_PEPPER_HARVEST, previewCategories, previewSeedRows } from "@/lib/db/preview-seed";
import { DEMO_SUPPLIERS } from "@/lib/db/demo-suppliers";
import { isTestOnlyProduct, productBelongsToCategory, productReviewApproved, withoutDirectContacts } from "@/lib/public/product-selection";
import { rfqChannel } from "@/lib/rfq/channel";
import { awaitingBuyerConfirm, isOpenPolicyRfq, rfqBuyerContact } from "@/lib/rfq/buyer-contact";
import { slotClaimDecision, slotClaimsThisMonth, slotExpired, slotReleasePatch } from "@/lib/rfq/slots";
import { isExpired } from "@/lib/media/readiness";
import {
  CASHEW_CATEGORY_CONFIG,
  DEFAULT_CATEGORY_CONFIG,
  PEPPER_CATEGORY_CONFIG,
} from "./category-seed";
import type { CategoryKnowledgeAiJobRow, CategoryKnowledgeEventRow, CategoryKnowledgeVersionRow, DataStore } from "@/lib/db/types";
import { L2_FACTORY_PHOTO_ITEMS, L3_EXPORT_ITEMS } from "@/lib/types";
import { effectiveL2Scope, isPartnerL2, l2ScopeMatchesSupplier } from "@/lib/l2-scope";
import { MAX_ITEMS_PER_KEY } from "@/lib/verification-submission";

const L3_EVIDENCE_KEYS = new Set<string>(L3_EXPORT_ITEMS.map((item) => item.key));
const L2_FACTORY_KEYS = new Set<string>(L2_FACTORY_PHOTO_ITEMS.map((item) => item.key));

function guardFactoryPending(row: SupplierSubmission, patch: Partial<SupplierSubmission>, _items: SupplierSubmissionItem[]): void {
  // Từ 11/2026 hồ sơ L2 là lịch hẹn xác minh qua cuộc gọi: chuyển sang chờ xử lý khi đủ
  // thông tin đặt lịch (khớp trigger guard_l2_factory_pending_evidence trên Supabase).
  void _items;
  if (row.target_level !== 2 || patch.status !== "pending_review" || row.status === "pending_review") return;
  const next = { ...row, ...patch };
  const slots = next.booking_slots ?? [];
  if (!next.booking_method || !next.booking_contact_name?.trim() || !next.booking_contact_phone?.trim() ||
      !next.booking_factory_address?.trim() || slots.length < 1 || !next.booking_consent_at) throw new Error("L2_BOOKING_INCOMPLETE");
}

interface LocalShape {
  chat_conversations?: ChatConversation[];
  chat_messages?: ChatMessage[];
  chat_attachments?: ChatAttachment[];
  support_conversations?: SupportConversation[];
  support_messages?: SupportMessage[];
  supplier_service_requests?: SupplierServiceRequest[];
  chat_presence?: Record<string, string>;
  users: AppUserRecord[];
  buyers: Buyer[];
  prospects: Prospect[];
  prospect_activities: ProspectActivity[];
  suppliers: Supplier[];
  products: SupplierProduct[];
  media: MediaAsset[];
  sponsored_pushes: SponsoredPush[];
  sponsored_push_daily?: SponsoredPushDaily[];
  sponsored_requests?: SponsoredRequest[];
  activities: Activity[];
  messages: EmailMessage[];
  template_overrides: TemplateOverride[];
  prospect_outreach_template_overrides: ProspectOutreachTemplate[];
  posts: Post[];
  seo_agent_settings?: SeoAgentSettings;
  ai_usage_log?: AiUsageLog[];
  seo_topics?: SeoTopic[];
  seo_briefs?: SeoBrief[];
  seo_brief_revisions?: SeoBriefRevision[];
  category_knowledge_versions?: CategoryKnowledgeVersionRow[];
  category_knowledge_ai_jobs?: CategoryKnowledgeAiJobRow[];
  category_knowledge_events?: CategoryKnowledgeEventRow[];
  seo_jobs?: SeoJob[];
  post_revisions?: PostRevision[];
  supplier_guides?: SupplierGuide[];
  buyer_services?: BuyerService[];
  attachments: EmailAttachment[];
  mail_blocked_senders?: MailBlockedSender[];
  // RFQ FOUNDATION
  categories: Category[];
  supplier_categories: SupplierCategory[];
  supplier_category_requests: SupplierCategoryRequest[];
  supplier_verification_requests: SupplierVerificationRequest[];
  supplier_submissions: SupplierSubmission[];
  supplier_submission_items: SupplierSubmissionItem[];
  supplier_submission_links: SupplierSubmissionLink[];
  certificates: Certificate[];
  certificate_scopes?: CertificateScope[];
  product_certificate_optouts?: ProductCertificateOptout[];
  verifications: Verification[];
  rfqs: Rfq[];
  rfq_attachments: RfqAttachment[];
  rfq_board_posts?: RfqBoardPost[];
  supplier_board_follows?: SupplierBoardFollow[];
  rfq_board_digests?: Array<{ supplier_id: string; digest_date: string; post_ids: string[]; status: string }>;
  rfq_matches: RfqMatch[];
  rfq_quote_versions?: RfqQuoteVersion[];
  rfq_thread_messages?: RfqThreadMessage[];
  rfq_portal_alerts?: RfqPortalAlert[];
  rfq_lead_ratings?: RfqLeadRating[];
  supplier_portal_notice_reads?: SupplierNoticeRead[];
  introductions: Introduction[];
  audit_log: AuditLogEntry[];
  /** Tài khoản người mua — tách khỏi `users` (nhân viên) và `buyers` (hồ sơ CRM). */
  buyer_users?: BuyerUser[];
  buyer_sign_in_tokens?: BuyerSignInToken[];
}

const FILE = path.join(process.cwd(), "data", "local-db.json");

/** Trần danh sách đã lưu: đủ rộng để dùng thật, đủ hẹp để một dòng JSON không phình. */
const MAX_BUYER_SAVED_PRODUCTS = 100;
const MAX_BUYER_SAVED_COMPARISONS = 30;

const g = globalThis as unknown as { __veximLocal?: LocalShape; __veximLocalMigrated?: boolean };

function nowISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() - offsetDays);
  return d.toISOString();
}

function seed(): LocalShape {
  function normalizeSupplier(s: Omit<Supplier, "id" | "created_at" | "updated_at">, idx: number): Supplier {
    const slugBase = (s.trade_name || s.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || `supplier-${idx + 1}`;
    // Map role cũ -> supplier_type
    const supplier_type =
      s.role === "manufacturer"
        ? "manufacturer"
        : s.role === "trader" || s.role === "agent" || s.role === "exporter"
          ? "trading"
          : null;
    return {
      ...s,
      slug: `${slugBase}-${idx + 1}`,
      display_name: s.trade_name || s.name,
      supplier_type,
      founded_year: null,
      employees: null,
      summary_i18n: { en: s.products ?? "" },
      moq_text: null,
      capacity_per_month: null,
      ports: [],
      incoterms: [],
      export_markets: (s.markets ?? "").split(",").map((m) => m.trim()).filter(Boolean),
      private_label: false,
      verification_level: 1,
      verified_at: nowISO(60 + idx * 5),
      next_reverify_at: null,
      rating_avg: s.rating ?? null,
      rating_count: s.rating ? 3 : 0,
      fob_min: null,
      fob_max: null,
      fob_unit: null,
      fob_currency: "USD",
      fob_updated_at: null,
      fob_publicly_visible: false,
    } as unknown as Supplier;
  }

  const suppliers: Supplier[] = SEED_SUPPLIERS.map((s, i) => ({
    ...normalizeSupplier(s, i),
    id: `sup-seed-${i + 1}`,
    created_at: nowISO(60 + i * 5),
    updated_at: nowISO(60 + i * 5),
  }));

  const buyers: Buyer[] = SEED_BUYERS.map((raw, i) => {
    const { supplier_ref, ...rest } = raw;
    const supplier =
      supplier_ref === null || supplier_ref === undefined
        ? null
        : suppliers[supplier_ref] ?? null;
    return {
      ...rest,
      id: `buy-seed-${i + 1}`,
      supplier_id: supplier ? supplier.id : null,
      created_at: nowISO(45 - i * 4),
      updated_at: nowISO(Math.max(0, 12 - i * 2)),
    } satisfies Buyer;
  });

  const activities: Activity[] = buyers.flatMap((b, i) => {
    const rows: Activity[] = [
      {
        id: randomUUID(),
        buyer_id: b.id,
        type: "created",
        from_stage: null,
        to_stage: "lead",
        message: `Tạo khách hàng "${b.company}"`,
        created_by: b.owner,
        created_at: b.created_at,
      },
    ];
    if (b.stage !== "lead") {
      rows.push({
        id: randomUUID(),
        buyer_id: b.id,
        type: "stage_change",
        from_stage: "lead",
        to_stage: b.stage,
        message: `Chuyển trạng thái sang ${b.stage}`,
        created_by: b.owner,
        created_at: b.updated_at,
      });
    }
    void i;
    return rows;
  });

  function normalizeProduct(raw: typeof SEED_PRODUCTS[number], idx: number, supId: string): SupplierProduct {
    const { supplier_ref: _sr, ...rest } = raw;
    const name = (rest as Partial<SupplierProduct>).name ?? `Product ${idx + 1}`;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || `product-${idx + 1}`;
    return {
      ...(rest as SupplierProduct),
      name,
      slug,
      name_i18n: { en: name },
      specs: {},
      images: [],
      moq_qty: null,
      moq_unit: null,
      supplier_id: supId,
      ready_for_buyer: false,
    } as SupplierProduct;
  }

  const products: SupplierProduct[] = SEED_PRODUCTS.map((raw, i) => {
    const supId = suppliers[raw.supplier_ref]?.id ?? "";
    return {
      ...normalizeProduct(raw, i, supId),
      id: `prod-seed-${i + 1}`,
      created_at: nowISO(40 - i),
      updated_at: nowISO(Math.max(0, 10 - i)),
    } satisfies SupplierProduct;
  });

  // Seed categories ở local để trang công khai render trong dev — nội dung chi tiết
  // (spec/buying facts/FAQ) được điền qua migrateCategoryDefaults() từ category-seed.ts.
  type CatSeed = { slug: string; nameEn: string; introEn: string; seoEn: string; order: number; parent?: string; content?: keyof typeof seedContentMap };
  const seedContentMap = {
    "nuts-kernels": {
      ...DEFAULT_CATEGORY_CONFIG,
      kicker: "Cashew, macadamia & processed nuts",
      active_on_homepage: true,
    },
    cashew: CASHEW_CATEGORY_CONFIG,
    pepper: PEPPER_CATEGORY_CONFIG,
    coffee: { ...DEFAULT_CATEGORY_CONFIG, hero_image: "/images/categories/coffee.jpg", kicker: "Robusta & Arabica", active_on_homepage: true },
    cinnamon: { ...DEFAULT_CATEGORY_CONFIG, hero_image: "/images/categories/cinnamon.jpg", kicker: "Sticks, split, powder", active_on_homepage: true },
    coconut: { ...DEFAULT_CATEGORY_CONFIG, hero_image: "/images/categories/coconut.jpg", kicker: "Desiccated, milk, oil", active_on_homepage: true },
    rice: { ...DEFAULT_CATEGORY_CONFIG, hero_image: "/images/categories/rice.jpg", kicker: "Jasmine, ST25, Japonica", active_on_homepage: true },
  } as const;
  const catSeeds: CatSeed[] = [
    { slug: "nuts-kernels", nameEn: "Nuts & kernels", introEn: "Vietnamese cashew kernels, macadamia and processed nuts from audited factories.", seoEn: "Verified Vietnamese nut & kernel suppliers by grade, MOQ and certification.", order: 10, content: "nuts-kernels" },
    { slug: "cashew", nameEn: "Cashew kernels", introEn: CASHEW_CATEGORY_CONFIG.intro!, seoEn: CASHEW_CATEGORY_CONFIG.seo_desc!, order: 11, parent: "nuts-kernels", content: "cashew" },
    { slug: "macadamia", nameEn: "Macadamia", introEn: "Vietnamese macadamia kernels and in-shell from Tây Nguyên plantations.", seoEn: "Vietnamese macadamia suppliers – graded kernels & in-shell.", order: 12, parent: "nuts-kernels" },
    { slug: "coffee", nameEn: "Coffee", introEn: "Robusta and Arabica green coffee from Central Highlands; washed, natural and honey-processed lots.", seoEn: "Vietnamese Robusta/Arabica green coffee exporters.", order: 20, content: "coffee" },
    { slug: "pepper-spices", nameEn: "Pepper & spices", introEn: "Vietnamese black/white/red pepper, cinnamon, star anise, ginger and turmeric, steam-sterilised.", seoEn: "Vietnamese pepper & spice suppliers with food-safety certs.", order: 30 },
    { slug: "pepper", nameEn: "Pepper", introEn: "Vietnamese black pepper (FAQ/cleaned/ASTA), white pepper and red pepper.", seoEn: "Vietnamese black/white/red pepper exporters.", order: 31, parent: "pepper-spices", content: "pepper" },
    { slug: "cinnamon", nameEn: "Cassia cinnamon", introEn: "Vietnamese cassia cinnamon (Yên Bái) in sticks, split, broken and powder.", seoEn: "Vietnamese cassia cinnamon suppliers.", order: 32, parent: "pepper-spices", content: "cinnamon" },
    { slug: "star-anise", nameEn: "Star anise", introEn: "Vietnamese autumn and spring star anise from Lạng Sơn.", seoEn: "Vietnamese star anise exporters.", order: 33, parent: "pepper-spices" },
    { slug: "coconut", nameEn: "Coconut products", introEn: "Desiccated coconut, coconut milk/cream powder, VCO and coconut water from Bến Tre.", seoEn: "Vietnamese coconut product exporters.", order: 40, content: "coconut" },
    { slug: "rice", nameEn: "Rice", introEn: "Vietnamese Jasmine, ST25, Japonica and glutinous rice from Đồng bằng Sông Cửu Long.", seoEn: "Vietnamese rice exporters – Jasmine, ST25, Japonica.", order: 50, content: "rice" },
    { slug: "noodles", nameEn: "Noodles & vermicelli", introEn: "Rice noodles, instant noodles, rice paper and rice vermicelli.", seoEn: "Vietnamese noodle and rice-paper suppliers.", order: 60 },
    { slug: "fruit-veg", nameEn: "Fruit & vegetables", introEn: "Fresh/frozen tropical fruit and frozen vegetables.", seoEn: "Vietnamese tropical fruit & vegetable exporters.", order: 70 },
    { slug: "dragon-fruit", nameEn: "Dragon fruit", introEn: "Vietnamese white- and red-flesh dragon fruit from Bình Thuận.", seoEn: "Vietnamese dragon fruit exporters.", order: 71, parent: "fruit-veg" },
    { slug: "dried-fruit", nameEn: "Dried fruit", introEn: "Dried mango, jackfruit, banana, coconut chips and tropical fruit snacks.", seoEn: "Vietnamese dried fruit suppliers.", order: 72, parent: "fruit-veg" },
    { slug: "seafood", nameEn: "Seafood", introEn: "Pangasius, black tiger shrimp, Vannamei shrimp and squid from ASC/MSC/BAP-certified processors.", seoEn: "Vietnamese seafood exporters with ASC/BAP/BRC certs.", order: 80 },
    { slug: "pangasius", nameEn: "Pangasius", introEn: "Frozen pangasius fillets and value-added items.", seoEn: "Vietnamese pangasius exporters.", order: 81, parent: "seafood" },
    { slug: "shrimp", nameEn: "Shrimp", introEn: "Black tiger and Vannamei shrimp from certified Mekong processors.", seoEn: "Vietnamese shrimp exporters.", order: 82, parent: "seafood" },
    { slug: "honey", nameEn: "Honey", introEn: "Vietnamese multi-flower, coffee and lychee honey, export-ready.", seoEn: "Vietnamese honey exporters.", order: 90 },
    { slug: "tea", nameEn: "Tea", introEn: "Vietnamese black, green, oolong and lotus teas.", seoEn: "Vietnamese tea exporters.", order: 95 },
    { slug: "processed-foods", nameEn: "Processed & convenience foods", introEn: "Spring rolls, sauces, canned fruit and Asian ready meals.", seoEn: "Vietnamese processed food suppliers for private label.", order: 100 },
  ];
  const catId = (slug: string) => `cat-seed-${slug}`;
  const now = nowISO(100);
  const categories: Category[] = catSeeds.map((c) => {
    const content = c.content ? seedContentMap[c.content] : DEFAULT_CATEGORY_CONFIG;
    return {
      id: catId(c.slug),
      slug: c.slug,
      parent_id: c.parent ? catId(c.parent) : null,
      name_i18n: { en: c.nameEn },
      intro_i18n: { en: c.introEn },
      h1_i18n: content.h1 ? { en: content.h1 } : null,
      body_i18n: content.body ? { en: content.body } : null,
      faq_i18n: content.faqs ?? [],
      seo_title_i18n: { en: content.seo_title ?? `${c.nameEn} Suppliers in Vietnam – Verified | Vexim Trade` },
      seo_desc_i18n: { en: content.seo_desc ?? c.seoEn },
      hero_image: content.hero_image ?? null,
      hero_alt_i18n: content.hero_alt ? { en: content.hero_alt } : null,
      homepage_kicker_i18n: content.kicker ? { en: content.kicker } : null,
      spec_columns: content.spec_columns ?? [],
      spec_rows: content.spec_rows ?? [],
      buying_facts: content.buying_facts ?? [],
      filters: content.filters ?? [],
      product_fields: content.product_fields ?? [],
      harvest: content.harvest ?? null,
      price_unit: content.price_unit ?? null,
      active_on_homepage: content.active_on_homepage ?? false,
      public_page_ready: content.public_page_ready ?? false,
      seo_indexable: content.seo_indexable ?? false,
      status: "published",
      previous_slugs: [],
      created_by: null,
      updated_by: null,
      is_published: true,
      sort_order: c.order,
      created_at: now,
      updated_at: now,
    } as Category;
  });

  // Dữ liệu xem thử cho trang công khai: ba danh mục ra mắt có sản phẩm thật để nhìn
  // được lưới, khối giá và biểu đồ mùa vụ. Chỉ tồn tại trong kho local.
  const preview = previewSeedRows(nowISO);
  suppliers.push(...preview.suppliers);
  products.push(...preview.products);
  for (const c of previewCategories(nowISO(0))) {
    if (!categories.some((existing) => existing.slug === c.slug)) categories.push(c);
  }
  // Hồ tiêu đã có sẵn trong seed cũ nhưng thiếu mùa vụ và đơn vị giá, nên trang sẽ
  // không có biểu đồ. Bổ sung để bản xem thử khớp với production.
  const pepperCategory = categories.find((c) => c.slug === "pepper");
  if (pepperCategory) {
    pepperCategory.harvest = pepperCategory.harvest ?? PREVIEW_PEPPER_HARVEST;
    pepperCategory.price_unit = pepperCategory.price_unit ?? "mt";
    pepperCategory.public_page_ready = true;
  }

  return {
    users: [],
    buyers,
    prospects: [],
    prospect_activities: [],
    suppliers,
    supplier_category_requests: [],
    products,
    media: preview.media,
    sponsored_pushes: preview.sponsoredPushes,
    sponsored_push_daily: preview.sponsoredPushDaily,
    activities,
    messages: [],
    attachments: [],
    template_overrides: [],
    prospect_outreach_template_overrides: [],
    posts: [],
    supplier_guides: [],
    categories,
    supplier_categories: [],
    supplier_verification_requests: [],
    supplier_submissions: [],
    supplier_submission_items: [],
    supplier_submission_links: [],
    certificates: [],
    verifications: preview.verifications,
    rfqs: [],
    rfq_attachments: [],
    rfq_matches: [],
    introductions: [],
    audit_log: [],
  };
}

function inferTargetProduct(sourceList: string | null | undefined): string | null {
  const value = (sourceList ?? "").toLocaleLowerCase("vi");
  return /m[iìỳ] ăn liền/.test(value) ? "Mì ăn liền" : null;
}

function normalizeProspects(prospects: Prospect[]) {
  for (const prospect of prospects) {
    if (!prospect.data_source) prospect.data_source = "Apollo";
    if (prospect.target_product === undefined) {
      prospect.target_product = inferTargetProduct(prospect.source_list);
    }
    if (prospect.ai_company_summary === undefined) prospect.ai_company_summary = null;
    if (!Array.isArray(prospect.ai_company_sources)) prospect.ai_company_sources = [];
    if (prospect.ai_company_analyzed_at === undefined) prospect.ai_company_analyzed_at = null;
    if (prospect.ai_products === undefined || (prospect.ai_products && !Array.isArray(prospect.ai_products.products))) {
      prospect.ai_products = null;
    }
  }
}

/**
 * Nếu categories hiện tại chỉ là bản seed cũ (chỉ có cashew), bổ sung đầy đủ
 * các danh mục đa ngành thực phẩm VN. Không ghi đè category do người dùng tự thêm.
 */
function ensureSeedCategories(db: LocalShape) {
  if (!Array.isArray(db.categories)) db.categories = [];

  // Master seed — THỂ HIỆN DANH MỤC GỐC. Thêm dòng ở đây để tạo category mới khi DB trống;
  // sau khi tạo rồi, admin quản lý trong /crm/categories.
  type CatSeed = {
    slug: string; nameEn: string; introEn: string; seoEn: string; order: number; parent?: string;
    content?: keyof typeof CONTENT_MAP;
  };
  const withDefaults = (overrides: Partial<typeof CASHEW_CATEGORY_CONFIG>): typeof CASHEW_CATEGORY_CONFIG => ({
    ...DEFAULT_CATEGORY_CONFIG,
    hero_image: null, kicker: null, active_on_homepage: false, public_page_ready: false, seo_indexable: false,
    spec_columns: [], spec_rows: [], buying_facts: [], faqs: [], filters: [],
    body: null, h1: null, seo_title: null, seo_desc: null, hero_alt: null,
    ...overrides,
  });
  const CONTENT_MAP: Record<string, typeof CASHEW_CATEGORY_CONFIG> = {
    cashew: CASHEW_CATEGORY_CONFIG,
    pepper: withDefaults({ hero_image: "/images/categories/pepper.jpg", kicker: "FAQ / cleaned / ASTA", active_on_homepage: true }),
    coffee: withDefaults({ hero_image: "/images/categories/coffee.jpg", kicker: "Robusta & Arabica", active_on_homepage: true }),
    cinnamon: withDefaults({ hero_image: "/images/categories/cinnamon.jpg", kicker: "Sticks, split, powder", active_on_homepage: true }),
    coconut: withDefaults({ hero_image: "/images/categories/coconut.jpg", kicker: "Desiccated, milk, oil", active_on_homepage: true }),
    rice: withDefaults({ hero_image: "/images/categories/rice.jpg", kicker: "Jasmine, ST25, Japonica", active_on_homepage: true }),
  };

  const seeds: CatSeed[] = [
    { slug: "nuts-kernels", nameEn: "Nuts & kernels", introEn: "Vietnamese cashew kernels, macadamia and processed nuts from audited factories.", seoEn: "Verified Vietnamese nut & kernel suppliers by grade, MOQ and certification.", order: 10, content: "nuts-kernels" },
    { slug: "cashew", nameEn: "Cashew kernels", introEn: CASHEW_CATEGORY_CONFIG.intro!, seoEn: CASHEW_CATEGORY_CONFIG.seo_desc!, order: 11, parent: "nuts-kernels", content: "cashew" },
    { slug: "macadamia", nameEn: "Macadamia", introEn: "Vietnamese macadamia kernels and in-shell from Tây Nguyên plantations.", seoEn: "Vietnamese macadamia suppliers – graded kernels & in-shell.", order: 12, parent: "nuts-kernels" },
    { slug: "coffee", nameEn: "Coffee", introEn: "Robusta and Arabica green coffee from Central Highlands; washed, natural and honey-processed lots.", seoEn: "Vietnamese Robusta/Arabica green coffee exporters.", order: 20, content: "coffee" },
    { slug: "pepper-spices", nameEn: "Pepper & spices", introEn: "Vietnamese black/white/red pepper, cinnamon, star anise, ginger and turmeric, steam-sterilised.", seoEn: "Vietnamese pepper & spice suppliers with food-safety certs.", order: 30 },
    { slug: "pepper", nameEn: "Pepper", introEn: "Vietnamese black pepper (FAQ/cleaned/ASTA), white pepper and red pepper.", seoEn: "Vietnamese black/white/red pepper exporters.", order: 31, parent: "pepper-spices", content: "pepper" },
    { slug: "cinnamon", nameEn: "Cassia cinnamon", introEn: "Vietnamese cassia cinnamon (Yên Bái) in sticks, split, broken and powder.", seoEn: "Vietnamese cassia cinnamon suppliers.", order: 32, parent: "pepper-spices", content: "cinnamon" },
    { slug: "star-anise", nameEn: "Star anise", introEn: "Vietnamese autumn and spring star anise from Lạng Sơn.", seoEn: "Vietnamese star anise exporters.", order: 33, parent: "pepper-spices" },
    { slug: "coconut", nameEn: "Coconut products", introEn: "Desiccated coconut, coconut milk/cream powder, VCO and coconut water from Bến Tre.", seoEn: "Vietnamese coconut product exporters.", order: 40, content: "coconut" },
    { slug: "rice", nameEn: "Rice", introEn: "Vietnamese Jasmine, ST25, Japonica and glutinous rice from Đồng bằng Sông Cửu Long.", seoEn: "Vietnamese rice exporters – Jasmine, ST25, Japonica.", order: 50, content: "rice" },
    { slug: "noodles", nameEn: "Noodles & vermicelli", introEn: "Rice noodles, instant noodles, rice paper and rice vermicelli.", seoEn: "Vietnamese noodle and rice-paper suppliers.", order: 60 },
    { slug: "fruit-veg", nameEn: "Fruit & vegetables", introEn: "Fresh/frozen tropical fruit and frozen vegetables.", seoEn: "Vietnamese tropical fruit & vegetable exporters.", order: 70 },
    { slug: "dragon-fruit", nameEn: "Dragon fruit", introEn: "Vietnamese white- and red-flesh dragon fruit from Bình Thuận.", seoEn: "Vietnamese dragon fruit exporters.", order: 71, parent: "fruit-veg" },
    { slug: "dried-fruit", nameEn: "Dried fruit", introEn: "Dried mango, jackfruit, banana, coconut chips and tropical fruit snacks.", seoEn: "Vietnamese dried fruit suppliers.", order: 72, parent: "fruit-veg" },
    { slug: "seafood", nameEn: "Seafood", introEn: "Pangasius, black tiger shrimp, Vannamei shrimp and squid from ASC/MSC/BAP-certified processors.", seoEn: "Vietnamese seafood exporters with ASC/BAP/BRC certs.", order: 80 },
    { slug: "pangasius", nameEn: "Pangasius", introEn: "Frozen pangasius fillets and value-added items.", seoEn: "Vietnamese pangasius exporters.", order: 81, parent: "seafood" },
    { slug: "shrimp", nameEn: "Shrimp", introEn: "Black tiger and Vannamei shrimp from certified Mekong processors.", seoEn: "Vietnamese shrimp exporters.", order: 82, parent: "seafood" },
    { slug: "honey", nameEn: "Honey", introEn: "Vietnamese multi-flower, coffee and lychee honey, export-ready.", seoEn: "Vietnamese honey exporters.", order: 90 },
    { slug: "tea", nameEn: "Tea", introEn: "Vietnamese black, green, oolong and lotus teas.", seoEn: "Vietnamese tea exporters.", order: 95 },
    { slug: "processed-foods", nameEn: "Processed & convenience foods", introEn: "Spring rolls, sauces, canned fruit and Asian ready meals.", seoEn: "Vietnamese processed food suppliers for private label.", order: 100 },
  ];
  const now = new Date().toISOString();
  const have = new Set(db.categories.map((c) => c.slug));
  for (const c of seeds) {
    if (have.has(c.slug)) continue;
    const content = c.content ? CONTENT_MAP[c.content] : DEFAULT_CATEGORY_CONFIG;
    db.categories.push({
      id: `cat-seed-${c.slug}`,
      slug: c.slug,
      parent_id: c.parent ? `cat-seed-${c.parent}` : null,
      name_i18n: { en: c.nameEn },
      intro_i18n: { en: c.introEn },
      h1_i18n: content.h1 ? { en: content.h1 } : null,
      body_i18n: content.body ? { en: content.body } : null,
      faq_i18n: content.faqs ?? [],
      seo_title_i18n: { en: content.seo_title ?? `${c.nameEn} Suppliers in Vietnam – Verified | Vexim Trade` },
      seo_desc_i18n: { en: content.seo_desc ?? c.seoEn },
      hero_image: content.hero_image ?? null,
      hero_alt_i18n: content.hero_alt ? { en: content.hero_alt } : null,
      homepage_kicker_i18n: content.kicker ? { en: content.kicker } : null,
      spec_columns: content.spec_columns ?? [],
      spec_rows: content.spec_rows ?? [],
      buying_facts: content.buying_facts ?? [],
      filters: content.filters ?? [],
      product_fields: content.product_fields ?? [],
      harvest: content.harvest ?? null,
      price_unit: content.price_unit ?? null,
      active_on_homepage: content.active_on_homepage ?? false,
      public_page_ready: content.public_page_ready ?? false,
      seo_indexable: content.seo_indexable ?? false,
      status: "published",
      previous_slugs: [],
      created_by: null,
      updated_by: null,
      is_published: true,
      sort_order: c.order,
      created_at: now,
      updated_at: now,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
  }
}

/**
 * Điền giá trị mặc định cho các field mới (hero_image, filters, buying_facts, …)
 * cho category đã tồn tại sẵn trong DB người dùng — chỉ điền khi field đang
 * null/undefined, KHÔNG ghi đè cấu hình thủ công.
 */
function migrateCategoryDefaults(db: LocalShape) {
  if (!Array.isArray(db.categories)) return;
  const defaults: Record<string, Partial<import("@/lib/types").Category>> = {
    cashew: {
      h1_i18n: { en: CASHEW_CATEGORY_CONFIG.h1! },
      body_i18n: { en: CASHEW_CATEGORY_CONFIG.body! },
      hero_image: CASHEW_CATEGORY_CONFIG.hero_image!,
      hero_alt_i18n: { en: CASHEW_CATEGORY_CONFIG.hero_alt! },
      homepage_kicker_i18n: { en: CASHEW_CATEGORY_CONFIG.kicker! },
      spec_columns: CASHEW_CATEGORY_CONFIG.spec_columns,
      spec_rows: CASHEW_CATEGORY_CONFIG.spec_rows,
      buying_facts: CASHEW_CATEGORY_CONFIG.buying_facts,
      faq_i18n: CASHEW_CATEGORY_CONFIG.faqs,
      filters: CASHEW_CATEGORY_CONFIG.filters,
      product_fields: CASHEW_CATEGORY_CONFIG.product_fields,
      active_on_homepage: true,
      public_page_ready: true,
      seo_indexable: false,
      status: "published",
    },
    "nuts-kernels": {
      homepage_kicker_i18n: { en: "Cashew, macadamia & processed nuts" },
      active_on_homepage: true,
      status: "published",
    },
    pepper:   { hero_image: "/images/categories/pepper.jpg",   homepage_kicker_i18n: { en: "FAQ / cleaned / ASTA" },          active_on_homepage: true },
    coffee:   { hero_image: "/images/categories/coffee.jpg",   homepage_kicker_i18n: { en: "Robusta & Arabica" },              active_on_homepage: true },
    cinnamon: { hero_image: "/images/categories/cinnamon.jpg", homepage_kicker_i18n: { en: "Sticks, split, powder" },          active_on_homepage: true },
    coconut:  { hero_image: "/images/categories/coconut.jpg",  homepage_kicker_i18n: { en: "Desiccated, milk, oil" },          active_on_homepage: true },
    rice:     { hero_image: "/images/categories/rice.jpg",     homepage_kicker_i18n: { en: "Jasmine, ST25, Japonica" },        active_on_homepage: true },
  };
  for (const c of db.categories) {
    // Map is_published -> status cho DB cũ
    if (!c.status) c.status = c.is_published ? "published" : "draft";
    if (c.faq_i18n === undefined || c.faq_i18n === null) c.faq_i18n = [];
    if (!Array.isArray(c.previous_slugs)) c.previous_slugs = [];
    if (c.active_on_homepage === undefined) c.active_on_homepage = false;
    if (c.public_page_ready === undefined) c.public_page_ready = false;
    if (c.seo_indexable === undefined) c.seo_indexable = false;
    if (!c.spec_columns) c.spec_columns = [];
    if (!c.spec_rows) c.spec_rows = [];
    if (!c.buying_facts) c.buying_facts = [];
    if (!c.filters) c.filters = [];
    if (c.harvest === undefined) c.harvest = null;
    if (c.price_unit === undefined) c.price_unit = null;
    if (c.moq_units === undefined) c.moq_units = null;
    if (c.created_by === undefined) c.created_by = null;
    if (c.updated_by === undefined) c.updated_by = null;
    if (c.h1_i18n === undefined) c.h1_i18n = null;
    if (c.body_i18n === undefined) c.body_i18n = null;
    if (c.hero_alt_i18n === undefined) c.hero_alt_i18n = null;
    const d = defaults[c.slug];
    if (d) {
      for (const [k, v] of Object.entries(d)) {
        const key = k as string;
        const cur = (c as unknown as Record<string, unknown>)[key];
        if (cur === undefined || cur === null || (Array.isArray(cur) && cur.length === 0)) {
          (c as unknown as Record<string, unknown>)[key] = v as unknown;
        }
      }
    }
    // Đồng bộ hoá: is_published = (status === "published")
    c.is_published = c.status === "published";
  }
  // public_page_ready LÀ TRƯỜNG COMPUTED, được tính trong listCategories/getCategory/getCategoryBySlug
  // (không ghi vào cache/disk, tránh làm bẩn dữ liệu đã persist).
  // Đặt mặc định false cho record mới tạo; getter sẽ decorate lại khi trả cho caller.
  const allProducts = db.products ?? [];
  const allSuppliers = db.suppliers ?? [];
  const publicSupplierIds = new Set(
    allSuppliers.filter((s) => s.status === "published" && (!s.is_demo || process.env.VEXIM_SHOW_DEMO === "true")).map((s) => s.id),
  );
  const demoIds = new Set(allSuppliers.filter((s) => s.is_demo && process.env.VEXIM_SHOW_DEMO === "true").map((s) => s.id));
  const eligible = allProducts.filter((p) => publicSupplierIds.has(p.supplier_id) && productReviewApproved(p) && !isTestOnlyProduct(p.name) &&
    (p.ready_for_buyer || demoIds.has(p.supplier_id)));
  const ready = new Set((db.categories ?? []).filter((c) => eligible.some((p) =>
    productBelongsToCategory(p, c, db.categories ?? []))).map((c) => c.slug.toLowerCase()));
  (db as unknown as { __catReady?: Set<string> }).__catReady = ready;
}

/** Di chuyển trạng thái cũ → mới; backfill lost_reason; ép buộc lost có lý do chỉ ở tầng server action. */
function migrateRfqDefaults(db: LocalShape) {
  if (!Array.isArray(db.rfqs)) return;
  for (const r of db.rfqs) {
    if (r.lost_reason === undefined) r.lost_reason = null;
    // Map status cũ → mới.
    const s = r.status as string | undefined;
    if (s === "qualified") r.status = "in_progress";
    else if (s === "quoting") r.status = "quoted";
    else if (s === "closed") r.status = "lost";
  }
  db.rfq_quote_versions ??= [];
  db.rfq_thread_messages ??= [];
  db.rfq_portal_alerts ??= [];
  db.rfq_lead_ratings ??= [];
  // Same as the SQL migration: only an already-presented quote becomes a public
  // historical version. Never treat a private staff note as a buyer-facing message.
  const known = new Set(db.rfq_quote_versions.map((v) => v.match_id));
  for (const m of db.rfq_matches ?? []) {
    if (m.status === "quoted" && m.sent_to_buyer_at && !known.has(m.id)) {
      // No snapshot can reconstruct the former price after a legacy email delivery.
      // Do not mistake an unpublished revision for permission to view/chat.
      m.legacy_sent_to_buyer_at ??= m.sent_to_buyer_at;
      m.sent_to_buyer_at = null;
    }
    if (!m.sent_to_buyer_at || m.status === "quoted" || !(m.quote_price! > 0) || known.has(m.id)) continue;
    db.rfq_quote_versions.push({ id: randomUUID(), match_id: m.id, version: 1,
      quote_price: m.quote_price!, quote_currency: m.quote_currency ?? "USD", quote_unit: m.quote_unit ?? "unit",
      quote_incoterm: m.quote_incoterm ?? null, quote_lead_time_days: m.quote_lead_time_days ?? null,
      quote_valid_until: m.quote_valid_until ?? null, buyer_note: null, published_at: m.sent_to_buyer_at });
    known.add(m.id);
  }
}

function migrateMediaDefaults(db: LocalShape) {
  if (!Array.isArray(db.media)) return;
  for (const m of db.media) {
    if ((m as unknown as { verification_id?: string | null }).verification_id === undefined) {
      (m as unknown as { verification_id: string | null }).verification_id = null;
    }
    // Bằng chứng của hồ sơ tự gửi dùng submission_id, KHÔNG dùng verification_id.
    if ((m as unknown as { submission_id?: string | null }).submission_id === undefined) {
      (m as unknown as { submission_id: string | null }).submission_id = null;
    }
    if (m.checklist_key === undefined) m.checklist_key = null;
  }
}

function migrateSupplierDefaults(db: LocalShape) {
  if (!Array.isArray(db.suppliers)) return;
  for (const s of db.suppliers) {
    if (s.profile_image === undefined) s.profile_image = null;
    if (s.cover_image === undefined) s.cover_image = null;
    if (s.verification_level === undefined) s.verification_level = 0;
  }
}

function migrateProductStructuredUnits(db: LocalShape) {
  if (!Array.isArray(db.products)) return;
  for (const p of db.products) {
    if (typeof p.moq_qty === "number" && p.moq_qty > 0 && typeof p.moq_unit === "string" && p.moq_unit) continue;
    const raw = typeof p.moq === "string" ? p.moq.trim() : "";
    if (!raw) continue;
    const cont = raw.match(/^(\d+)\s*(?:×|x|\*)?\s*(?:cont(?:ainer)?s?\s*)?(20|40)\s*(?:ft|'|hc|hq|rf)?(?:\s*(?:fcl|containers?|cont))?(?:\s*\([^)]*\))?$/i);
    if (cont) {
      const qty = Number(cont[1]);
      if (Number.isInteger(qty) && qty > 0 && qty <= 500) {
        p.moq_qty = qty;
        p.moq_unit = cont[2] === "40" ? "cont_40ft" : "cont_20ft";
        p.moq = `${qty} × ${cont[2]}ft ${qty === 1 ? "container" : "containers"}`;
      }
      continue;
    }
    const mt = raw.match(/^(\d+(?:[.,]\d{1,3})?)\s*(mt|tấn|tan|metric\s+tons?|tonnes?|tons?)$/i);
    if (mt) {
      const qty = Number(mt[1].replace(",", "."));
      if (Number.isFinite(qty) && qty > 0) {
        p.moq_qty = qty;
        p.moq_unit = "mt";
        p.moq = `${qty} MT`;
      }
      continue;
    }
    const kg = raw.match(/^(\d+(?:[.,]\d{1,3})?)\s*(kgs?|kilograms?)$/i);
    if (kg) {
      const qty = Number(kg[1].replace(",", "."));
      if (Number.isFinite(qty) && qty > 0) {
        p.moq_qty = qty;
        p.moq_unit = "kg";
        p.moq = `${qty} kg`;
      }
    }
  }
}

function migrateMessageDefaults(db: LocalShape) {
  if (!Array.isArray(db.messages)) return;
  for (const m of db.messages) {
    if ((m as unknown as { rfq_id?: string | null }).rfq_id === undefined) {
      (m as unknown as { rfq_id: string | null }).rfq_id = null;
    }
    if ((m as unknown as { rfq_match_id?: string | null }).rfq_match_id === undefined) {
      (m as unknown as { rfq_match_id: string | null }).rfq_match_id = null;
    }
  }
}


/**
 * Backfill các field mới cho Verification (L1/L2 checklist, GPS, visit_address,
 * checklist_notes, return_reason) cho dữ liệu cũ, đồng thời tính lại
 * verification_level cho từng Supplier dựa trên Verification đã approved.
 */
function migrateVerifications(db: LocalShape) {
  if (!Array.isArray(db.verifications)) db.verifications = [];
  for (const v of db.verifications) {
    if (v.visit_lat === undefined) v.visit_lat = null;
    if (v.visit_lng === undefined) v.visit_lng = null;
    if (v.visit_address === undefined) v.visit_address = null;
    if (v.shipment_ref === undefined) v.shipment_ref = null;
    if (v.shipped_on === undefined) v.shipped_on = null;
    if (v.shipment_destination === undefined) v.shipment_destination = null;
    // checklist cũ là mảng -> chuyển sang object rỗng
    if (Array.isArray(v.checklist)) v.checklist = {};
    if (typeof v.checklist !== "object" || v.checklist === null) v.checklist = {};
    if (typeof v.checklist_notes !== "object" || v.checklist_notes === null) v.checklist_notes = {};
    if (v.tax_number === undefined) v.tax_number = null;
    if (v.bank_account_number === undefined) v.bank_account_number = null;
    if (v.return_reason === undefined) v.return_reason = null;
    if (!v.public_summary_i18n || typeof v.public_summary_i18n !== "object") v.public_summary_i18n = {};
    if (v.public_summary_published_at === undefined) v.public_summary_published_at = null;
    if (v.public_summary_published_by === undefined) v.public_summary_published_by = null;
  }

  // Tính verification_level cho NCC từ danh sách verification đã approved (chỉ áp dụng
  // cho NCC có hồ sơ verification trong bảng — không reset các level hard-coded từ seed demo
  // hay cấu hình thủ công).
  const hasVerification = new Set((db.verifications ?? []).map((v) => v.supplier_id));
  const levelBySupplier = new Map<string, number>();
  for (const v of db.verifications) {
    if (v.status !== "approved") continue;
    const cur = levelBySupplier.get(v.supplier_id) ?? 0;
    if ((v.target_level as number) > cur) levelBySupplier.set(v.supplier_id, v.target_level as number);
  }
  if (Array.isArray(db.suppliers)) {
    for (const s of db.suppliers) {
      if (!hasVerification.has(s.id)) {
        if (s.verification_level === undefined) s.verification_level = 0;
        continue;
      }
      const lvl = levelBySupplier.get(s.id) ?? 0;
      s.verification_level = lvl;
      if (lvl > 0 && !s.verified_at) s.verified_at = new Date().toISOString();
    }
  }
}

/** Hồ sơ NCC tự gửi L2/L3: đảm bảo shape cũ/thiếu cột vẫn đọc được. */
function migrateSubmissions(db: LocalShape) {
  if (!Array.isArray(db.supplier_submissions)) db.supplier_submissions = [];
  if (!Array.isArray(db.supplier_submission_items)) db.supplier_submission_items = [];
  if (!Array.isArray(db.supplier_submission_links)) db.supplier_submission_links = [];
  for (const s of db.supplier_submissions) {
    if (!Array.isArray(s.flags)) s.flags = [];
    if (s.ai_review === undefined) s.ai_review = null;
    if (s.verification_id === undefined) s.verification_id = null;
    if (s.device_lat === undefined) s.device_lat = null;
    if (s.device_lng === undefined) s.device_lng = null;
    if (s.device_accuracy_m === undefined) s.device_accuracy_m = null;
    if (s.device_captured_at === undefined) s.device_captured_at = null;
    if (s.review_note === undefined) s.review_note = null;
    if (s.shipment_ref === undefined) s.shipment_ref = null;
    if (s.shipped_on === undefined) s.shipped_on = null;
    if (s.shipment_destination === undefined) s.shipment_destination = null;
    if (s.supplier_note === undefined) s.supplier_note = null;
  }
  for (const i of db.supplier_submission_items) {
    if (!Array.isArray(i.flags)) i.flags = [];
    if (i.has_exif === undefined) i.has_exif = false;
    if (i.ai_verdict === undefined) i.ai_verdict = null;
  }
}

function removeProspectsWithoutEmail(db: LocalShape) {
  const removedIds = new Set(db.prospects.filter((prospect) => !prospect.email?.trim()).map((prospect) => prospect.id));
  if (!removedIds.size) return;
  db.prospects = db.prospects.filter((prospect) => !removedIds.has(prospect.id));
  db.prospect_activities = db.prospect_activities.filter((activity) => !removedIds.has(activity.prospect_id));
  db.messages = db.messages.map((message) =>
    message.prospect_id && removedIds.has(message.prospect_id)
      ? { ...message, prospect_id: null }
      : message,
  );
}

/**
 * Upsert demo suppliers (is_demo=true) vào local DB khi VEXIM_SHOW_DEMO=true.
 * Tạo id dạng sup-demo-01…, sản phẩm dạng prod-demo-xx. Không đụng tới dữ liệu thật.
 */
function ensureDemoSuppliers(db: LocalShape) {
  if (process.env.VEXIM_SHOW_DEMO !== "true") {
    // Xoá các demo cũ còn sót nếu env bị tắt, để không bao giờ lọt ra public.
    const demoIds = new Set(db.suppliers.filter((s) => s.is_demo).map((s) => s.id));
    if (!demoIds.size) return;
    db.suppliers = db.suppliers.filter((s) => !s.is_demo);
    db.products = db.products.filter((p) => !demoIds.has(p.supplier_id));
    return;
  }
  if (!Array.isArray(db.products)) db.products = [];

  const haveBySlug = new Map(
    db.suppliers.filter((s) => s.is_demo).map((s) => [s.slug, s] as const),
  );
  const now = new Date().toISOString();
  let prodCounter = db.products.length + 1;

  function normalizeDemoSupplier(raw: (typeof DEMO_SUPPLIERS)[number]["supplier"], idx: number): Supplier {
    const slugBase = (raw.trade_name || raw.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || `demo-supplier-${idx + 1}`;
    const slug = `${slugBase}-demo-${idx + 1}`;
    const supplier_type =
      raw.role === "manufacturer"
        ? "manufacturer"
        : raw.role === "trader" || raw.role === "agent" || raw.role === "exporter"
          ? "trading"
          : null;
    return {
      ...raw,
      id: `sup-demo-${idx + 1}`,
      slug,
      display_name: raw.trade_name || raw.name,
      supplier_type,
      summary_i18n: raw.summary_i18n ?? { en: raw.products ?? "" },
      created_at: now,
      updated_at: now,
    } as Supplier;
  }

  function normalizeDemoProduct(raw: DemoProductSeedLike, supId: string, idx: number) {
    const name = raw.name ?? `Product ${idx + 1}`;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || `product-${idx + 1}`;
    return {
      id: `prod-demo-${prodCounter++}`,
      supplier_id: supId,
      name,
      slug,
      name_i18n: { en: name },
      category: raw.category ?? null,
      description: null,
      spec: null,
      specs: {},
      unit: null,
      moq: raw.moq ?? null,
      moq_qty: null,
      moq_unit: null,
      monthly_capacity: null,
      lead_time_days: raw.lead_time_days ?? null,
      packaging: null,
      oem: false,
      certifications: raw.certifications ?? null,
      export_port: "Cat Lai (HCMC)",
      ref_price: raw.ref_price ?? null,
      ref_price_max: null,
      currency: raw.currency ?? null,
      price_valid_until: null,
      incoterm: null,
      incoterm_place: null,
      payment_terms: null,
      samples: true,
      ready_for_buyer: false,
      images: [],
      is_published: true,
      created_at: now,
      updated_at: now,
    };
  }

  type DemoProductSeedLike = {
    name: string;
    category: string;
    moq?: string | null;
    certifications?: string | null;
    ref_price?: number | null;
    currency?: string | null;
    lead_time_days?: number | null;
  };

  DEMO_SUPPLIERS.forEach((demo, idx) => {
    const normalized = normalizeDemoSupplier(demo.supplier, idx);
    const existing = haveBySlug.get(normalized.slug);
    if (existing) {
      // Giữ id cũ, cập nhật fields.
      Object.assign(existing, normalized, { id: existing.id });
    } else {
      db.suppliers.push(normalized);
    }
    const supId = existing?.id ?? normalized.id;
    // Xoá các sản phẩm demo cũ của supplier này rồi thêm lại (đơn giản hoá).
    db.products = db.products.filter((p) => !(p.supplier_id === supId && p.id.startsWith("prod-demo-")));
    demo.products.forEach((p, pi) => {
      db.products.push(normalizeDemoProduct(p, supId, pi));
    });
  });
}

/** Bộ lọc phạm vi cho các phép đếm huy hiệu: null/undefined = tất cả nhà cung cấp. */
function scopeTest(supplierIds: readonly string[] | null | undefined): (id: string | null | undefined) => boolean {
  if (!supplierIds) return () => true;
  const allowed = new Set(supplierIds);
  return (id) => !!id && allowed.has(id);
}

function load(): LocalShape {
  // Hiệu năng: khi đã nạp vào RAM trong tiến trình này (g.__veximLocal tồn tại), dữ liệu
  // CHẮC CHẮN đã qua đúng một lượt chuẩn hoá/di trú bên dưới rồi — các hàm migrate*()/
  // ensure*() chỉ cần chạy một lần khi vừa đọc file hoặc vừa seed, không phải mỗi lần
  // load() được gọi. Trước đây toàn bộ danh sách kiểm tra + 12 hàm migrate chạy lại trên
  // MỌI lệnh gọi store (listCategories, listSuppliers, listProducts...) — tức hàng chục lần
  // mỗi lượt render một trang — dù dữ liệu không đổi gì giữa các lần gọi đó. Đây là chi phí
  // CPU áp dụng riêng cho kho cục bộ dùng trong sandbox/dev (lib/db/local.ts, bật khi
  // E2B_SANDBOX=true hoặc "npm run dev"); Supabase thật ở production không đi qua đường này.
  if (g.__veximLocal && g.__veximLocalMigrated) return g.__veximLocal;
  if (g.__veximLocal) {
    const c = g.__veximLocal;
    if (!Array.isArray(c.messages)) c.messages = [];
    if (!Array.isArray(c.supplier_category_requests)) c.supplier_category_requests = [];
    if (!Array.isArray(c.prospects)) c.prospects = [];
    normalizeProspects(c.prospects);
    if (!Array.isArray(c.prospect_activities)) c.prospect_activities = [];
    if (!Array.isArray(c.prospect_outreach_template_overrides)) c.prospect_outreach_template_overrides = [];
    if (!Array.isArray(c.posts)) c.posts = [];
    if (!Array.isArray(c.activities)) c.activities = [];
    if (!Array.isArray(c.products)) c.products = [];
    if (!Array.isArray(c.media)) c.media = [];
    if (!Array.isArray(c.users)) c.users = [];
    c.users.forEach((u) => {
      if (u.signature_html === undefined) u.signature_html = null;
      if (u.phone === undefined) u.phone = null;
      if (u.sender_email === undefined) u.sender_email = null;
      if (u.supplier_id === undefined) u.supplier_id = null;
    });
    if (!Array.isArray(c.attachments)) c.attachments = [];
    // RFQ foundation – tương thích với file dữ liệu cũ
    if (!Array.isArray(c.sponsored_pushes)) c.sponsored_pushes = [];
    if (!Array.isArray(c.sponsored_push_daily)) c.sponsored_push_daily = [];
    if (!Array.isArray(c.categories)) c.categories = [];
    if (!Array.isArray(c.supplier_categories)) c.supplier_categories = [];
    if (!Array.isArray(c.supplier_verification_requests)) c.supplier_verification_requests = [];
    if (!Array.isArray(c.certificates)) c.certificates = [];
    if (!Array.isArray(c.verifications)) c.verifications = [];
    if (!Array.isArray(c.supplier_submissions)) c.supplier_submissions = [];
    if (!Array.isArray(c.supplier_submission_items)) c.supplier_submission_items = [];
    if (!Array.isArray(c.supplier_submission_links)) c.supplier_submission_links = [];
    if (!Array.isArray(c.rfqs)) c.rfqs = [];
    if (!Array.isArray(c.rfq_attachments)) c.rfq_attachments = [];
    if (!Array.isArray(c.rfq_matches)) c.rfq_matches = [];
    if (!Array.isArray(c.introductions)) c.introductions = [];
    if (!Array.isArray(c.audit_log)) c.audit_log = [];
    migrateBuyerAccountDefaults(c);
    ensureSeedCategories(c);
    migrateCategoryDefaults(c);
    migrateRfqDefaults(c);
    migrateMediaDefaults(c);
    migrateSupplierDefaults(c);
    migrateProductStructuredUnits(c);
    migrateMessageDefaults(c);
    ensureDemoSuppliers(c);
    migrateVerifications(c);
    migrateSubmissions(c);
    removeProspectsWithoutEmail(c);
    g.__veximLocalMigrated = true;
    return c;
  }
  try {
    if (fs.existsSync(FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FILE, "utf8")) as LocalShape;
      if (Array.isArray(parsed.buyers) && Array.isArray(parsed.suppliers)) {
        // tương thích ngược với file dữ liệu cũ
        if (!Array.isArray(parsed.messages)) {
          const legacy = parsed as unknown as { emails?: unknown[] };
          parsed.messages = Array.isArray(legacy.emails) ? [] : [];
          delete legacy.emails;
        }
        if (!Array.isArray(parsed.prospects)) parsed.prospects = [];
        normalizeProspects(parsed.prospects);
        if (!Array.isArray(parsed.prospect_activities)) parsed.prospect_activities = [];
        if (!Array.isArray(parsed.prospect_outreach_template_overrides)) parsed.prospect_outreach_template_overrides = [];
        if (!Array.isArray(parsed.posts)) parsed.posts = [];
        if (!Array.isArray(parsed.activities)) parsed.activities = [];
        if (!Array.isArray(parsed.products)) parsed.products = [];
        if (!Array.isArray(parsed.media)) parsed.media = [];
        if (!Array.isArray(parsed.users)) parsed.users = [];
        parsed.users.forEach((u) => { if (u.supplier_id === undefined) u.supplier_id = null; });
        if (!Array.isArray(parsed.attachments)) parsed.attachments = [];
        if (!Array.isArray(parsed.sponsored_pushes)) parsed.sponsored_pushes = [];
        if (!Array.isArray(parsed.sponsored_push_daily)) parsed.sponsored_push_daily = [];
        if (!Array.isArray(parsed.categories)) parsed.categories = [];
        if (!Array.isArray(parsed.supplier_categories)) parsed.supplier_categories = [];
        if (!Array.isArray(parsed.supplier_verification_requests)) parsed.supplier_verification_requests = [];
        if (!Array.isArray(parsed.certificates)) parsed.certificates = [];
        if (!Array.isArray(parsed.verifications)) parsed.verifications = [];
        if (!Array.isArray(parsed.supplier_submissions)) parsed.supplier_submissions = [];
        if (!Array.isArray(parsed.supplier_submission_items)) parsed.supplier_submission_items = [];
        if (!Array.isArray(parsed.supplier_submission_links)) parsed.supplier_submission_links = [];
        if (!Array.isArray(parsed.rfqs)) parsed.rfqs = [];
        if (!Array.isArray(parsed.rfq_attachments)) parsed.rfq_attachments = [];
        if (!Array.isArray(parsed.rfq_matches)) parsed.rfq_matches = [];
        if (!Array.isArray(parsed.introductions)) parsed.introductions = [];
        if (!Array.isArray(parsed.audit_log)) parsed.audit_log = [];
        migrateBuyerAccountDefaults(parsed);
        ensureSeedCategories(parsed);
        migrateCategoryDefaults(parsed);
        migrateRfqDefaults(parsed);
        migrateMediaDefaults(parsed);
        migrateSupplierDefaults(parsed);
        migrateProductStructuredUnits(parsed);
        migrateMessageDefaults(parsed);
        ensureDemoSuppliers(parsed);
        migrateVerifications(parsed);
        migrateSubmissions(parsed);
        removeProspectsWithoutEmail(parsed);
        g.__veximLocal = parsed;
        g.__veximLocalMigrated = true;
        return parsed;
      }
    }
  } catch {
    // file hỏng thì seed lại
  }
  const fresh = seed();
  migrateCategoryDefaults(fresh);
  migrateRfqDefaults(fresh);
  migrateMediaDefaults(fresh);
  migrateSupplierDefaults(fresh);
  migrateProductStructuredUnits(fresh);
  migrateMessageDefaults(fresh);
  ensureDemoSuppliers(fresh);
  migrateVerifications(fresh);
  migrateSubmissions(fresh);
  g.__veximLocal = fresh;
  g.__veximLocalMigrated = true;
  persist(fresh);
  return fresh;
}

function persist(db: LocalShape) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(db, null, 2), "utf8");
  } catch (err) {
    console.warn("[local-db] không ghi được file, dữ liệu chỉ tồn tại trong RAM:", err);
  }
}

/** Ẩn hash mật khẩu trước khi trả ra ngoài */
/** Bỏ các khoá undefined khỏi patch để không vô tình ghi đè mất dữ liệu cũ. */
/**
 * Danh sách đã lưu là dữ liệu hiển thị do trình duyệt gửi lên, nên phải làm sạch
 * trước khi ghi: chỉ giữ đúng hình dạng, cắt theo trần, bỏ mục trùng và mục rỗng.
 */
function normalizeBuyerSaved(raw: unknown): BuyerSavedList {
  const source = (raw ?? {}) as { products?: unknown; comparisons?: unknown };
  const products: BuyerSavedProduct[] = [];
  const seenProducts = new Set<string>();
  for (const item of Array.isArray(source.products) ? source.products : []) {
    const row = item as Partial<BuyerSavedProduct> | null;
    const id = typeof row?.id === "string" ? row.id.trim() : "";
    if (!id || seenProducts.has(id) || products.length >= MAX_BUYER_SAVED_PRODUCTS) continue;
    seenProducts.add(id);
    products.push({
      id,
      name: typeof row?.name === "string" ? row.name.slice(0, 300) : "",
      href: typeof row?.href === "string" ? row.href.slice(0, 500) : "",
      imagePath: typeof row?.imagePath === "string" ? row.imagePath.slice(0, 500) : null,
      categorySlug: typeof row?.categorySlug === "string" ? row.categorySlug.slice(0, 120) : "",
      ...(typeof row?.supplierName === "string" ? { supplierName: row.supplierName.slice(0, 200) } : {}),
    });
  }
  const comparisons: BuyerSavedComparison[] = [];
  const seenComparisons = new Set<string>();
  for (const item of Array.isArray(source.comparisons) ? source.comparisons : []) {
    const row = item as Partial<BuyerSavedComparison> | null;
    const ids = (Array.isArray(row?.productIds) ? row.productIds : [])
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 120)
      .slice(0, 10);
    if (ids.length < 2) continue;
    const signature = [...ids].sort().join(",");
    if (seenComparisons.has(signature) || comparisons.length >= MAX_BUYER_SAVED_COMPARISONS) continue;
    seenComparisons.add(signature);
    comparisons.push({
      id: typeof row?.id === "string" && row.id ? row.id.slice(0, 120) : signature,
      productIds: ids,
      label: typeof row?.label === "string" ? row.label.slice(0, 200) : "",
      created_at: typeof row?.created_at === "string" ? row.created_at : new Date().toISOString(),
    });
  }
  return { products, comparisons };
}

/** File dữ liệu cũ chưa có hai mảng này; thêm rỗng để không phải khởi tạo lại. */
function migrateBuyerAccountDefaults(db: LocalShape) {
  if (!Array.isArray(db.buyer_users)) db.buyer_users = [];
  if (!Array.isArray(db.buyer_sign_in_tokens)) db.buyer_sign_in_tokens = [];
}

function cleanPatch<T extends Record<string, unknown>>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function toPublicUser(row: AppUserRecord): AppUser {
  const has_local_password = Boolean(row.password_hash);
  const { password_hash: _omit, ...rest } = row;
  void _omit;
  return {
    ...rest,
    signature_html: row.signature_html ?? null,
    phone: row.phone ?? null,
    // null = chưa đặt tay -> địa chỉ gửi tự sinh từ họ tên (lib/email/sender.ts)
    sender_email: row.sender_email ?? null,
    has_local_password,
  };
}

function nextRfqMatchUpdatedAt(previous: string | null | undefined): string {
  // Millisecond clocks can repeat during two local mutations in one event loop.
  // Keep the CAS token strictly increasing even when Date.now() does not move.
  return new Date(Math.max(Date.now(), (Date.parse(previous ?? "") || 0) + 1)).toISOString();
}

function mutate<T>(fn: (db: LocalShape) => T) {
  const db = load();
  const out = fn(db);
  persist(db);
  return out;
}

/** Request demo writes must either reach disk or fail; normal local mutations may keep RAM on errors. */
function mutateSponsoredRequest<T>(fn: (db: LocalShape) => T): T {
  const db = load();
  const backup = structuredClone(db);
  let temp: string | null = null;
  try {
    const result = fn(db);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    temp = `${FILE}.${randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(db, null, 2), "utf8");
    fs.renameSync(temp, FILE);
    return result;
  } catch (error) {
    g.__veximLocal = backup;
    if (temp) try { fs.unlinkSync(temp); } catch { /* no temporary file */ }
    throw error;
  }
}

/** Mirror the SQL locks/privacy rules in the local datastore. */
function guardManualMedia(db: LocalShape, before: MediaAsset | null, after: MediaAsset | null): void {
  const oldSubmission = before?.submission_id ? (db.supplier_submissions ?? []).find((s) => s.id === before.submission_id) : null;
  const newSubmission = after?.submission_id ? (db.supplier_submissions ?? []).find((s) => s.id === after.submission_id) : null;
  const manual = (s: SupplierSubmission | null | undefined) => !!s && (s.target_level === 3 || isPartnerL2(s));
  if (before && after && before.submission_id !== after.submission_id && (manual(oldSubmission) || manual(newSubmission))) throw new Error("L2_PARTNER_PRIVATE_EVIDENCE");
  const parent = manual(oldSubmission) ? oldSubmission : manual(newSubmission) ? newSubmission : null;
  if (parent) {
    if (!["draft", "returned"].includes(parent.status)) {
      const orphanDelete = !after && before && !(db.supplier_submission_items ?? []).some((item) => item.media_id === before.id);
      if (!orphanDelete) throw new Error("L3_SUBMISSION_LOCKED");
    }
    if (after && (after.owner_type !== "submission" || after.submission_id !== parent.id || after.supplier_id !== parent.supplier_id ||
      after.audience !== "internal" || !["image", "document", "certificate"].includes(after.kind) ||
      (isPartnerL2(parent) && (!after.checklist_key || !["partner_factory_contract", "partner_factory_photos"].includes(after.checklist_key) ||
        (after.checklist_key === "partner_factory_photos" && after.kind !== "image") || (after.checklist_key === "partner_factory_contract" && !["image", "document"].includes(after.kind)))) ||
      (parent.target_level === 3 && (!after.checklist_key || !L3_EVIDENCE_KEYS.has(after.checklist_key))))) throw new Error("L2_PARTNER_PRIVATE_EVIDENCE");
  }
  const oldReview = before?.verification_id ? (db.verifications ?? []).find((v) => v.id === before.verification_id) : null;
  const newReview = after?.verification_id ? (db.verifications ?? []).find((v) => v.id === after.verification_id) : null;
  if (before && after && before.verification_id !== after.verification_id && (oldReview && isPartnerL2(oldReview) || newReview && isPartnerL2(newReview))) throw new Error("L2_PARTNER_PRIVATE_EVIDENCE");
  const review = oldReview && isPartnerL2(oldReview) ? oldReview : newReview && isPartnerL2(newReview) ? newReview : null;
  if (review) {
    if (!["scheduled", "in_progress", "returned"].includes(review.status)) throw new Error("L2_PARTNER_REVIEW_LOCKED");
    if (after && (after.verification_id !== review.id || after.supplier_id !== review.supplier_id || after.owner_type !== "verification" || after.audience !== "internal")) throw new Error("L2_PARTNER_PRIVATE_EVIDENCE");
  }
}

export const localStore: DataStore = {
  mode: "local",

  async listSuppliers() {
    return [...load().suppliers].sort((a, b) => a.name.localeCompare(b.name, "vi"));
  },
  async getSupplier(id) {
    return load().suppliers.find((s) => s.id === id) ?? null;
  },
  async createSupplier(input) {
    return mutate((db) => {
      const row: Supplier = {
        ...input,
        id: randomUUID(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      db.suppliers.push(row);
      return row;
    });
  },
  async updateSupplier(id, patch) {
    return mutate((db) => {
      const row = db.suppliers.find((s) => s.id === id);
      if (!row) throw new Error("Không tìm thấy nhà cung cấp");
      Object.assign(row, cleanPatch(patch), { updated_at: new Date().toISOString() });
      return row;
    });
  },
  async deleteSupplier(id) {
    mutate((db) => {
      db.suppliers = db.suppliers.filter((s) => s.id !== id);
      db.supplier_verification_requests = (db.supplier_verification_requests ?? []).filter((r) => r.supplier_id !== id);
      for (const user of db.users) if (user.supplier_id === id) { user.supplier_id = null; user.is_active = false; }
      for (const b of db.buyers) if (b.supplier_id === id) b.supplier_id = null;
      const removedProducts = db.products.filter((pr) => pr.supplier_id === id).map((pr) => pr.id);
      const removedVerifications = (db.verifications ?? []).filter((v) => v.supplier_id === id).map((v) => v.id);
      db.verifications = (db.verifications ?? []).filter((v) => v.supplier_id !== id);
      db.products = db.products.filter((pr) => pr.supplier_id !== id);
      db.media = db.media.filter((m) => {
        if (m.supplier_id === id) return false;
        if (m.product_id && removedProducts.includes(m.product_id)) return false;
        const vid = (m as unknown as { verification_id?: string | null }).verification_id;
        if (vid && removedVerifications.includes(vid)) return false;
        return true;
      });
    });
  },

  async listSupplierVerificationRequests(supplierId) {
    return load().supplier_verification_requests.filter((r) => !supplierId || r.supplier_id === supplierId)
      .sort((a, b) => b.requested_at.localeCompare(a.requested_at));
  },
  async createSupplierVerificationRequest(supplierId, level) {
    return mutate((db) => {
      if (!db.suppliers.some((s) => s.id === supplierId)) throw new Error("Không tìm thấy nhà cung cấp.");
      if (level !== 2 && level !== 3) throw new Error("Chỉ nhận yêu cầu xác thực nhà máy hoặc lịch sử giao hàng.");
      if (db.supplier_verification_requests.some((r) => r.supplier_id === supplierId && r.target_level === level)) throw new Error("Đã gửi yêu cầu này.");
      const row: SupplierVerificationRequest = {
        supplier_id: supplierId, target_level: level, status: "requested", requested_at: new Date().toISOString(),
        contacted_at: null, contacted_by: null,
      };
      db.supplier_verification_requests.push(row);
      return row;
    });
  },
  async markSupplierVerificationRequestContacted(supplierId, level, input) {
    return mutate((db) => {
      const row = db.supplier_verification_requests.find((r) => r.supplier_id === supplierId && r.target_level === level && r.status === "requested");
      if (!row) return null;
      Object.assign(row, { status: "contacted", contacted_at: new Date().toISOString(), contacted_by: input.staffId, contact_note: input.note });
      return { ...row };
    });
  },

  async listProducts() {
    return [...load().products].sort((a, b) => a.name.localeCompare(b.name, "vi"));
  },
  async getProduct(id) {
    return load().products.find((pr) => pr.id === id) ?? null;
  },
  async listProductsBySupplier(supplierId) {
    return load()
      .products.filter((pr) => pr.supplier_id === supplierId)
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  },
  async createProduct(input) {
    return mutate((db) => {
      const row: SupplierProduct = {
        ...input,
        id: randomUUID(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      db.products.push(row);
      return row;
    });
  },
  async updateProduct(id, patch) {
    return mutate((db) => {
      const row = db.products.find((pr) => pr.id === id);
      if (!row) throw new Error("Không tìm thấy sản phẩm");
      Object.assign(row, cleanPatch(patch), { updated_at: new Date().toISOString() });
      return row;
    });
  },
  async deleteProduct(id) {
    mutate((db) => {
      db.products = db.products.filter((pr) => pr.id !== id);
      db.media = db.media.filter((m) => m.product_id !== id);
    });
  },
  async updateSupplierProductIfState(id, supplierId, expected, patch) {
    return mutate((db) => {
      const row = db.products.find((p) => p.id === id && p.supplier_id === supplierId);
      if (!row || (row.supplier_review_status ?? null) !== expected.review || row.ready_for_buyer !== expected.ready) return null;
      Object.assign(row, cleanPatch(patch), { updated_at: new Date().toISOString() });
      return row;
    });
  },
  async deleteSupplierDraftProduct(id, supplierId) {
    return mutate((db) => {
      const row = db.products.find((p) => p.id === id && p.supplier_id === supplierId);
      if (!row || row.supplier_review_status !== "draft" || row.supplier_originated !== true ||
          row.ready_for_buyer !== false || row.reviewed_category_slug != null) return { status: "not_deletable" };
      const assets = db.media.filter((m) => m.product_id === id);
      const assetIds = new Set(assets.map((m) => m.id));
      const assetPaths = new Set(assets.flatMap((m) => [m.storage_path, m.thumb_path]).filter((p): p is string => !!p));
      const linked = assets.some((m) => m.owner_type !== "product" || m.supplier_id !== supplierId) ||
        db.rfqs.some((r) => r.source_product_id === id) ||
        db.audit_log.some((a) => a.entity === "product" && a.entity_id === id &&
          ["supplier.product_approved", "supplier.product_published", "supplier.product_paused"].includes(a.action)) ||
        db.sponsored_pushes.some((p) => p.product_id === id) ||
        db.certificates.some((c) => c.requested_product_ids?.includes(id) || c.approved_product_ids?.includes(id) ||
          (c.file_media_id && assetIds.has(c.file_media_id))) ||
        db.supplier_submission_items.some((item) => (item.media_id && assetIds.has(item.media_id)) ||
          (item.storage_path && assetPaths.has(item.storage_path)) || (item.thumb_path && assetPaths.has(item.thumb_path))) ||
        db.products.some((p) => p.id !== id && ((p.featured_media_id && assetIds.has(p.featured_media_id)) ||
          p.images?.some((mediaId) => assetIds.has(mediaId))));
      if (linked) return { status: "has_links" };
      const paths = [...new Set(assets.flatMap((m) => [m.storage_path, m.thumb_path]).filter((path): path is string => !!path))];
      db.products = db.products.filter((p) => p.id !== id);
      db.media = db.media.filter((m) => m.product_id !== id);
      return { status: "deleted", paths };
    });
  },

  async listBuyers() {
    return [...load().buyers].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
    );
  },
  async getBuyer(id) {
    return load().buyers.find((b) => b.id === id) ?? null;
  },
  async getBuyerByEmail(email) {
    const needle = email.trim().toLowerCase();
    if (!needle) return null;
    return load().buyers.find((b) => (b.email ?? "").trim().toLowerCase() === needle) ?? null;
  },
  async createBuyer(input) {
    return mutate((db) => {
      const row: Buyer = {
        ...input,
        id: randomUUID(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      db.buyers.push(row);
      return row;
    });
  },
  async updateBuyer(id, patch) {
    return mutate((db) => {
      const row = db.buyers.find((b) => b.id === id);
      if (!row) throw new Error("Không tìm thấy khách hàng");
      Object.assign(row, cleanPatch(patch), { updated_at: new Date().toISOString() });
      return row;
    });
  },
  async attachBuyerIfUnassigned(buyerId, supplierId) {
    return mutate((db) => {
      const buyer = db.buyers.find((b) => b.id === buyerId);
      if (!buyer || buyer.supplier_id) return false;
      buyer.supplier_id = supplierId;
      buyer.updated_at = new Date().toISOString();
      return true;
    });
  },
  async deleteBuyer(id) {
    mutate((db) => {
      db.buyers = db.buyers.filter((b) => b.id !== id);
      db.activities = db.activities.filter((a) => a.buyer_id !== id);
      db.messages = db.messages.filter((e) => e.buyer_id !== id);
    });
  },

  // ----- Tài khoản người mua -----
  async getBuyerUser(id) {
    return (load().buyer_users ?? []).find((u) => u.id === id) ?? null;
  },
  async getBuyerUserByEmail(email) {
    const needle = email.trim().toLowerCase();
    if (!needle) return null;
    return (load().buyer_users ?? []).find((u) => u.email === needle) ?? null;
  },
  async createBuyerUser(input) {
    return mutate((db) => {
      const now = new Date().toISOString();
      const row: BuyerUser = {
        id: randomUUID(),
        email: input.email.trim().toLowerCase(),
        company_name: input.company_name ?? null,
        verified_at: input.verified_at ?? null,
        marketing_opt_in: input.marketing_opt_in ?? false,
        introductions: input.introductions ?? {},
        saved: normalizeBuyerSaved(input.saved),
        created_at: now,
        last_seen_at: input.last_seen_at ?? null,
      };
      db.buyer_users = [...(db.buyer_users ?? []), row];
      return row;
    });
  },
  async updateBuyerUser(id, patch) {
    return mutate((db) => {
      const row = (db.buyer_users ?? []).find((u) => u.id === id);
      if (!row) throw new Error("Không tìm thấy tài khoản người mua");
      if (patch.company_name !== undefined) row.company_name = patch.company_name;
      if (patch.verified_at !== undefined) row.verified_at = patch.verified_at;
      if (patch.marketing_opt_in !== undefined) row.marketing_opt_in = patch.marketing_opt_in;
      if (patch.introductions !== undefined) row.introductions = patch.introductions;
      if (patch.last_seen_at !== undefined) row.last_seen_at = patch.last_seen_at;
      if (patch.saved !== undefined) row.saved = normalizeBuyerSaved(patch.saved);
      return row;
    });
  },
  async setBuyerSavedProduct(accountId, product, saved) {
    mutate((db) => {
      const account = (db.buyer_users ?? []).find((row) => row.id === accountId);
      if (!account) throw new Error("Buyer account not found");
      const list = normalizeBuyerSaved(account.saved);
      const products = list.products.filter((row) => row.id !== product.id);
      if (saved && products.length >= 100) throw new Error("Saved product limit reached");
      account.saved = { ...list, products: saved ? [...products, product] : products };
    });
  },
  async listBuyerRfqsByEmail(email) {
    const db = load();
    const ids = new Set(db.buyers.filter((b) => b.email?.trim().toLowerCase() === email.trim().toLowerCase()).map((b) => b.id));
    return db.rfqs.filter((r) => ids.has(r.buyer_id)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async deleteBuyerUser(id) {
    mutate((db) => {
      const row = (db.buyer_users ?? []).find((u) => u.id === id);
      db.buyer_users = (db.buyer_users ?? []).filter((u) => u.id !== id);
      if (row) {
        db.buyer_sign_in_tokens = (db.buyer_sign_in_tokens ?? []).filter((t) => t.email !== row.email);
      }
    });
  },
  async createBuyerSignInToken(input) {
    return mutate((db) => {
      const now = new Date().toISOString();
      const email = input.email.trim().toLowerCase();
      // Mỗi email chỉ có một thư còn sống: xin lại thì thư cũ chết ngay.
      db.buyer_sign_in_tokens = (db.buyer_sign_in_tokens ?? []).filter(
        (t) => t.email !== email || t.consumed_at !== null,
      );
      const row: BuyerSignInToken = {
        id: randomUUID(),
        email,
        link_hash: input.link_hash,
        code_hash: input.code_hash,
        attempts: 0,
        expires_at: input.expires_at,
        consumed_at: null,
        created_at: now,
      };
      db.buyer_sign_in_tokens.push(row);
      return row;
    });
  },
  async findBuyerSignInToken(email) {
    const needle = email.trim().toLowerCase();
    const now = Date.now();
    return (load().buyer_sign_in_tokens ?? [])
      .filter((t) => t.email === needle && t.consumed_at === null && new Date(t.expires_at).getTime() > now)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  },
  async getBuyerSignInTokenByLinkHash(linkHash) {
    if (!linkHash) return null;
    return (load().buyer_sign_in_tokens ?? []).find((t) => t.link_hash === linkHash) ?? null;
  },
  async consumeBuyerSignInToken(id) {
    return mutate((db) => {
      const row = (db.buyer_sign_in_tokens ?? []).find((t) => t.id === id);
      if (!row || row.consumed_at) return false;
      row.consumed_at = new Date().toISOString();
      return true;
    });
  },
  async bumpBuyerSignInAttempts(id) {
    return mutate((db) => {
      const row = (db.buyer_sign_in_tokens ?? []).find((t) => t.id === id);
      if (!row) return 0;
      row.attempts += 1;
      return row.attempts;
    });
  },
  async deleteBuyerSignInTokens(email) {
    const needle = email.trim().toLowerCase();
    mutate((db) => {
      db.buyer_sign_in_tokens = (db.buyer_sign_in_tokens ?? []).filter((t) => t.email !== needle);
    });
  },

  async listProspects() {
    return [...load().prospects].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
    );
  },
  async getProspect(id) {
    return load().prospects.find((p) => p.id === id) ?? null;
  },
  async createProspect(input: ProspectInput) {
    return mutate((db) => {
      const now = new Date().toISOString();
      const row: Prospect = {
        ...input,
        ai_company_summary: null,
        ai_company_sources: [],
        ai_company_analyzed_at: null,
        ai_products: null,
        id: randomUUID(),
        created_at: now,
        updated_at: now,
      };
      db.prospects.push(row);
      return row;
    });
  },
  async createProspects(inputs: ProspectInput[]) {
    return mutate((db) => {
      const now = new Date().toISOString();
      const rows: Prospect[] = inputs.map((input) => ({
        ...input,
        ai_company_summary: null,
        ai_company_sources: [],
        ai_company_analyzed_at: null,
        ai_products: null,
        id: randomUUID(),
        created_at: now,
        updated_at: now,
      }));
      db.prospects.push(...rows);
      return rows;
    });
  },
  async updateProspect(id, patch) {
    return mutate((db) => {
      const row = db.prospects.find((p) => p.id === id);
      if (!row) throw new Error("Không tìm thấy prospect");
      Object.assign(row, cleanPatch(patch), { updated_at: new Date().toISOString() });
      return row;
    });
  },
  async deleteProspect(id) {
    mutate((db) => {
      db.prospects = db.prospects.filter((p) => p.id !== id);
      db.prospect_activities = db.prospect_activities.filter((a) => a.prospect_id !== id);
      db.messages = db.messages.map((message) =>
        message.prospect_id === id ? { ...message, prospect_id: null } : message,
      );
    });
  },
  async listProspectActivities(prospectId) {
    return load()
      .prospect_activities.filter((a) => a.prospect_id === prospectId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async addProspectActivity(input: {
    prospect_id: string;
    channel: ProspectActivityChannel;
    summary: string;
    created_by?: string | null;
  }) {
    return mutate((db) => {
      const row: ProspectActivity = {
        id: randomUUID(),
        prospect_id: input.prospect_id,
        channel: input.channel,
        summary: input.summary,
        created_by: input.created_by ?? null,
        created_at: new Date().toISOString(),
      };
      db.prospect_activities.push(row);
      return row;
    });
  },
  async addProspectActivities(inputs) {
    return mutate((db) => {
      const now = new Date().toISOString();
      const rows: ProspectActivity[] = inputs.map((input) => ({
        id: randomUUID(),
        prospect_id: input.prospect_id,
        channel: input.channel,
        summary: input.summary,
        created_by: input.created_by ?? null,
        created_at: now,
      }));
      db.prospect_activities.push(...rows);
      return rows;
    });
  },

  async listActivities(buyerId) {
    const rows = buyerId
      ? load().activities.filter((a) => a.buyer_id === buyerId)
      : load().activities;
    return [...rows].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  },
  async addActivity(input) {
    return mutate((db) => {
      const row: Activity = {
        id: randomUUID(),
        buyer_id: input.buyer_id,
        type: input.type,
        from_stage: input.from_stage ?? null,
        to_stage: input.to_stage ?? null,
        message: input.message,
        created_by: input.created_by ?? null,
        created_at: new Date().toISOString(),
      };
      db.activities.push(row);
      return row;
    });
  },

  async listUsers() {
    return load()
      .users.map(toPublicUser)
      .sort((a, b) => a.email.localeCompare(b.email));
  },
  async countUsers() {
    return load().users.length;
  },
  async countSupplierAccountsPending(supplierIds) {
    const inScope = scopeTest(supplierIds);
    return load().suppliers.filter((s) => s.onboarding_status === "pending" && !s.is_demo && inScope(s.id)).length;
  },
  async countSupplierLoginsWithoutProfile() {
    // Tài khoản đã đăng ký nhưng chưa nộp hồ sơ: chưa có hàng suppliers.
    return load().users.filter((u) => u.role === "supplier" && u.is_active && !u.supplier_id).length;
  },
  async countProductsPendingReview(supplierIds) {
    const inScope = scopeTest(supplierIds);
    return load().products.filter((p) => p.supplier_review_status === "pending" && inScope(p.supplier_id)).length;
  },
  async countReviewsAwaitingApproval(supplierIds) {
    const inScope = scopeTest(supplierIds);
    return (load().verifications ?? []).filter((v) => v.status === "submitted" && inScope(v.supplier_id)).length;
  },
  async countSubmissionsPendingReview(supplierIds) {
    const inScope = scopeTest(supplierIds);
    return (load().supplier_submissions ?? []).filter((s) => s.status === "pending_review" && inScope(s.supplier_id)).length;
  },
  async countCertificatesPendingReview(supplierIds) {
    const today = new Date().toISOString().slice(0, 10);
    const inScope = scopeTest(supplierIds);
    return (load().certificates ?? []).filter((c) => c.review_status === "pending" && !(c.valid_until && c.valid_until < today) && inScope(c.supplier_id)).length;
  },
  async getUser(id) {
    return load().users.find((u) => u.id === id) ?? null;
  },
  async getUserByEmail(email) {
    const needle = email.trim().toLowerCase();
    return load().users.find((u) => u.email.trim().toLowerCase() === needle) ?? null;
  },
  async getUserBySupplierId(supplierId) {
    return load().users.find((u) => u.supplier_id === supplierId) ?? null;
  },
  async createUser(input) {
    return mutate((db) => {
      const exists = db.users.some(
        (u) => u.email.trim().toLowerCase() === input.email.trim().toLowerCase(),
      );
      if (exists) throw new Error("Email này đã có tài khoản.");
      if (input.supplier_id && db.users.some((u) => u.supplier_id === input.supplier_id)) throw new Error("Nhà cung cấp này đã có tài khoản.");
      const row: AppUserRecord = {
        ...input,
        id: randomUUID(),
        signature_html: null,
        phone: null,
        sender_email: null,
        last_login_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      db.users.push(row);
      return row;
    });
  },
  async updateUser(id, patch) {
    return mutate((db) => {
      const row = db.users.find((u) => u.id === id);
      if (!row) throw new Error("Không tìm thấy tài khoản");
      if (patch.email) {
        const clash = db.users.some(
          (u) => u.id !== id && u.email.trim().toLowerCase() === patch.email!.trim().toLowerCase(),
        );
        if (clash) throw new Error("Email này đã có tài khoản.");
      }
      Object.assign(row, cleanPatch(patch), { updated_at: new Date().toISOString() });
      return row;
    });
  },
  async claimSupplierForUser(userId, supplierId) {
    return mutate((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user || user.role !== "supplier" || !user.is_active || user.supplier_id ||
          db.users.some((u) => u.supplier_id === supplierId)) return false;
      user.supplier_id = supplierId;
      user.updated_at = new Date().toISOString();
      return true;
    });
  },
  async deleteUser(id) {
    mutate((db) => {
      db.users = db.users.filter((u) => u.id !== id);
    });
  },
  async touchUserLogin(id) {
    mutate((db) => {
      const row = db.users.find((u) => u.id === id);
      if (row) row.last_login_at = new Date().toISOString();
    });
  },

  /* ------------------------- tệp đính kèm email ------------------------- */
  async createAttachment(input) {
    return mutate((db) => {
      const row: EmailAttachment = {
        ...input,
        id: randomUUID(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      db.attachments.push(row);
      return row;
    });
  },
  async getAttachment(id) {
    return load().attachments.find((a) => a.id === id) ?? null;
  },
  async listAttachments(ids) {
    if (ids.length === 0) return [];
    const want = new Set(ids);
    return load().attachments.filter((a) => want.has(a.id));
  },
  async listAttachmentsForMessage(messageId) {
    return load()
      .attachments.filter((a) => a.message_id === messageId && a.status !== "deleted")
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  },
  async listOrphanAttachments(olderThanISO) {
    return load().attachments.filter(
      (a) => !a.message_id && a.created_at < olderThanISO && a.status !== "deleted",
    );
  },
  async updateAttachment(id, patch) {
    return mutate((db) => {
      const row = db.attachments.find((a) => a.id === id);
      if (!row) throw new Error("Không tìm thấy tệp đính kèm");
      Object.assign(row, cleanPatch(patch), { updated_at: new Date().toISOString() });
      return row;
    });
  },
  async deleteAttachment(id) {
    mutate((db) => {
      db.attachments = db.attachments.filter((a) => a.id !== id);
    });
  },

  async listSponsoredPushes({ surface, categorySlug, now }) {
    const at = Date.parse(now);
    if (!Number.isFinite(at)) return [];
    return (load().sponsored_pushes ?? []).filter((push) => {
      if (push.surface !== surface || push.status !== "approved") return false;
      if (surface === "category" && push.category_slug !== categorySlug) return false;
      return Date.parse(push.starts_at) <= at && Date.parse(push.ends_at) > at;
    });
  },
  async listAllSponsoredPushes() {
    return [...(load().sponsored_pushes ?? [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  },
  async listSponsoredPushesForSupplier(supplierId) {
    return (load().sponsored_pushes ?? []).filter((p) => p.supplier_id === supplierId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  },
  async listSponsoredRequestsForSupplier(supplierId) {
    return (load().sponsored_requests ?? []).filter((r) => r.supplier_id === supplierId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  },
  async listSponsoredRequests() {
    return [...(load().sponsored_requests ?? [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  },
  async countNewSponsoredRequests() {
    return (load().sponsored_requests ?? []).filter((r) => r.status === "new").length;
  },
  async createSponsoredRequest(input) {
    return mutateSponsoredRequest((db) => {
      const account = db.users.find((u) => u.id === input.requested_by && u.is_active &&
        u.role === "supplier" && u.supplier_id === input.supplier_id);
      const product = db.products.find((p) => p.id === input.product_id && p.supplier_id === input.supplier_id);
      if (!account || !product || !input.supplier_id || !input.product_id) throw new Error("SPONSORED_REQUEST_OWNER");
      const requests = db.sponsored_requests ??= [];
      if (requests.some((r) => r.supplier_id === input.supplier_id && r.product_id === input.product_id && r.status !== "closed")) {
        throw new Error("SPONSORED_REQUEST_ALREADY_OPEN");
      }
      const now = new Date().toISOString();
      const row: SponsoredRequest = { ...input, id: randomUUID(), status: "new", updated_by: null, created_at: now, updated_at: now };
      requests.push(row);
      return row;
    });
  },
  async updateSponsoredRequestIfStatus(id, expected, status, userId) {
    return mutateSponsoredRequest((db) => {
      const row = (db.sponsored_requests ?? []).find((r) => r.id === id && r.status === expected);
      if (!row) return null;
      const actor = db.users.find((u) => u.id === userId && u.is_active && ["admin", "reviewer", "sale"].includes(u.role));
      if (!actor || !(expected === "new" && (status === "contacted" || status === "closed") || expected === "contacted" && status === "closed")) {
        throw new Error("SPONSORED_REQUEST_TRANSITION");
      }
      row.status = status; row.updated_by = userId; row.updated_at = new Date().toISOString();
      return row;
    });
  },
  async createSponsoredPush(input) {
    return mutate((db) => {
      const row: SponsoredPush = {
        ...input,
        id: randomUUID(),
        status: input.status ?? "draft",
        // Người duyệt do thao tác duyệt ghi, không do biểu mẫu tạo gói ghi.
        approved_by: null,
        approved_at: null,
        created_at: new Date().toISOString(),
      };
      db.sponsored_pushes = db.sponsored_pushes ?? [];
      db.sponsored_pushes.push(row);
      return row;
    });
  },
  async updateSponsoredPushIfStatus(id, expected, patch) {
    return mutate((db) => {
      const row = (db.sponsored_pushes ?? []).find((p) => p.id === id && p.status === expected);
      if (!row) return null;
      Object.assign(row, cleanPatch(patch));
      return row;
    });
  },
  async deleteSponsoredDraft(id) {
    return mutate((db) => {
      const rows = db.sponsored_pushes ?? [];
      const found = rows.some((p) => p.id === id && p.status === "draft");
      db.sponsored_pushes = rows.filter((p) => !(p.id === id && p.status === "draft"));
      return found;
    });
  },
  async listSponsoredPushDaily(pushIds, sinceDay) {
    const wanted = new Set(pushIds);
    return (load().sponsored_push_daily ?? [])
      .filter((row) => wanted.has(row.push_id) && row.day >= sinceDay);
  },
  async listMedia(ownerType: MediaOwnerType, ownerId: string) {
    return load()
      .media.filter((m) => {
        if (m.owner_type !== ownerType) return false;
        if (ownerType === "product") return m.product_id === ownerId;
        if (ownerType === "verification") return (m as unknown as { verification_id?: string | null }).verification_id === ownerId;
        if (ownerType === "submission") return (m as unknown as { submission_id?: string | null }).submission_id === ownerId;
        return m.supplier_id === ownerId;
      })
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  },
  async listMediaForProducts(productIds) {
    const set = new Set(productIds);
    return load().media.filter((m) => m.product_id && set.has(m.product_id));
  },
  async listMediaForSuppliers(supplierIds) {
    const set = new Set(supplierIds);
    return load().media.filter((m) => m.supplier_id && set.has(m.supplier_id));
  },
  async getMedia(id) {
    return load().media.find((m) => m.id === id) ?? null;
  },
  async getMediaByPath(storagePath) {
    return (
      load().media.find((m) => m.storage_path === storagePath || m.thumb_path === storagePath) ?? null
    );
  },
  async createMedia(input: MediaInput) {
    return mutate((db) => {
      const now = new Date().toISOString();
      const row: MediaAsset = {
        verification_id: null,
        submission_id: null,
        checklist_key: null,
        id: randomUUID(),
        created_at: now,
        updated_at: now,
        ...input,
      } as MediaAsset;
      guardManualMedia(db, null, row);
      db.media.push(row);
      return row;
    });
  },
  async updateMedia(id, patch) {
    return mutate((db) => {
      const row = db.media.find((m) => m.id === id);
      if (!row) throw new Error("Không tìm thấy tệp");
      guardManualMedia(db, row, { ...row, ...cleanPatch(patch) });
      Object.assign(row, cleanPatch(patch), { updated_at: new Date().toISOString() });
      return row;
    });
  },
  async deleteMedia(id) {
    mutate((db) => {
      const before = db.media.find((m) => m.id === id);
      if (before) guardManualMedia(db, before, null);
      db.media = db.media.filter((m) => m.id !== id);
      // Giống FK ON DELETE SET NULL của Supabase khi xóa ảnh đại diện.
      for (const product of db.products) if (product.featured_media_id === id) product.featured_media_id = null;
    });
  },
  async deleteSupplierProductMedia(productId, supplierId, userId, mediaId) {
    return mutate((db) => {
      const product = db.products.find((p) => p.id === productId && p.supplier_id === supplierId);
      if (!product || !(product.supplier_review_status === "draft" || product.supplier_review_status === "changes_requested" ||
          ((product.supplier_review_status === "approved" || product.supplier_review_status === "paused") && product.supplier_originated === true)))
        return { status: "state_changed" };
      const asset = db.media.find((m) => m.id === mediaId);
      if (!asset || asset.owner_type !== "product" || asset.product_id !== productId || asset.supplier_id !== supplierId ||
          asset.created_by !== userId)
        return { status: "forbidden" };
      if (product.supplier_review_status === "approved" && product.ready_for_buyer && asset.audience === "buyer") {
        const replacement = db.media.some((m) => m.id !== mediaId && m.owner_type === "product" && m.product_id === productId &&
          m.supplier_id === supplierId && (m.kind === "image" || m.kind === "catalogue") && m.audience === "buyer" &&
          !!m.storage_path && !isExpired(m));
        if (!replacement) return { status: "last_file" };
      }
      const paths = [asset.storage_path, asset.thumb_path].filter((p): p is string => !!p);
      const linked = db.certificates.some((c) => c.file_media_id === mediaId) ||
        db.supplier_submission_items.some((i) => i.media_id === mediaId ||
          (!!i.storage_path && paths.includes(i.storage_path)) || (!!i.thumb_path && paths.includes(i.thumb_path))) ||
        db.products.some((p) => p.id !== productId && (p.featured_media_id === mediaId || p.images?.includes(mediaId)));
      if (linked) return { status: "has_links" };
      db.media = db.media.filter((m) => m.id !== mediaId);
      if (product.featured_media_id === mediaId) product.featured_media_id = null;
      return { status: "deleted", kind: asset.kind, paths };
    });
  },

  async listMailBlockedSenders() {
    return [...(load().mail_blocked_senders ?? [])].sort((a, b) => b.blocked_at.localeCompare(a.blocked_at));
  },
  async blockMailSender(input) {
    return mutate((db) => {
      const list = (db.mail_blocked_senders ??= []);
      const found = list.find((r) => r.pattern === input.pattern);
      if (found) return { ...found };
      const row: MailBlockedSender = { pattern: input.pattern, sample_from: input.sampleFrom, blocked_by: input.staffId, blocked_at: new Date().toISOString() };
      list.push(row);
      return { ...row };
    });
  },
  async unblockMailSender(pattern) {
    return mutate((db) => {
      const list = db.mail_blocked_senders ?? [];
      const before = list.length;
      db.mail_blocked_senders = list.filter((r) => r.pattern !== pattern);
      return db.mail_blocked_senders.length < before;
    });
  },
  async listMessages(limit = 200) {
    const rows = [...load().messages].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    return rows.slice(0, limit);
  },
  async listMessagesOfKind(kind) {
    return [...load().messages]
      .filter((m) => m.kind === kind)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },
  async listMessagesForRfq(rfqId) {
    return [...load().messages]
      .filter((m) => (m as unknown as { rfq_id?: string | null }).rfq_id === rfqId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },
  async findChatConversation(buyerEmail, supplierId, rfqId) {
    const email = buyerEmail.trim().toLowerCase();
    return (load().chat_conversations ?? []).find((c) => c.buyer_email === email && c.supplier_id === supplierId &&
      (c.rfq_id ?? null) === (rfqId ?? null)) ?? null;
  },
  async getChatConversation(id) {
    return (load().chat_conversations ?? []).find((c) => c.id === id) ?? null;
  },
  async createChatConversation(input) {
    const row: ChatConversation = {
      id: randomUUID(), buyer_email: input.buyer_email.trim().toLowerCase(), supplier_id: input.supplier_id,
      product_id: input.product_id, product_name: input.product_name, last_message_at: null, last_message_preview: null,
      last_sender: null, buyer_last_read_at: null, supplier_last_read_at: null, buyer_notified_at: null,
      supplier_notified_at: null, rfq_id: input.rfq_id ?? null, created_at: new Date().toISOString(),
    };
    let saved = row;
    mutate((db) => {
      db.chat_conversations ??= [];
      const existing = db.chat_conversations.find((c) => c.buyer_email === row.buyer_email && c.supplier_id === row.supplier_id &&
        (c.rfq_id ?? null) === (row.rfq_id ?? null));
      if (existing) saved = existing; else db.chat_conversations.push(row);
    });
    return saved;
  },
  async updateChatConversation(id, patch) {
    mutate((db) => {
      const row = (db.chat_conversations ?? []).find((c) => c.id === id);
      if (row) Object.assign(row, patch);
    });
  },
  async listChatConversations(filter) {
    const email = filter.buyerEmail?.trim().toLowerCase();
    return (load().chat_conversations ?? [])
      .filter((c) => (!email || c.buyer_email === email) && (!filter.supplierId || c.supplier_id === filter.supplierId))
      .sort((a, b) => (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at))
      .slice(0, filter.limit ?? 200);
  },
  async listChatMessages(conversationId, limit = 500, after) {
    return (load().chat_messages ?? []).filter((m) => m.conversation_id === conversationId && (!after || m.created_at > after))
      .sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-limit);
  },
  async addChatMessage(input) {
    const row: ChatMessage = { ...input, id: randomUUID(), created_at: new Date().toISOString() };
    mutate((db) => { (db.chat_messages ??= []).push(row); });
    return row;
  },
  async createChatAttachment(input) {
    const row: ChatAttachment = { ...input, id: randomUUID(), created_at: new Date().toISOString(), deleted_at: null };
    mutate((db) => { (db.chat_attachments ??= []).push(row); });
    return row;
  },
  async getChatAttachment(id) {
    return (load().chat_attachments ?? []).find((a) => a.id === id) ?? null;
  },
  async updateChatAttachment(id, patch) {
    mutate((db) => { const row = (db.chat_attachments ?? []).find((a) => a.id === id); if (row) Object.assign(row, patch); });
  },
  async deleteChatAttachment(id) {
    mutate((db) => { db.chat_attachments = (db.chat_attachments ?? []).filter((a) => a.id !== id); });
  },
  async findReadyChatAttachment(uploaderKey, sha256, sizeBytes) {
    return (load().chat_attachments ?? []).filter((a) => a.uploader_key === uploaderKey && a.sha256 === sha256 && a.size_bytes === sizeBytes && a.status === "ready")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  },
  async listChatAttachmentsForMessages(messageIds) {
    const ids = new Set(messageIds);
    return (load().chat_attachments ?? []).filter((a) => a.message_id && ids.has(a.message_id)).sort((a, b) => a.created_at.localeCompare(b.created_at));
  },
  async listChatAttachmentUsage(uploaderKey) {
    return (load().chat_attachments ?? []).filter((a) => a.uploader_key === uploaderKey && a.status !== "deleted")
      .map((a) => ({ storage_key: a.storage_key, size_bytes: a.size_bytes }));
  },
  async countChatAttachmentsSince(uploaderKey, sinceIso) {
    return (load().chat_attachments ?? []).filter((a) => a.uploader_key === uploaderKey && a.created_at >= sinceIso).length;
  },
  async linkChatAttachments(input) {
    let linked = 0;
    mutate((db) => {
      for (const row of db.chat_attachments ?? []) {
        if (!input.ids.includes(row.id) || row.conversation_id !== input.conversationId || row.uploader_key !== input.uploaderKey) continue;
        if (row.status !== "ready" || row.message_id) continue;
        row.message_id = input.messageId; row.expires_at = input.expiresAt; linked++;
      }
    });
    return linked;
  },
  async listChatAttachmentsToClean(input) {
    const rows = load().chat_attachments ?? [];
    return {
      unsent: rows.filter((a) => !a.message_id && a.status !== "deleted" && a.created_at < input.unsentBefore).slice(0, input.limit),
      expired: rows.filter((a) => a.message_id && a.status === "ready" && a.expires_at && a.expires_at < input.now).slice(0, input.limit),
    };
  },
  async countChatAttachmentRefs(storageKey, excludeIds) {
    return (load().chat_attachments ?? []).filter((a) => a.storage_key === storageKey && a.status !== "deleted" && !excludeIds.includes(a.id)).length;
  },
  async getSupportConversationByBuyer(buyerEmail) {
    const email = buyerEmail.trim().toLowerCase();
    return (load().support_conversations ?? []).find((c) => c.buyer_email === email) ?? null;
  },
  async getSupportConversation(id) {
    return (load().support_conversations ?? []).find((c) => c.id === id) ?? null;
  },
  async createSupportConversation(buyerEmail) {
    const email = buyerEmail.trim().toLowerCase();
    const row: SupportConversation = {
      id: randomUUID(), buyer_email: email, assigned_to: null, last_message_at: null, last_message_preview: null,
      last_sender: null, buyer_last_read_at: null, staff_last_read_at: null, buyer_notified_at: null,
      staff_notified_at: null, created_at: new Date().toISOString(),
    };
    let saved = row;
    mutate((db) => {
      db.support_conversations ??= [];
      const existing = db.support_conversations.find((c) => c.buyer_email === email);
      if (existing) saved = existing; else db.support_conversations.push(row);
    });
    return saved;
  },
  async updateSupportConversation(id, patch) {
    mutate((db) => {
      const row = (db.support_conversations ?? []).find((c) => c.id === id);
      if (row) Object.assign(row, patch);
    });
  },
  async listSupportConversations(filter = {}) {
    return (load().support_conversations ?? [])
      .filter((c) => c.last_message_at && (filter.assignedTo === undefined || c.assigned_to === filter.assignedTo))
      .sort((a, b) => (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at))
      .slice(0, filter.limit ?? 200);
  },
  async listSupportMessages(conversationId, limit = 500, after) {
    return (load().support_messages ?? []).filter((m) => m.conversation_id === conversationId && (!after || m.created_at > after))
      .sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-limit);
  },
  async addSupportMessage(input) {
    const row: SupportMessage = { ...input, id: randomUUID(), created_at: new Date().toISOString() };
    mutate((db) => { (db.support_messages ??= []).push(row); });
    return row;
  },
  async listSupplierServiceRequests(filter = {}) {
    return (load().supplier_service_requests ?? [])
      .filter((r) => (!filter.supplierId || r.supplier_id === filter.supplierId) && (!filter.status || r.status === filter.status))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, filter.limit ?? 200);
  },
  async addSupplierServiceRequest(input) {
    const rows = load().supplier_service_requests ?? [];
    // Giống chỉ mục unique trong CSDL: một yêu cầu đang mở cho mỗi dịch vụ.
    if (rows.some((r) => r.supplier_id === input.supplier_id && r.service_key === input.service_key && r.status === "submitted")) {
      throw new Error("addSupplierServiceRequest: duplicate key value violates unique constraint supplier_service_requests_one_open");
    }
    const now = new Date().toISOString();
    const row: SupplierServiceRequest = { ...input, id: randomUUID(), status: "submitted", handled_by: null, created_at: now, updated_at: now };
    mutate((db) => { (db.supplier_service_requests ??= []).push(row); });
    return row;
  },
  async updateSupplierServiceRequest(id, patch) {
    let updated: SupplierServiceRequest | null = null;
    mutate((db) => {
      const row = (db.supplier_service_requests ?? []).find((r) => r.id === id);
      if (row) { Object.assign(row, patch, { updated_at: new Date().toISOString() }); updated = { ...row }; }
    });
    return updated;
  },
  async claimChatNotification(table, id, column, expected, next) {
    let claimed = false;
    mutate((db) => {
      const rows = (table === "chat_conversations" ? db.chat_conversations : db.support_conversations) ?? [];
      const row = rows.find((c) => c.id === id) as unknown as Record<string, string | null | undefined> | undefined;
      if (row && (row[column] ?? null) === expected) { row[column] = next; claimed = true; }
    });
    return claimed;
  },
  async touchChatPresence(key, at) {
    mutate((db) => { (db.chat_presence ??= {})[key] = at; });
  },
  async getChatPresence(keys) {
    const all = load().chat_presence ?? {};
    return Object.fromEntries(keys.filter((k) => all[k]).map((k) => [k, all[k]]));
  },
  async listMessagesForThreads(threadIds) {
    const wanted = new Set(threadIds);
    return [...load().messages]
      .filter((m) => wanted.has(m.thread_id))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },
  async getMessage(id) {
    return load().messages.find((m) => m.id === id) ?? null;
  },
  async addMessage(input) {
    return mutate((db) => {
      const row: EmailMessage = {
        ...input,
        id: randomUUID(),
        created_at: new Date().toISOString(),
        sent_at: input.sent_at ?? null,
      };
      db.messages.push(row);
      return row;
    });
  },
  async updateMessage(id, patch) {
    return mutate((db) => {
      const row = db.messages.find((m) => m.id === id);
      if (!row) throw new Error("Không tìm thấy email");
      Object.assign(row, cleanPatch(patch));
      return row;
    });
  },
  async deleteMessage(id) {
    mutate((db) => {
      db.messages = db.messages.filter((m) => m.id !== id);
    });
  },

  /* ----------------------- ghi đè nội dung template ----------------------- */
  async listTemplateOverrides() {
    return load().template_overrides ?? [];
  },
  async saveTemplateOverride(o) {
    mutate((db) => {
      const list = db.template_overrides ?? (db.template_overrides = []);
      db.template_overrides = [
        ...list.filter((x) => !(x.stage === o.stage && x.dir === o.dir)),
        { ...o, updated_at: new Date().toISOString() },
      ];
    });
  },
  async clearTemplateOverride(stage, dir) {
    mutate((db) => {
      db.template_overrides = (db.template_overrides ?? []).filter(
        (x) => !(x.stage === stage && x.dir === dir),
      );
    });
  },
  async listProspectOutreachTemplateOverrides() {
    return load().prospect_outreach_template_overrides ?? [];
  },
  async saveProspectOutreachTemplateOverride(input) {
    mutate((db) => {
      const list = db.prospect_outreach_template_overrides ?? (db.prospect_outreach_template_overrides = []);
      db.prospect_outreach_template_overrides = [
        ...list.filter((item) => item.id !== input.id),
        { ...input, updated_at: new Date().toISOString() },
      ];
    });
  },
  async clearProspectOutreachTemplateOverride(id) {
    mutate((db) => {
      db.prospect_outreach_template_overrides = (db.prospect_outreach_template_overrides ?? [])
        .filter((item) => item.id !== id);
    });
  },

  /* ----------------------------- bài viết blog ----------------------------- */
  async listPosts(options) {
    const all = load().posts ?? [];
    const filtered = options?.status ? all.filter((p) => p.status === options.status) : all;
    return [...filtered].sort((a, b) => (b.published_at ?? b.created_at).localeCompare(a.published_at ?? a.created_at));
  },
  async getPost(id) {
    return (load().posts ?? []).find((p) => p.id === id) ?? null;
  },
  async getPostBySlug(slug, options) {
    const post = (load().posts ?? []).find((p) => p.slug === slug) ?? null;
    if (!post) return null;
    if (options?.publishedOnly && post.status !== "published") return null;
    return post;
  },
  async createPost(input) {
    const now = new Date().toISOString();
    const post: Post = { ...input, id: randomUUID(), created_at: now, updated_at: now };
    return mutate((db) => {
      // Kiểm tra và ghi trong cùng một bước đồng bộ: hai yêu cầu không thể cùng lọt qua.
      if (input.ai_operation_key && (db.posts ?? []).some((p) => p.ai_operation_key === input.ai_operation_key)) {
        const dup = new Error("duplicate_operation");
        dup.name = "DuplicateOperationError";
        throw dup;
      }
      db.posts = [...(db.posts ?? []), post];
      return post;
    });
  },
  async claimPostForAi(id, from, aiReviewPatch) {
    return mutate((db) => {
      const posts = db.posts ?? [];
      const current = posts.find((p) => p.id === id);
      if (!current) return null;
      const state = String((current.ai_review ?? {}).state ?? "none");
      if (!from.includes(state)) return null;
      const updated: Post = {
        ...current,
        ai_review: { ...(current.ai_review ?? {}), ...aiReviewPatch },
        updated_at: new Date().toISOString(),
      };
      db.posts = posts.map((p) => (p.id === id ? updated : p));
      return updated;
    });
  },
  async updatePost(id, patch) {
    const current = (load().posts ?? []).find((p) => p.id === id);
    if (!current) throw new Error("Không tìm thấy bài viết để cập nhật.");
    const updated: Post = { ...current, ...patch, updated_at: new Date().toISOString() };
    mutate((db) => {
      db.posts = (db.posts ?? []).map((p) => (p.id === id ? updated : p));
    });
    return updated;
  },
  async deletePost(id) {
    mutate((db) => {
      db.posts = (db.posts ?? []).filter((p) => p.id !== id);
    });
  },

  /* ------------------------------ Content Studio ----------------------------- */
  async getStudioSettings() {
    return load().seo_agent_settings ?? null;
  },
  async saveStudioSettings(patch, actor) {
    return mutate((db) => {
      const now = new Date().toISOString();
      const current: SeoAgentSettings = db.seo_agent_settings ?? {
        id: "default",
        automation_paused: DEFAULT_STUDIO_VALUES.automation_paused,
        emergency_stopped: false,
        emergency_stopped_at: null,
        emergency_stopped_by: null,
        auto_generate_enabled: false,
        auto_publish_enabled: false,
        review_required: true,
        weekly_post_target: DEFAULT_STUDIO_VALUES.weekly_post_target,
        publish_weekdays: [...DEFAULT_STUDIO_VALUES.publish_weekdays],
        run_hour: DEFAULT_STUDIO_VALUES.run_hour,
        timezone: STUDIO_TIMEZONE,
        content_language: "en",
        monthly_budget_usd: DEFAULT_STUDIO_VALUES.monthly_budget_usd,
        ai_model: DEFAULT_STUDIO_VALUES.ai_model,
        updated_at: now,
        updated_by: null,
      };
      const next: SeoAgentSettings = { ...current, ...patch, auto_publish_enabled: false, review_required: true, updated_at: now, updated_by: actor };
      db.seo_agent_settings = next;
      return next;
    });
  },
  async listAiUsage(options) {
    const rows = (load().ai_usage_log ?? []).filter((r) => !options?.since || r.created_at >= options.since);
    return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, options?.limit ?? 200);
  },
  async reserveAiBudget(input) {
    return mutate((db) => {
      const rows = db.ai_usage_log ?? [];
      const spentUsd = rows
        .filter((r) => r.created_at >= input.monthStart && (r.status === "reserved" || r.status === "ok" || r.status === "error"))
        .reduce((sum, r) => sum + (r.status === "reserved" ? r.reserved_usd ?? 0 : r.cost_usd ?? 0), 0);
      const base = { feature: input.feature, model: input.model, post_id: input.postId, actor_name: input.actorName,
        price_version: input.priceVersion, prompt_version: input.promptVersion, created_at: new Date().toISOString(),
        input_tokens: null, output_tokens: null, cost_usd: null, duration_ms: null, error_code: null };
      if (spentUsd + input.estimateUsd > input.limitUsd) {
        db.ai_usage_log = [...rows, { ...base, id: randomUUID(), status: "blocked", error_code: "budget_exhausted", reserved_usd: null }];
        return { ok: false, spentUsd: Math.round(spentUsd * 1e6) / 1e6 } as const;
      }
      const id = randomUUID();
      db.ai_usage_log = [...rows, { ...base, id, status: "reserved", reserved_usd: input.estimateUsd }];
      return { ok: true, id, spentUsd: Math.round(spentUsd * 1e6) / 1e6 } as const;
    });
  },
  async settleAiUsage(id, patch) {
    mutate((db) => {
      db.ai_usage_log = (db.ai_usage_log ?? []).map((r) => r.id === id ? {
        ...r, status: patch.status, error_code: patch.errorCode ?? null, input_tokens: patch.inputTokens ?? null,
        output_tokens: patch.outputTokens ?? null, cost_usd: patch.costUsd ?? null, reserved_usd: null, duration_ms: patch.durationMs ?? null,
      } : r);
    });
  },
  async recordBlockedAiUsage(input) {
    mutate((db) => {
      db.ai_usage_log = [...(db.ai_usage_log ?? []), {
        id: randomUUID(), created_at: new Date().toISOString(), feature: input.feature, model: input.model, status: "blocked",
        error_code: input.errorCode, input_tokens: null, output_tokens: null, reserved_usd: null, cost_usd: null,
        price_version: input.priceVersion, prompt_version: input.promptVersion, duration_ms: null, post_id: input.postId, actor_name: input.actorName,
      }];
    });
  },
  async listSeoTopics() {
    return [...(load().seo_topics ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async getSeoTopic(id) {
    return (load().seo_topics ?? []).find((t) => t.id === id) ?? null;
  },
  async insertSeoTopics(rows) {
    return mutate((db) => {
      const topics = db.seo_topics ?? [];
      const inserted: SeoTopic[] = [];
      const conflicts: { index: number; reason: "source_key" | "active_key" }[] = [];
      rows.forEach((row, index) => {
        if (row.source_key && topics.some((t) => t.source_key === row.source_key)) return conflicts.push({ index, reason: "source_key" });
        if (row.status !== "archived" && topics.some((t) => t.status !== "archived" && t.normalized_key === row.normalized_key)) {
          return conflicts.push({ index, reason: "active_key" });
        }
        const now = new Date().toISOString();
        const topic: SeoTopic = { ...row, id: randomUUID(), created_at: now, updated_at: now };
        topics.push(topic);
        inserted.push(topic);
      });
      db.seo_topics = topics;
      return { inserted, conflicts };
    });
  },
  async updateSeoTopic(id, patch, expectedUpdatedAt) {
    return mutate((db) => {
      const topics = db.seo_topics ?? [];
      const current = topics.find((t) => t.id === id);
      if (!current) return null;
      if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== null && current.updated_at !== expectedUpdatedAt) return null;
      const next = { ...current, ...patch, updated_at: new Date().toISOString() };
      db.seo_topics = topics.map((t) => (t.id === id ? next : t));
      return next;
    });
  },
  async listSeoBriefs() {
    return [...(load().seo_briefs ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async getSeoBrief(id) {
    return (load().seo_briefs ?? []).find((b) => b.id === id) ?? null;
  },
  async insertSeoBrief(input, revision) {
    return mutate((db) => {
      const briefs = db.seo_briefs ?? [];
      if (briefs.some((b) => b.topic_id === input.topic_id && ["DRAFT", "PENDING_REVIEW", "APPROVED"].includes(b.status))) {
        return { ok: false, reason: "live_exists" } as const;
      }
      const now = new Date().toISOString();
      const brief: SeoBrief = { ...input, id: randomUUID(), created_at: now, updated_at: now };
      db.seo_briefs = [...briefs, brief];
      db.seo_brief_revisions = [...(db.seo_brief_revisions ?? []), { ...revision, id: randomUUID(), brief_id: brief.id, created_at: now }];
      return { ok: true, brief } as const;
    });
  },
  async updateSeoBrief(id, patch, expectedRevision) {
    return mutate((db) => {
      const briefs = db.seo_briefs ?? [];
      const current = briefs.find((b) => b.id === id);
      if (!current) return { ok: false, reason: "not_found" } as const;
      if (current.revision !== expectedRevision) return { ok: false, reason: "stale" } as const;
      const next: SeoBrief = { ...current, ...patch, revision: current.revision + 1, updated_at: new Date().toISOString() };
      db.seo_briefs = briefs.map((b) => (b.id === id ? next : b));
      return { ok: true, brief: next } as const;
    });
  },
  async listCategoryKnowledgeVersions() {
    return [...(load().category_knowledge_versions ?? [])];
  },
  async listCategoryKnowledgeAiJobs(categoryId) {
    return (load().category_knowledge_ai_jobs ?? [])
      .filter((r) => r.category_id === categoryId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
  },
  async getCategoryKnowledgeAiJob(id) {
    return (load().category_knowledge_ai_jobs ?? []).find((r) => r.id === id) ?? null;
  },
  async createCategoryKnowledgeAiJob(input) {
    return mutate((db) => {
      const rows = db.category_knowledge_ai_jobs ?? [];
      if (rows.some((r) => r.idempotency_key === input.idempotency_key)) return { ok: false, reason: "duplicate_key" } as const;
      if (rows.some((r) => r.category_id === input.category_id && (r.status === "queued" || r.status === "running"))) {
        return { ok: false, reason: "active_exists" } as const;
      }
      const row: CategoryKnowledgeAiJobRow = {
        ...input, id: randomUUID(), created_at: new Date().toISOString(), started_at: null, finished_at: null,
        attempts: 0, error_code: null, usage_id: null, model: null, result: null, applied: null,
      };
      db.category_knowledge_ai_jobs = [...rows, row];
      return { ok: true, row } as const;
    });
  },
  async updateCategoryKnowledgeAiJob(id, patch, expectedStatus) {
    return mutate((db) => {
      const rows = db.category_knowledge_ai_jobs ?? [];
      const current = rows.find((r) => r.id === id);
      if (!current || current.status !== expectedStatus) return null;
      const next = { ...current, ...patch };
      db.category_knowledge_ai_jobs = rows.map((r) => (r.id === id ? next : r));
      return next;
    });
  },
  async insertCategoryKnowledgeVersion(input) {
    return mutate((db) => {
      const rows = db.category_knowledge_versions ?? [];
      const sameCat = rows.filter((r) => r.category_id === input.category_id);
      if (sameCat.some((r) => r.version === input.version)) return { ok: false, reason: "version_exists" } as const;
      if (input.state === "DRAFT" || input.state === "PENDING_REVIEW") {
        if (sameCat.some((r) => r.state === "DRAFT" || r.state === "PENDING_REVIEW")) return { ok: false, reason: "open_exists" } as const;
      }
      if (input.state === "APPROVED" && sameCat.some((r) => r.state === "APPROVED")) return { ok: false, reason: "version_exists" } as const;
      const now = new Date().toISOString();
      const row: CategoryKnowledgeVersionRow = { ...input, id: randomUUID(), created_at: now, updated_at: now };
      db.category_knowledge_versions = [...rows, row];
      return { ok: true, row } as const;
    });
  },
  async updateCategoryKnowledgeVersion(id, patch, expectedRevision) {
    return mutate((db) => {
      const rows = db.category_knowledge_versions ?? [];
      const current = rows.find((r) => r.id === id);
      if (!current) return { ok: false, reason: "not_found" } as const;
      if (current.revision !== expectedRevision) return { ok: false, reason: "stale" } as const;
      if (patch.state === "APPROVED" && rows.some((r) => r.category_id === current.category_id && r.state === "APPROVED" && r.id !== id)) {
        return { ok: false, reason: "approved_exists" } as const;
      }
      const next: CategoryKnowledgeVersionRow = { ...current, ...patch, revision: current.revision + 1, updated_at: new Date().toISOString() };
      db.category_knowledge_versions = rows.map((r) => (r.id === id ? next : r));
      return { ok: true, row: next } as const;
    });
  },
  async approveCategoryKnowledgeAtomic(input) {
    // Toàn bộ thao tác nằm trong một mutate: nếu ném lỗi giữa chừng thì không có gì được ghi xuống đĩa.
    return mutate((db) => {
      const rows = db.category_knowledge_versions ?? [];
      const target = rows.find((r) => r.id === input.id);
      if (!target) return { ok: false, reason: "not_found" } as const;
      if (target.revision !== input.expectedRevision) return { ok: false, reason: "stale" } as const;
      if (target.state !== "PENDING_REVIEW") return { ok: false, reason: "bad_state" } as const;
      if (target.content_hash !== input.expectedHash) return { ok: false, reason: "hash_mismatch" } as const;
      const active = rows.find((r) => r.category_id === target.category_id && r.state === "APPROVED") ?? null;
      if ((active?.id ?? null) !== input.expectedActiveId) return { ok: false, reason: "active_changed" } as const;
      const now = new Date().toISOString();
      const events = db.category_knowledge_events ?? [];
      let next = rows;
      if (active) {
        const old: CategoryKnowledgeVersionRow = { ...active, state: "SUPERSEDED", revision: active.revision + 1, updated_at: now, updated_by: input.actor };
        next = next.map((r) => (r.id === active.id ? old : r));
        events.push({ id: randomUUID(), category_id: target.category_id, version_id: active.id, action: "superseded", actor: input.actor, detail: { by_version_id: target.id }, created_at: now });
      }
      const approved: CategoryKnowledgeVersionRow = {
        ...target, state: "APPROVED", revision: target.revision + 1, approved_by: input.actor, approved_at: now,
        approved_hash: target.content_hash, approval_scope: input.scope, updated_by: input.actor, updated_at: now,
      };
      next = next.map((r) => (r.id === target.id ? approved : r));
      events.push({ id: randomUUID(), category_id: target.category_id, version_id: target.id, action: "approved", actor: input.actor, detail: { scope: input.scope, content_hash: target.content_hash }, created_at: now });
      db.category_knowledge_versions = next;
      db.category_knowledge_events = events;
      return { ok: true, row: approved, supersededId: active?.id ?? null } as const;
    });
  },
  async listCategoryKnowledgeEvents(categoryId) {
    return (load().category_knowledge_events ?? []).filter((e) => e.category_id === categoryId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async listSeoBriefRevisions(briefId) {
    return (load().seo_brief_revisions ?? []).filter((r) => r.brief_id === briefId).sort((a, b) => b.revision - a.revision);
  },
  async addSeoBriefRevision(input) {
    return mutate((db) => {
      const row: SeoBriefRevision = { ...input, id: randomUUID(), created_at: new Date().toISOString() };
      db.seo_brief_revisions = [...(db.seo_brief_revisions ?? []), row];
      return row;
    });
  },
  async createSeoJob(input) {
    return mutate((db) => {
      const jobs = db.seo_jobs ?? [];
      if (jobs.some((j) => j.idempotency_key === input.idempotency_key)) return { ok: false, reason: "duplicate_request" } as const;
      if (jobs.some((j) => j.topic_id === input.topic_id && (j.status === "queued" || j.status === "running"))) {
        return { ok: false, reason: "active_job" } as const;
      }
      const job: SeoJob = {
        id: randomUUID(), created_at: new Date().toISOString(), started_at: null, finished_at: null, created_by: input.created_by,
        topic_id: input.topic_id, brief_id: null, kind: input.kind, status: "queued", idempotency_key: input.idempotency_key,
        attempts: 0, error_code: null, usage_id: null,
      };
      db.seo_jobs = [...jobs, job];
      return { ok: true, job } as const;
    });
  },
  async updateSeoJob(id, patch) {
    mutate((db) => {
      db.seo_jobs = (db.seo_jobs ?? []).map((j) => (j.id === id ? { ...j, ...patch } : j));
    });
  },
  async listSeoJobs(options) {
    return (load().seo_jobs ?? []).filter((j) =>
      (!options?.topicId || j.topic_id === options.topicId) && (!options?.since || j.created_at >= options.since));
  },
  async listPostRevisions(postId, limit = 30) {
    return (load().post_revisions ?? []).filter((r) => r.post_id === postId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
  },
  async createPostRevision(input) {
    const row: PostRevision = { ...input, id: randomUUID(), created_at: new Date().toISOString() };
    mutate((db) => {
      db.post_revisions = [...(db.post_revisions ?? []), row];
    });
    return row;
  },

  /* ------------------------ hướng dẫn cho nhà cung cấp ------------------------ */
  async listSupplierGuides(options) {
    const all = load().supplier_guides ?? [];
    const filtered = options?.status ? all.filter((g) => g.status === options.status) : all;
    return [...filtered].sort((a, b) => a.topic.localeCompare(b.topic) || a.sort_order - b.sort_order || a.title.localeCompare(b.title, "vi"));
  },
  async getSupplierGuide(id) {
    return (load().supplier_guides ?? []).find((g) => g.id === id) ?? null;
  },
  async getSupplierGuideBySlug(slug, options) {
    const guide = (load().supplier_guides ?? []).find((g) => g.slug === slug) ?? null;
    if (!guide || (options?.publishedOnly && guide.status !== "published")) return null;
    return guide;
  },
  async createSupplierGuide(input) {
    const now = new Date().toISOString();
    const guide: SupplierGuide = { ...input, id: randomUUID(), created_at: now, updated_at: now };
    mutate((db) => { db.supplier_guides = [...(db.supplier_guides ?? []), guide]; });
    return guide;
  },
  async updateSupplierGuide(id, patch) {
    const current = (load().supplier_guides ?? []).find((g) => g.id === id);
    if (!current) throw new Error("Không tìm thấy bài hướng dẫn để cập nhật.");
    const updated: SupplierGuide = { ...current, ...patch, updated_at: new Date().toISOString() };
    mutate((db) => { db.supplier_guides = (db.supplier_guides ?? []).map((g) => (g.id === id ? updated : g)); });
    return updated;
  },
  async deleteSupplierGuide(id) {
    mutate((db) => { db.supplier_guides = (db.supplier_guides ?? []).filter((g) => g.id !== id); });
  },

  /* ------------------------ dịch vụ làm thêm cho người mua ------------------------ */
  async listBuyerServices(options) {
    const all = load().buyer_services ?? [];
    return all.filter((s) => !options?.visibleOnly || s.is_visible)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  },
  async createBuyerService(input) {
    const now = new Date().toISOString();
    const service: BuyerService = { ...input, id: randomUUID(), created_at: now, updated_at: now };
    mutate((db) => { db.buyer_services = [...(db.buyer_services ?? []), service]; });
    return service;
  },
  async updateBuyerService(id, input) {
    const current = (load().buyer_services ?? []).find((s) => s.id === id);
    if (!current) throw new Error("Không tìm thấy dịch vụ để cập nhật.");
    const updated: BuyerService = { ...current, ...input, updated_at: new Date().toISOString() };
    mutate((db) => { db.buyer_services = (db.buyer_services ?? []).map((s) => (s.id === id ? updated : s)); });
    return updated;
  },
  async deleteBuyerService(id) {
    mutate((db) => { db.buyer_services = (db.buyer_services ?? []).filter((s) => s.id !== id); });
  },

  /* ----------------------- RFQ FOUNDATION --------------------------------- */
  async listCategories(options?: { publishedOnly?: boolean }): Promise<Category[]> {
    const db = load();
    const ready = (db as unknown as { __catReady?: Set<string> }).__catReady ?? new Set<string>();
    const decorate = (c: Category): Category => ({ ...c, public_page_ready: ready.has(c.slug.toLowerCase()) });
    let all = (db.categories ?? []).map(decorate);
    if (options?.publishedOnly) all = all.filter((c) => c.is_published);
    return all;
  },
  async getCategory(id) {
    const db = load();
    const ready = (db as unknown as { __catReady?: Set<string> }).__catReady ?? new Set<string>();
    const row = (db.categories ?? []).find((c) => c.id === id) ?? null;
    return row ? { ...row, public_page_ready: ready.has(row.slug.toLowerCase()) } : null;
  },
  async getCategoryBySlug(slug) {
    const db = load();
    const ready = (db as unknown as { __catReady?: Set<string> }).__catReady ?? new Set<string>();
    const row = (db.categories ?? []).find((c) => c.slug === slug) ?? null;
    return row ? { ...row, public_page_ready: ready.has(row.slug.toLowerCase()) } : null;
  },
  async createCategory(input) {
    const now = new Date().toISOString();
    const patch = cleanPatch(input);
    const cat: Category = {
      id: randomUUID(),
      slug: "",
      parent_id: null,
      name_i18n: {},
      intro_i18n: {},
      h1_i18n: null,
      body_i18n: null,
      faq_i18n: [],
      spec_columns: [],
      spec_rows: [],
      buying_facts: [],
      filters: [],
      seo_title_i18n: {},
      seo_desc_i18n: {},
      hero_image: null,
      hero_alt_i18n: null,
      homepage_kicker_i18n: null,
      active_on_homepage: false,
      public_page_ready: false,
      seo_indexable: false,
      status: "draft",
      previous_slugs: [],
      created_by: null,
      updated_by: null,
      is_published: false,
      sort_order: 0,
      created_at: now,
      updated_at: now,
      ...patch,
    };
    mutate((db) => {
      db.categories = [...(db.categories ?? []), cat];
    });
    return cat;
  },
  async updateCategory(id, patch) {
    return mutate((db) => {
      const row = (db.categories ?? []).find((c) => c.id === id);
      if (!row) throw new Error("Category not found");
      const cleaned = cleanPatch({ ...patch, updated_at: new Date().toISOString() });
      // Slug thay đổi → gom vào previous_slugs để middleware tự 301.
      if (typeof cleaned.slug === "string" && cleaned.slug && cleaned.slug !== row.slug) {
        if (row.slug && !row.previous_slugs?.includes(row.slug)) {
          row.previous_slugs = [...(row.previous_slugs ?? []), row.slug];
        }
      }
      // status -> is_published sync
      if (cleaned.status) cleaned.is_published = cleaned.status === "published";
      Object.assign(row, cleaned);
      return row;
    });
  },
  async followCategorySlug(oldSlug, newSlug) {
    if (!oldSlug || !newSlug || oldSlug === newSlug) return 0;
    return mutate((db) => {
      let moved = 0;
      for (const product of db.products) {
        let touched = false;
        if (product.category === oldSlug) { product.category = newSlug; touched = true; }
        if (product.reviewed_category_slug === oldSlug) { product.reviewed_category_slug = newSlug; touched = true; }
        if (product.supplier_category_proposal === oldSlug) { product.supplier_category_proposal = newSlug; touched = true; }
        if (touched) moved += 1;
      }
      return moved;
    });
  },
  async deleteCategory(id) {
    return mutate((db) => {
      db.categories = (db.categories ?? []).filter((c) => c.id !== id);
    });
  },

  async setSupplierCategories(supplierId, categoryIds, primaryId) {
    mutate((db) => {
      db.supplier_categories = (db.supplier_categories ?? []).filter((sc) => sc.supplier_id !== supplierId);
      for (const cid of categoryIds) {
        db.supplier_categories.push({
          supplier_id: supplierId,
          category_id: cid,
          is_primary: primaryId ? cid === primaryId : cid === categoryIds[0],
          created_at: new Date().toISOString(),
        });
      }
    });
  },
  async listSupplierCategories(supplierId) {
    return (load().supplier_categories ?? []).filter((sc) => sc.supplier_id === supplierId);
  },
  // --- Ngành NCC tự khai (yêu cầu mở danh mục) ---
  async upsertSupplierCategoryRequests(supplierId, requests) {
    if (!requests.length) return [];
    return mutate((db) => {
      const now = new Date().toISOString();
      const rows: SupplierCategoryRequest[] = [];
      for (const request of requests) {
        let row = db.supplier_category_requests.find((item) => item.supplier_id === supplierId &&
          item.normalized === request.normalized && item.status === "pending");
        if (!row) {
          row = {
            id: randomUUID(), supplier_id: supplierId, label: request.label, normalized: request.normalized,
            status: "pending", category_slug: null, note: null, decided_by: null, decided_at: null,
            created_at: now, updated_at: now,
          };
          db.supplier_category_requests.push(row);
        }
        rows.push(row);
      }
      return rows;
    });
  },
  async listSupplierCategoryRequests(supplierId) {
    return load().supplier_category_requests
      .filter((row) => row.supplier_id === supplierId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async listPendingSupplierCategoryRequests() {
    return load().supplier_category_requests
      .filter((row) => row.status === "pending")
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  },
  async decideSupplierCategoryRequest({ id, status, categorySlug, note, decidedBy }) {
    return mutate((db) => {
      const row = db.supplier_category_requests.find((item) => item.id === id && item.status === "pending");
      if (!row) return null;
      row.status = status;
      row.category_slug = status === "opened" ? categorySlug : null;
      row.note = note ?? null;
      row.decided_by = decidedBy;
      row.decided_at = new Date().toISOString();
      row.updated_at = row.decided_at;
      return row;
    });
  },

  async listCertificates(supplierId) {
    return (load().certificates ?? []).filter((c) => c.supplier_id === supplierId);
  },
  async listCertificatesForSuppliers(supplierIds) {
    const ids = new Set(supplierIds);
    return (load().certificates ?? []).filter((c) => ids.has(c.supplier_id));
  },
  async getCertificate(id) {
    return (load().certificates ?? []).find((c) => c.id === id) ?? null;
  },
  async createCertificate(input) {
    const now = new Date().toISOString();
    const row = {
      id: randomUUID(),
      supplier_id: "",
      name: "",
      issuer: null,
      number: null,
      valid_until: null,
      file_media_id: null,
      check_status: "on_file" as const,
      holder_name: null, holder_match: null, ai_scanned_at: null, ai_summary: null, ai_confidence: null,
      ai_category_suggestions: [],
      source: "manual" as const, checklist_key: null, certificate_scheme: null,
      verification_id: null, staff_hidden: false, expiry_notified: {},
      scope_text: null, requested_product_ids: [], approved_product_ids: [],
      review_status: "unreviewed" as const, review_note: null, publicly_visible: false,
      checked_at: null,
      checked_by: null,
      notes: null,
      created_at: now,
      updated_at: now,
      ...cleanPatch(input),
    } as Certificate;
    mutate((db) => {
      db.certificates = [...(db.certificates ?? []), row];
    });
    return row;
  },
  async updateCertificate(id, patch) {
    return mutate((db) => {
      const row = (db.certificates ?? []).find((c) => c.id === id);
      if (!row) throw new Error("Certificate not found");
      Object.assign(row, cleanPatch({ ...patch, updated_at: new Date().toISOString() }));
      return row;
    });
  },
  async deleteCertificate(id) {
    mutate((db) => {
      db.certificates = (db.certificates ?? []).filter((c) => c.id !== id);
      db.certificate_scopes = (db.certificate_scopes ?? []).filter((row) => row.certificate_id !== id);
      db.product_certificate_optouts = (db.product_certificate_optouts ?? []).filter((row) => row.certificate_id !== id);
    });
  },

  async listCertificateScopes(certificateIds) {
    const ids = new Set(certificateIds);
    return (load().certificate_scopes ?? []).filter((row) => ids.has(row.certificate_id));
  },
  async createCertificateScope(input) {
    const row = {
      id: randomUUID(),
      certificate_id: "",
      category_id: null,
      product_id: null,
      verified_by: null,
      verified_at: null,
      created_at: new Date().toISOString(),
      ...cleanPatch(input),
    } as CertificateScope;
    mutate((db) => {
      db.certificate_scopes = [...(db.certificate_scopes ?? []), row];
    });
    return row;
  },
  async deleteCertificateScope(id) {
    mutate((db) => {
      db.certificate_scopes = (db.certificate_scopes ?? []).filter((row) => row.id !== id);
    });
  },
  async listCertificateOptouts(supplierId) {
    return (load().product_certificate_optouts ?? []).filter((row) => row.supplier_id === supplierId);
  },
  async listCertificateOptoutsForSuppliers(supplierIds) {
    const ids = new Set(supplierIds);
    return (load().product_certificate_optouts ?? []).filter((row) => ids.has(row.supplier_id));
  },
  async setCertificateOptout(supplierId, productId, certificateId, on) {
    mutate((db) => {
      const rest = (db.product_certificate_optouts ?? []).filter(
        (row) => !(row.product_id === productId && row.certificate_id === certificateId),
      );
      db.product_certificate_optouts = on
        ? [...rest, {
            id: randomUUID(),
            supplier_id: supplierId,
            product_id: productId,
            certificate_id: certificateId,
            created_at: new Date().toISOString(),
          }]
        : rest;
    });
  },

  async listVerifications(supplierId) {
    const all = load().verifications ?? [];
    return supplierId ? all.filter((v) => v.supplier_id === supplierId) : [...all];
  },
  async listVerificationsForSuppliers(supplierIds) {
    const ids = new Set(supplierIds);
    return (load().verifications ?? []).filter((v) => ids.has(v.supplier_id));
  },
  async createVerification(input) {
    const now = new Date().toISOString();
    const row = {
      id: randomUUID(),
      supplier_id: "",
      target_level: 1,
      status: "scheduled" as const,
      inspector_id: null,
      visit_date: null,
      visit_lat: null,
      visit_lng: null,
      visit_address: null,
      shipment_ref: null,
      shipped_on: null,
      shipment_destination: null,
      checklist: {},
      checklist_notes: {},
      tax_number: null,
      bank_account_number: null,
      return_reason: null,
      public_summary_i18n: {},
      public_summary_published_at: null,
      public_summary_published_by: null,
      internal_notes: null,
      approved_by: null,
      approved_at: null,
      created_at: now,
      updated_at: now,
      ...cleanPatch(input),
    } as Verification;
    mutate((db) => {
      const supplier = db.suppliers.find((s) => s.id === row.supplier_id);
      if (row.target_level === 2 && !l2ScopeMatchesSupplier(row, supplier?.supplier_type)) throw new Error("L2_SCOPE_TYPE_MISMATCH");
      if (isPartnerL2(row) && row.status === "approved") throw new Error("L2_PARTNER_APPROVAL_REQUIRES_REVIEW");
      if (row.target_level === 2 && ["scheduled", "in_progress"].includes(row.status) && !row.review_method) throw new Error("L2_REVIEW_METHOD_REQUIRED");
      db.verifications = [...(db.verifications ?? []), row];
    });
    return row;
  },
  async updateVerification(id, patch) {
    return mutate((db) => {
      const row = (db.verifications ?? []).find((v) => v.id === id);
      if (!row) throw new Error("Verification not found");
      if ((patch.supplier_id !== undefined && patch.supplier_id !== row.supplier_id) ||
          (patch.target_level !== undefined && patch.target_level !== row.target_level) ||
          (patch.l2_scope !== undefined && patch.l2_scope !== (row.l2_scope ?? null))) throw new Error("VERIFICATION_SCOPE_IMMUTABLE");
      if (row.status === "approved" && row.review_method && (["review_method", "call_started_at", "call_ended_at", "inspector_name",
        "supplier_participants", "observed_scale", "report_code", "public_photo_ids", "public_photos_confirmed_at", "checklist"] as const)
        .some((key) => key in patch && JSON.stringify(patch[key]) !== JSON.stringify(row[key]))) throw new Error("L2_CALL_REVIEW_LOCKED");
      if (row.target_level === 2 && patch.status === "approved" && row.status !== "approved" && (patch.review_method ?? row.review_method)) {
        const next = { ...row, ...patch };
        if (!next.inspector_name?.trim() || !next.call_started_at || !next.report_code?.trim()) throw new Error("L2_CALL_DETAILS_REQUIRED");
        if (!next.public_photos_confirmed_at) throw new Error("L2_PUBLIC_PHOTOS_CONFIRM_REQUIRED");
        const ids = new Set(next.public_photo_ids ?? []);
        if ((db.media ?? []).filter((m) => ids.has(m.id) && m.owner_type === "verification" && m.verification_id === row.id && m.kind === "image" && m.storage_path).length < 2) throw new Error("L2_PUBLIC_PHOTOS_REQUIRED");
      }
      if (row.target_level === 2 && patch.status === "approved" && row.status !== "approved") {
        const supplier = db.suppliers.find((s) => s.id === row.supplier_id);
        if (!l2ScopeMatchesSupplier(row, supplier?.supplier_type)) throw new Error("L2_SCOPE_TYPE_MISMATCH");
        if (isPartnerL2(row)) {
          const checklist = patch.checklist ?? row.checklist;
          if (checklist.partner_identity_confirmed !== true || checklist.partner_scope_confirmed !== true) throw new Error("L2_PARTNER_SCOPE_CONFIRM_REQUIRED");
          // Tên nhà máy đối tác là căn cứ đối chiếu giấy chứng nhận; không duyệt khi còn trống.
          if (!(patch.partner_factory_name ?? row.partner_factory_name ?? "").trim()) throw new Error("L2_PARTNER_NAME_REQUIRED");
          if (!(db.media ?? []).some((m) => m.verification_id === row.id && m.supplier_id === row.supplier_id && m.owner_type === "verification" && m.checklist_key === "partner_factory_contract" && m.audience === "internal" && m.status === "checked" && m.storage_path && ["image", "document"].includes(m.kind))) throw new Error("L2_PARTNER_CONTRACT_CHECK_REQUIRED");
        }
      }
      Object.assign(row, cleanPatch({ ...patch, updated_at: new Date().toISOString() }));
      // Tính lại verification_level cho NCC liên quan
      const related = db.verifications.filter((v) => v.supplier_id === row.supplier_id && v.status === "approved");
      const lvl = related.reduce((m, v) => Math.max(m, v.target_level as number), 0);
      const sup = db.suppliers.find((s) => s.id === row.supplier_id);
      if (sup) {
        sup.verification_level = lvl;
        if (lvl > 0 && !sup.verified_at) sup.verified_at = new Date().toISOString();
      }
      return row;
    });
  },
  async getVerification(id) {
    return (load().verifications ?? []).find((v) => v.id === id) ?? null;
  },
  async getVerificationByReportCode(code) {
    return (load().verifications ?? []).find((v) => v.report_code === code && v.status === "approved") ?? null;
  },

  async putSourcingFile(key, bytes) {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid sourcing file key");
    const dest = path.join(process.cwd(), "data", "sourcing-files", key);
    fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, bytes, { flag: "wx" });
  },
  async getSourcingFile(key) {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid sourcing file key");
    return new Uint8Array(fs.readFileSync(path.join(process.cwd(), "data", "sourcing-files", key)));
  },
  async deleteSourcingFile(key) {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid sourcing file key");
    fs.rmSync(path.join(process.cwd(), "data", "sourcing-files", key), { force: true });
  },
  async putRfqFile(key, bytes) {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid RFQ file key");
    const dest = path.join(process.cwd(), "data", "rfq-buyer-files", key);
    fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, bytes, { flag: "wx" });
  },
  async getRfqFile(key) {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid RFQ file key");
    return new Uint8Array(fs.readFileSync(path.join(process.cwd(), "data", "rfq-buyer-files", key)));
  },
  async deleteRfqFile(key) {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid RFQ file key");
    fs.rmSync(path.join(process.cwd(), "data", "rfq-buyer-files", key), { force: true });
  },
  async countPendingRfqs() {
    return load().rfqs.filter((rfq) => ["new", "needs_review", "in_progress", "matching"].includes(rfq.status)).length;
  },
  async listPendingRfqRouting() {
    return load().rfqs.filter((rfq) => ["new", "needs_review", "in_progress", "matching"].includes(rfq.status))
      .map(({ id, status, source_page, specs, preferred_supplier_ids, source_product_id }) =>
        ({ id, status, source_page, specs, preferred_supplier_ids, source_product_id }));
  },
  async listRfqs(options) {
    let rows = [...(load().rfqs ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (options?.status) rows = rows.filter((r) => r.status === options.status);
    if (options?.buyerId !== undefined) rows = rows.filter((r) => r.buyer_id === options.buyerId);
    if (options?.assignedTo !== undefined) {
      rows = rows.filter((r) => r.assigned_to === options.assignedTo);
    }
    if (options?.codePrefix) rows = rows.filter((r) => r.code.startsWith(options.codePrefix!));
    return rows;
  },
  async listRetryableDirectRfqs() {
    return (load().rfqs ?? []).filter((r) => r.specs?.direct_delivery_version === "portal_direct_v2" &&
      ["new", "matching", "quoted"].includes(r.status) && r.spam_score < 40);
  },
  async getRfq(id) {
    return (load().rfqs ?? []).find((r) => r.id === id) ?? null;
  },
  async getRfqByToken(token) {
    return (load().rfqs ?? []).find((r) => r.access_token === token) ?? null;
  },
  async getRfqByCode(code) {
    return (load().rfqs ?? []).find((r) => r.code === code) ?? null;
  },
  async createRfq(input) {
    const now = new Date().toISOString();
    const row = {
      id: randomUUID(),
      code: "",
      buyer_id: "",
      category_id: null,
      product_text: "",
      specs: {},
      quantity: null,
      unit: null,
      frequency: null,
      destination_country: null,
      incoterm: null,
      needed_by: null,
      target_price: null,
      target_price_currency: "USD",
      wants_samples: false,
      wants_inspection: false,
      wants_video_call: false,
      preferred_supplier_ids: [],
      source_page: null,
      utm: {},
      referrer: null,
      spam_score: 0,
      spam_flags: [],
      status: "new" as const,
      assigned_to: null,
      first_response_at: null,
      lost_reason: null,
      closed_reason: null,
      access_token: randomUUID(),
      created_at: now,
      updated_at: now,
      ...cleanPatch(input),
    } as unknown as Rfq;
    mutate((db) => {
      db.rfqs = [...(db.rfqs ?? []), row];
    });
    return row;
  },
  async updateRfq(id, patch) {
    return mutate((db) => {
      const row = (db.rfqs ?? []).find((r) => r.id === id);
      if (!row) throw new Error("RFQ not found");
      // Ép buộc lost_reason khi chuyển sang lost.
      const next = { ...row, ...cleanPatch({ ...patch, updated_at: new Date().toISOString() }) } as typeof row;
      if (next.status === "lost" && !(next.lost_reason && String(next.lost_reason).trim())) {
        throw new Error("Bắt buộc chọn lý do thất bại (lost_reason) khi đóng RFQ là lost.");
      }
      Object.assign(row, next);
      return row;
    });
  },

  async getRfqBoardPost(id) {
    return (load().rfq_board_posts ?? []).find((p) => p.id === id) ?? null;
  },
  async getRfqBoardPostByRfq(rfqId) {
    return (load().rfq_board_posts ?? []).find((p) => p.rfq_id === rfqId) ?? null;
  },
  async listRfqBoardPosts(options = {}) {
    return (load().rfq_board_posts ?? [])
      .filter((p) => (!options.status || p.status === options.status) &&
        (!options.publishedSince || (p.published_at ?? "") >= options.publishedSince))
      .sort((a, b) => (b.published_at ?? b.created_at).localeCompare(a.published_at ?? a.created_at));
  },
  async saveRfqBoardPost(rfqId, patch) {
    const { id: _id, rfq_id: _rfq, created_at: _created, ...rest } = patch;
    void _id; void _rfq; void _created;
    return mutate((db) => {
      const posts = db.rfq_board_posts ?? [];
      const now = new Date().toISOString();
      const existing = posts.find((p) => p.rfq_id === rfqId);
      const row: RfqBoardPost = existing
        ? { ...existing, ...cleanPatch(rest), updated_at: now }
        : {
            id: randomUUID(), rfq_id: rfqId, status: "draft", buyer_label: "", title: "", description: "",
            category_slug: null, quantity_label: null, destination_country: null, incoterm: null, shipment_month: null,
            target_price_label: null, certifications: null, frequency: null, destination_port: null, clarification: null, published_at: null,
            expires_at: null, reviewed_by: null, created_at: now, updated_at: now, ...cleanPatch(rest),
          } as RfqBoardPost;
      db.rfq_board_posts = [...posts.filter((p) => p.rfq_id !== rfqId), row];
      return row;
    });
  },
  async listSupplierBoardFollows(supplierId) {
    return (load().supplier_board_follows ?? []).filter((f) => f.supplier_id === supplierId);
  },
  async setSupplierBoardFollow(supplierId, categorySlug, enabled) {
    mutate((db) => {
      const rows = (db.supplier_board_follows ?? []).filter((f) => !(f.supplier_id === supplierId && f.category_slug === categorySlug));
      db.supplier_board_follows = [...rows, { supplier_id: supplierId, category_slug: categorySlug, enabled, updated_at: new Date().toISOString() }];
    });
  },
  async setSupplierRfqInstantAlertsOff(supplierId, off) {
    mutate((db) => {
      db.suppliers = (db.suppliers ?? []).map((s) => (s.id === supplierId ? { ...s, rfq_instant_alerts_off: off } : s));
    });
  },
  async claimRfqBoardDigest(supplierId, day, postIds) {
    return mutate((db) => {
      const rows = db.rfq_board_digests ?? [];
      if (rows.some((d) => d.supplier_id === supplierId && d.digest_date === day)) return false;
      db.rfq_board_digests = [...rows, { supplier_id: supplierId, digest_date: day, post_ids: postIds, status: "claimed" }];
      return true;
    });
  },
  async finishRfqBoardDigest(supplierId, day, status) {
    mutate((db) => {
      db.rfq_board_digests = (db.rfq_board_digests ?? []).map((d) => d.supplier_id === supplierId && d.digest_date === day ? { ...d, status } : d);
    });
  },
  async listRfqAttachments(rfqId) {
    return (load().rfq_attachments ?? []).filter((a) => a.rfq_id === rfqId);
  },
  async createRfqAttachment(input) {
    const row = {
      id: randomUUID(),
      rfq_id: "",
      bucket: "rfq-attachments",
      storage_path: "",
      file_name: "",
      mime_type: "application/octet-stream",
      size_bytes: 0,
      uploaded_by: null,
      created_at: new Date().toISOString(),
      ...cleanPatch(input),
    } as RfqAttachment;
    mutate((db) => {
      db.rfq_attachments = [...(db.rfq_attachments ?? []), row];
    });
    return row;
  },
  async deleteRfqAttachment(id) {
    mutate((db) => {
      db.rfq_attachments = (db.rfq_attachments ?? []).filter((a) => a.id !== id);
    });
  },

  async listBuyerRfqOutreach(buyerIds) {
    if (!buyerIds.length) return [];
    const db = load();
    const visible = new Set(buyerIds);
    const rfqs = new Map((db.rfqs ?? []).filter((r) => visible.has(r.buyer_id)).map((r) => [r.id, r]));
    const suppliers = new Map(db.suppliers.map((s) => [s.id, s]));
    const rows: BuyerRfqOutreach[] = [];
    for (const match of db.rfq_matches ?? []) {
      if (match.status === "proposed" || !match.sent_to_supplier_at) continue;
      const rfq = rfqs.get(match.rfq_id);
      const supplier = suppliers.get(match.supplier_id);
      if (!rfq || !supplier || !match.sent_to_supplier_at) continue;
      rows.push({
        buyer_id: rfq.buyer_id,
        rfq_id: rfq.id,
        rfq_code: rfq.code,
        supplier_id: supplier.id,
        supplier_name: supplier.name,
        status: match.status,
        sent_to_supplier_at: match.sent_to_supplier_at,
      });
    }
    return rows.sort((a, b) => Date.parse(b.sent_to_supplier_at) - Date.parse(a.sent_to_supplier_at));
  },
  async listRfqMatches(rfqId) {
    return (load().rfq_matches ?? []).filter((m) => m.rfq_id === rfqId);
  },
  async listRfqMatchesBySupplier(supplierId) {
    return (load().rfq_matches ?? [])
      .filter((m) => m.supplier_id === supplierId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async listSupplierRfqInvitations(supplierId) {
    const db = load();
    const rfqs = new Map(db.rfqs.map((r) => [r.id, r]));
    return db.rfq_matches.filter((m) => m.supplier_id === supplierId && m.sent_to_supplier_at && m.status !== "proposed")
      .map((m) => {
        const r = rfqs.get(m.rfq_id);
        if (!r) return null;
        const specs = r.specs ?? {};
        // Mirror the production SQL projection: no full RFQ, access token or internal notes.
        return {
          id: m.id, rfq_id: m.rfq_id, supplier_id: m.supplier_id, status: m.status,
          sent_to_supplier_at: m.sent_to_supplier_at, response_due_at: m.response_due_at,
          supplier_replied_at: m.supplier_replied_at, quote_price: m.quote_price,
          quote_currency: m.quote_currency, quote_unit: m.quote_unit,
          quote_incoterm: m.quote_incoterm, quote_lead_time_days: m.quote_lead_time_days,
          quote_valid_until: m.quote_valid_until, sent_to_buyer_at: m.sent_to_buyer_at,
          quote_buyer_note: m.quote_buyer_note ?? null, quote_terms: m.quote_terms ?? {}, buyer_last_read_at: m.buyer_last_read_at ?? null,
          supplier_last_read_at: m.supplier_last_read_at ?? null, last_thread_message_at: m.last_thread_message_at ?? null,
          last_thread_sender: m.last_thread_sender ?? null,
          last_buyer_message_at: m.last_buyer_message_at ?? null,
          last_supplier_message_at: m.last_supplier_message_at ?? null,
          slot_claimed_at: m.slot_claimed_at ?? null, slot_released_at: m.slot_released_at ?? null,
          slot_release_reason: m.slot_release_reason ?? null, supplier_follows_buyer_at: m.supplier_follows_buyer_at ?? null,
          created_at: m.created_at, updated_at: m.updated_at,
          rfq: {
          code: r.code, product_text: r.product_text, quantity: r.quantity, unit: r.unit,
          frequency: r.frequency, destination_country: r.destination_country, incoterm: r.incoterm,
          needed_by: r.needed_by, target_price: r.target_price, target_price_currency: r.target_price_currency,
          wants_samples: r.wants_samples, wants_inspection: r.wants_inspection,
          wants_video_call: r.wants_video_call, source_product_id: r.source_product_id,
          source_page: r.source_page, status: r.status, preferred_supplier_ids: r.preferred_supplier_ids,
          grade: specs.grade, packaging: specs.packaging, certifications: specs.certifications,
          destination_port: specs.destination_port, shipment_month: specs.shipment_month,
          shipping_method: specs.shipping_method, payment_terms: specs.payment_terms, target_price_unit: specs.target_price_unit,
          ai_filled: (specs.ai_extract as { filled?: unknown } | undefined)?.filled,
          share_target_price: specs.share_target_price,
          buyer_contact: specs.buyer_contact,
          buyer_contact_policy_version: specs.buyer_contact_policy_version,
          buyer_contact_consent_at: specs.buyer_contact_consent_at,
          buyer_contact_consent_source: specs.buyer_contact_consent_source,
          buyer_company_checked_at: (specs.buyer_company_checked as { at?: unknown } | undefined)?.at ?? null,
          buyer_contact_supplier_ids: specs.buyer_contact_supplier_ids,
          buyer_contact_shares: specs.buyer_contact_shares,
          },
        };
      }).filter((m): m is NonNullable<typeof m> => !!m)
      .sort((a, b) => b.sent_to_supplier_at!.localeCompare(a.sent_to_supplier_at!));
  },
  async listSupplierNoticeReads(supplierId) {
    return (load().supplier_portal_notice_reads ?? []).filter((r) => r.supplier_id === supplierId);
  },
  async markSupplierNoticeRead(supplierId, noticeKey) {
    mutate((db) => {
      db.supplier_portal_notice_reads ??= [];
      if (!db.supplier_portal_notice_reads.some((r) => r.supplier_id === supplierId && r.notice_key === noticeKey))
        db.supplier_portal_notice_reads.push({ supplier_id: supplierId, notice_key: noticeKey, read_at: new Date().toISOString() });
    });
  },
  async getRfqMatch(id) {
    return (load().rfq_matches ?? []).find((m) => m.id === id) ?? null;
  },
  async claimRfqQuoteSlot(rfqId, supplierId, monthlyLimit) {
    return mutate((db) => {
      const now = new Date();
      const rfq = db.rfqs.find((r) => r.id === rfqId);
      const post = (db.rfq_board_posts ?? []).find((p) => p.rfq_id === rfqId);
      const accepting = !!rfq && isOpenPolicyRfq(rfq) && !awaitingBuyerConfirm(rfq) && post?.status === "published" && !!post.expires_at && Date.parse(post.expires_at) > now.getTime();
      if (!rfq || !db.suppliers.some((s) => s.id === supplierId)) return { status: "not_open" as const };
      const matches = (db.rfq_matches ?? []).filter((m) => m.rfq_id === rfqId);
      const decision = slotClaimDecision({ rfq, accepting, matches, supplierId, now, monthlyLimit,
        usedThisMonth: slotClaimsThisMonth(db.rfq_matches ?? [], supplierId, now) });
      if (!decision.ok) return { status: decision.error };
      const stamp = now.toISOString();
      const row = {
        id: randomUUID(), rfq_id: rfqId, supplier_id: supplierId, status: "sent_to_supplier" as const,
        sent_to_supplier_at: stamp, slot_claimed_at: stamp, response_due_at: null, supplier_replied_at: null,
        quote_price: null, quote_currency: "USD", quote_unit: null, quote_incoterm: null, quote_lead_time_days: null,
        quote_valid_until: null, quote_file_id: null, quote_buyer_note: null, sent_to_buyer_at: null, internal_note: null,
        created_at: stamp, updated_at: stamp,
      };
      db.rfq_matches = [...(db.rfq_matches ?? []), row];
      return { status: "ok" as const, matchId: row.id };
    });
  },
  async releaseExpiredRfqSlots(nowIso) {
    return mutate((db) => {
      const now = new Date(nowIso);
      const released: RfqMatch[] = [];
      for (const match of db.rfq_matches ?? []) {
        if (!slotExpired(match, now)) continue;
        Object.assign(match, slotReleasePatch(match, "expired", now), { updated_at: nowIso });
        released.push({ ...match });
      }
      return released;
    });
  },
  async listHeldRfqSlotsDueBefore(dueBeforeIso) {
    const before = Date.parse(dueBeforeIso);
    return (load().rfq_matches ?? []).filter((m) => m.status === "sent_to_supplier" && !!m.slot_claimed_at &&
      !m.slot_released_at && Date.parse(m.response_due_at ?? "") <= before)
      .sort((a, b) => (a.response_due_at ?? "").localeCompare(b.response_due_at ?? "")).map((m) => ({ ...m }));
  },
  async listSupplierSlotClaims(supplierId, sinceIso) {
    return (load().rfq_matches ?? []).filter((m) => m.supplier_id === supplierId && !!m.slot_claimed_at && m.slot_claimed_at >= sinceIso)
      .map(({ id, rfq_id, supplier_id, slot_claimed_at, slot_refunded_at }) => ({ id, rfq_id, supplier_id, slot_claimed_at, slot_refunded_at }));
  },
  async createRfqMatch(input) {
    const now = new Date().toISOString();
    const row = {
      id: randomUUID(),
      rfq_id: "",
      supplier_id: "",
      status: "proposed" as const,
      sent_to_supplier_at: null,
      response_due_at: null,
      supplier_replied_at: null,
      quote_price: null,
      quote_currency: "USD",
      quote_unit: null,
      quote_incoterm: null,
      quote_lead_time_days: null,
      quote_valid_until: null,
      quote_file_id: null,
      quote_buyer_note: null,
      sent_to_buyer_at: null,
      buyer_last_read_at: null,
      supplier_last_read_at: null,
      last_thread_message_at: null,
      last_thread_sender: null,
      last_buyer_message_at: null,
      last_supplier_message_at: null,
      internal_note: null,
      created_at: now,
      updated_at: now,
      ...cleanPatch(input),
    } as unknown as RfqMatch;
    mutate((db) => {
      db.rfq_matches = [...(db.rfq_matches ?? []), row];
    });
    return row;
  },
  async updateRfqMatch(id, patch) {
    return mutate((db) => {
      const row = (db.rfq_matches ?? []).find((m) => m.id === id);
      if (!row) throw new Error("RFQ match not found");
      Object.assign(row, cleanPatch({ ...patch, updated_at: nextRfqMatchUpdatedAt(row.updated_at) }));
      return row;
    });
  },
  async updateRfqMatchIfState(id, supplierId, expectedStatus, expectedUpdatedAt, patch) {
    return mutate((db) => {
      const row = db.rfq_matches.find((m) => m.id === id && m.supplier_id === supplierId && !!m.sent_to_supplier_at &&
        m.status === expectedStatus && m.updated_at === expectedUpdatedAt);
      const request = row && db.rfqs.find((r) => r.id === row.rfq_id);
      if (!row || !request || ["won", "lost", "spam"].includes(request.status)) return null;
      Object.assign(row, cleanPatch({ ...patch, updated_at: nextRfqMatchUpdatedAt(row.updated_at) }));
      return row;
    });
  },
  async deleteRfqMatch(id) {
    mutate((db) => {
      db.rfq_matches = (db.rfq_matches ?? []).filter((m) => m.id !== id);
    });
  },
  async publishRfqQuotes(rfqId, matchIds, expectedUpdatedAt) {
    return mutate((db) => {
      if (matchIds.length > 100) throw new Error("Too many RFQ matches");
      const rfq = db.rfqs.find((r) => r.id === rfqId);
      if (!rfq || ["won", "lost", "spam"].includes(rfq.status) || rfqChannel(rfq) === "question") throw new Error("RFQ not open for publication");
      const published: RfqQuoteVersion[] = [];
      for (const id of [...new Set(matchIds)].sort()) {
        const m = db.rfq_matches.find((row) => row.id === id && row.rfq_id === rfqId);
        if (!m || m.status !== "quoted" || !m.sent_to_supplier_at || !(m.quote_price! > 0) ||
            !expectedUpdatedAt || !expectedUpdatedAt[id] || m.updated_at !== expectedUpdatedAt[id]) continue;
        const stamp = new Date().toISOString();
        const row: RfqQuoteVersion = {
          id: randomUUID(), match_id: m.id,
          version: Math.max(0, ...(db.rfq_quote_versions ?? []).filter((v) => v.match_id === m.id).map((v) => v.version)) + 1,
          quote_price: m.quote_price!, quote_currency: m.quote_currency ?? "USD", quote_unit: m.quote_unit ?? "unit",
          quote_incoterm: m.quote_incoterm, quote_lead_time_days: m.quote_lead_time_days,
          quote_valid_until: m.quote_valid_until, buyer_note: m.quote_buyer_note ?? null, quote_terms: m.quote_terms ?? {}, published_at: stamp,
        };
        db.rfq_quote_versions = [...(db.rfq_quote_versions ?? []), row];
        Object.assign(m, { status: "presented_to_buyer", sent_to_buyer_at: stamp,
          updated_at: nextRfqMatchUpdatedAt(m.updated_at) });
        const alert: RfqPortalAlert = { id: randomUUID(), match_id: m.id, version_id: row.id, message_id: null,
          recipient: "buyer", event_at: stamp, not_before: stamp, status: "pending", attempts: 0,
          claimed_at: null, sent_at: null, last_error: null, created_at: stamp };
        db.rfq_portal_alerts = [...(db.rfq_portal_alerts ?? []), alert];
        published.push(row);
      }
      if (published.length) {
        rfq.status = "quoted";
        rfq.first_response_at ??= new Date().toISOString();
        rfq.updated_at = new Date().toISOString();
      }
      return published;
    });
  },
  async listRfqQuoteVersions(matchIds) {
    const ids = new Set(matchIds);
    return (load().rfq_quote_versions ?? []).filter((v) => ids.has(v.match_id))
      .sort((a, b) => a.match_id.localeCompare(b.match_id) || a.version - b.version);
  },
  async listRfqThreadMessages(matchId) {
    return (load().rfq_thread_messages ?? []).filter((m) => m.match_id === matchId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  },
  async addRfqThreadMessage(input) {
    return mutate((db) => {
      const m = db.rfq_matches.find((row) => row.id === input.match_id);
      const rfq = m && db.rfqs.find((r) => r.id === m.rfq_id);
      if (!m || !rfq || !m.sent_to_supplier_at || ["proposed", "declined", "not_selected"].includes(m.status) ||
          ["won", "lost", "spam"].includes(rfq.status) || rfqChannel(rfq) === "question" ||
          rfqChannel(rfq) === "sourcing") throw new Error("RFQ thread is not available");
      if (!rfqBuyerContact(rfq, m.supplier_id)) throw new Error("RFQ contact consent missing");
      const body = input.body.trim();
      if (!body || body.length > 2000) throw new Error("Invalid RFQ message");
      const stamp = new Date().toISOString();
      if ((db.rfq_thread_messages ?? []).filter((entry) => entry.match_id === m.id && entry.sender === input.sender &&
          Date.parse(entry.created_at) > Date.parse(stamp) - 10 * 60_000).length >= 12) throw new Error("RFQ thread rate limited");
      const row: RfqThreadMessage = { ...input, id: randomUUID(), body, created_at: stamp };
      db.rfq_thread_messages = [...(db.rfq_thread_messages ?? []), row];
      Object.assign(m, { last_thread_message_at: stamp, last_thread_sender: input.sender,
        [input.sender === "buyer" ? "last_buyer_message_at" : "last_supplier_message_at"]: stamp,
        updated_at: nextRfqMatchUpdatedAt(m.updated_at) });
      const alert: RfqPortalAlert = { id: randomUUID(), match_id: m.id, version_id: null, message_id: row.id,
        recipient: input.sender === "buyer" ? "supplier" : "buyer", event_at: stamp,
        not_before: new Date(Date.parse(stamp) + 10 * 60_000).toISOString(), status: "pending",
        attempts: 0, claimed_at: null, sent_at: null, last_error: null, created_at: stamp };
      db.rfq_portal_alerts = [...(db.rfq_portal_alerts ?? []), alert];
      return row;
    });
  },
  async markRfqThreadRead(matchId, side, at) {
    mutate((db) => {
      const m = db.rfq_matches.find((row) => row.id === matchId);
      if (!m || !["buyer", "supplier"].includes(side) || !Number.isFinite(Date.parse(at))) throw new Error("Invalid read marker");
      const key = side === "buyer" ? "buyer_last_read_at" : "supplier_last_read_at";
      const timestamp = new Date(Math.min(Date.parse(at), Date.now())).toISOString();
      if (!m[key] || Date.parse(m[key]) < Date.parse(timestamp)) {
        m[key] = timestamp;
        m.updated_at = nextRfqMatchUpdatedAt(m.updated_at);
      }
    });
  },
  async getRfqLeadRating(matchId) {
    return (load().rfq_lead_ratings ?? []).find((r) => r.match_id === matchId) ?? null;
  },
  async saveRfqLeadRating(input) {
    return mutate((db) => {
      const match = db.rfq_matches.find((m) => m.id === input.match_id);
      const rfq = db.rfqs.find((r) => r.id === input.rfq_id);
      if (!match || !rfq || match.rfq_id !== rfq.id || match.supplier_id !== input.supplier_id ||
          rfq.buyer_id !== input.buyer_id || (input.rating === "poor") !== (input.reasons.length > 0)) {
        throw new Error("Invalid RFQ lead rating");
      }
      const stamp = new Date().toISOString();
      const existing = (db.rfq_lead_ratings ?? []).find((r) => r.match_id === input.match_id);
      if (existing) return Object.assign(existing, input, { updated_at: stamp });
      const row: RfqLeadRating = { ...input, id: randomUUID(), created_at: stamp, updated_at: stamp };
      db.rfq_lead_ratings = [...(db.rfq_lead_ratings ?? []), row];
      return row;
    });
  },
  async listRfqLeadRatings(filter) {
    return (load().rfq_lead_ratings ?? []).filter((r) =>
      "rfqId" in filter ? r.rfq_id === filter.rfqId : r.buyer_id === filter.buyerId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },
  async listRfqMatchUpdates(rfqIds) {
    const ids = new Set(rfqIds);
    return load().rfq_matches.filter((m) => ids.has(m.rfq_id)).map((m) => ({
      id: m.id, rfq_id: m.rfq_id, status: m.status, sent_to_supplier_at: m.sent_to_supplier_at, sent_to_buyer_at: m.sent_to_buyer_at,
      buyer_last_read_at: m.buyer_last_read_at ?? null, last_thread_message_at: m.last_thread_message_at ?? null,
      last_thread_sender: m.last_thread_sender ?? null, last_supplier_message_at: m.last_supplier_message_at ?? null,
    }));
  },
  async listDueRfqPortalAlerts(now, limit, matchIds) {
    const expired = Date.parse(now) - 20 * 60_000;
    const scope = matchIds && new Set(matchIds);
    return (load().rfq_portal_alerts ?? []).filter((a) =>
      (!scope || scope.has(a.match_id)) && a.not_before <= now && (["pending", "failed"].includes(a.status) ||
        (a.status === "sending" && !!a.claimed_at && Date.parse(a.claimed_at) < expired)))
      .sort((a, b) => a.not_before.localeCompare(b.not_before) || a.created_at.localeCompare(b.created_at)).slice(0, limit);
  },
  async claimRfqPortalAlert(alert, at) {
    return mutate((db) => {
      const row = (db.rfq_portal_alerts ?? []).find((a) => a.id === alert.id);
      if (!row || row.status !== alert.status || row.claimed_at !== alert.claimed_at || row.not_before > at ||
        (row.status === "sending" && (!row.claimed_at || Date.parse(row.claimed_at) >= Date.parse(at) - 20 * 60_000))) return false;
      Object.assign(row, { status: "sending", claimed_at: at, attempts: row.attempts + 1 });
      return true;
    });
  },
  async finishRfqPortalAlert(id, claimedAt, patch) {
    return mutate((db) => {
      const row = (db.rfq_portal_alerts ?? []).find((a) => a.id === id && a.status === "sending" && a.claimed_at === claimedAt);
      if (!row) return false;
      Object.assign(row, patch);
      return true;
    });
  },

  async findIntroduction(buyerId, supplierId) {
    return (
      (load().introductions ?? []).find(
        (i) => i.buyer_id === buyerId && i.supplier_id === supplierId,
      ) ?? null
    );
  },
  async createIntroduction(input) {
    const now = new Date().toISOString();
    const row = {
      id: randomUUID(),
      buyer_id: "",
      supplier_id: "",
      first_rfq_id: "",
      introduced_at: now,
      protected_until: "",
      created_at: now,
      ...cleanPatch(input),
    } as Introduction;
    mutate((db) => {
      db.introductions = [...(db.introductions ?? []), row];
    });
    return row;
  },

  /* ---- Cổng NCC tự gửi bằng chứng L2/L3 (kho local/demo) ---- */
  async listSubmissions(supplierId, level) {
    let rows = [...(load().supplier_submissions ?? [])];
    if (supplierId) rows = rows.filter((s) => s.supplier_id === supplierId);
    if (level) rows = rows.filter((s) => s.target_level === level);
    return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },
  async getSubmission(id) {
    return (load().supplier_submissions ?? []).find((s) => s.id === id) ?? null;
  },
  async createSubmission(input) {
    const now = new Date().toISOString();
    const row = {
      id: randomUUID(),
      supplier_id: "",
      target_level: 2,
      status: "draft",
      created_by: null,
      verification_code: null,
      code_issued_at: null,
      device_lat: null,
      device_lng: null,
      device_accuracy_m: null,
      device_captured_at: null,
      shipment_ref: null,
      shipped_on: null,
      shipment_destination: null,
      supplier_note: null,
      flags: [],
      ai_review: null,
      ai_scanned_at: null,
      submitted_at: null,
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
      verification_id: null,
      created_at: now,
      updated_at: now,
      ...cleanPatch(input),
    } as SupplierSubmission;
    mutate((db) => {
      const supplier = db.suppliers.find((s) => s.id === row.supplier_id);
      if (row.target_level === 2 && !l2ScopeMatchesSupplier(row, supplier?.supplier_type)) throw new Error("L2_SCOPE_TYPE_MISMATCH");
      if ((db.supplier_submissions ?? []).some((s) => s.supplier_id === row.supplier_id && s.target_level === row.target_level && s.status !== "accepted" && row.status !== "accepted" && (row.target_level !== 2 || effectiveL2Scope(s.l2_scope) === effectiveL2Scope(row.l2_scope)))) throw new Error("duplicate open submission");
      db.supplier_submissions = [...(db.supplier_submissions ?? []), row];
    });
    return row;
  },
  async updateSubmission(id, patch) {
    return mutate((db) => {
      const row = (db.supplier_submissions ?? []).find((s) => s.id === id);
      if (!row) throw new Error("Submission not found");
      if ((patch.supplier_id !== undefined && patch.supplier_id !== row.supplier_id) ||
          (patch.target_level !== undefined && patch.target_level !== row.target_level) ||
          (patch.l2_scope !== undefined && patch.l2_scope !== (row.l2_scope ?? null))) throw new Error("VERIFICATION_SCOPE_IMMUTABLE");
      if (row.target_level === 2 && patch.status === "pending_review" && row.status !== "pending_review" && !l2ScopeMatchesSupplier(row, db.suppliers.find((supplier) => supplier.id === row.supplier_id)?.supplier_type)) throw new Error("L2_SCOPE_TYPE_MISMATCH");
      if (isPartnerL2(row) && patch.status === "pending_review" && row.status !== "pending_review" && !(db.supplier_submission_items ?? []).some((i) =>
        i.submission_id === id && i.supplier_id === row.supplier_id && i.checklist_key === "partner_factory_contract" && i.media_id && i.storage_path?.trim() && (db.media ?? []).some((m) => m.id === i.media_id && m.owner_type === "submission" && m.submission_id === id && m.supplier_id === row.supplier_id && m.checklist_key === i.checklist_key && m.storage_path === i.storage_path && m.audience === "internal" && ["image", "document"].includes(m.kind)))) throw new Error("L2_PARTNER_CONTRACT_REQUIRED");
      guardFactoryPending(row, patch, db.supplier_submission_items ?? []);
      Object.assign(row, cleanPatch({ ...patch, updated_at: new Date().toISOString() }));
      return row;
    });
  },
  async updateEditableSubmission(id, patch, expectedStatus) {
    return mutate((db) => {
      const row = (db.supplier_submissions ?? []).find((s) => s.id === id);
      if (!row || (row.status !== "draft" && row.status !== "returned") || (expectedStatus && row.status !== expectedStatus)) return null;
      if (row.target_level === 3 && patch.status === "pending_review" && !(db.supplier_submission_items ?? []).some((item) =>
        item.submission_id === id && item.media_id && item.storage_path?.trim() && L3_EVIDENCE_KEYS.has(item.checklist_key))) return null;
      if (row.target_level === 2 && patch.status === "pending_review" && !l2ScopeMatchesSupplier(row, db.suppliers.find((supplier) => supplier.id === row.supplier_id)?.supplier_type)) throw new Error("L2_SCOPE_TYPE_MISMATCH");
      if (isPartnerL2(row) && patch.status === "pending_review" && !(db.supplier_submission_items ?? []).some((i) =>
        i.submission_id === id && i.supplier_id === row.supplier_id && i.checklist_key === "partner_factory_contract" && i.media_id && i.storage_path?.trim() && (db.media ?? []).some((m) => m.id === i.media_id && m.owner_type === "submission" && m.submission_id === id && m.supplier_id === row.supplier_id && m.checklist_key === i.checklist_key && m.storage_path === i.storage_path && m.audience === "internal" && ["image", "document"].includes(m.kind)))) throw new Error("L2_PARTNER_CONTRACT_REQUIRED");
      if (isPartnerL2(row) && patch.status === "pending_review" && !(patch.partner_factory_name ?? row.partner_factory_name ?? "").trim()) throw new Error("L2_PARTNER_NAME_REQUIRED");
      if (!isPartnerL2(row) && patch.partner_factory_name) throw new Error("L2_PARTNER_NAME_OUT_OF_SCOPE");
      if ((patch.supplier_id !== undefined && patch.supplier_id !== row.supplier_id) || (patch.target_level !== undefined && patch.target_level !== row.target_level) || (patch.l2_scope !== undefined && patch.l2_scope !== (row.l2_scope ?? null))) throw new Error("VERIFICATION_SCOPE_IMMUTABLE");
      guardFactoryPending(row, patch, db.supplier_submission_items ?? []);
      Object.assign(row, cleanPatch({ ...patch, updated_at: new Date().toISOString() }));
      return row;
    });
  },
  async listSubmissionItems(submissionId) {
    return (load().supplier_submission_items ?? [])
      .filter((i) => i.submission_id === submissionId)
      .sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at));
  },
  async getSubmissionItem(id) {
    return (load().supplier_submission_items ?? []).find((i) => i.id === id) ?? null;
  },
  async createSubmissionItem(input) {
    const row = {
      id: randomUUID(),
      submission_id: "",
      supplier_id: "",
      checklist_key: "",
      media_id: null,
      storage_path: null,
      thumb_path: null,
      exif_lat: null,
      exif_lng: null,
      exif_captured_at: null,
      exif_camera_make: null,
      exif_camera_model: null,
      exif_software: null,
      has_exif: false,
      mime: null,
      bytes: null,
      width: null,
      height: null,
      capture_lat: null,
      capture_lng: null,
      capture_accuracy_m: null,
      captured_at: null,
      flags: [],
      ai_verdict: null,
      ai_reason: null,
      ai_detected_text: null,
      ai_code_visible: null,
      ai_code_read: null,
      uploaded_at: new Date().toISOString(),
      ...cleanPatch(input),
    } as SupplierSubmissionItem;
    mutate((db) => {
      const submission = (db.supplier_submissions ?? []).find((s) => s.id === row.submission_id);
      if (submission && ((isPartnerL2(submission) && (submission.supplier_id !== row.supplier_id || !["partner_factory_contract", "partner_factory_photos"].includes(row.checklist_key))) || (!isPartnerL2(submission) && ["partner_factory_contract", "partner_factory_photos"].includes(row.checklist_key)))) throw new Error("L2_PARTNER_KEY_MISMATCH");
      if (submission && submission.target_level === 2 && !isPartnerL2(submission)) {
        if (!["draft", "returned"].includes(submission.status)) throw new Error("L2_FACTORY_LOCKED");
        if (row.supplier_id !== submission.supplier_id || !L2_FACTORY_KEYS.has(row.checklist_key)) throw new Error("L2_FACTORY_ITEM_INVALID");
      }
      if (submission && (submission.target_level === 3 || isPartnerL2(submission))) {
        if (submission.status !== "draft" && submission.status !== "returned") throw new Error("L3_SUBMISSION_LOCKED");
        const count = (db.supplier_submission_items ?? []).filter((i) => i.submission_id === row.submission_id && i.checklist_key === row.checklist_key && i.media_id).length;
        if (row.media_id && count >= MAX_ITEMS_PER_KEY) throw new Error("L3_EVIDENCE_LIMIT");
      }
      db.supplier_submission_items = [...(db.supplier_submission_items ?? []), row];
    });
    return row;
  },
  async updateSubmissionItem(id, patch) {
    return mutate((db) => {
      const row = (db.supplier_submission_items ?? []).find((i) => i.id === id);
      if (!row) throw new Error("Submission item not found");
      const parent = (db.supplier_submissions ?? []).find((sub) => sub.id === row.submission_id);
      const destination = patch.submission_id && patch.submission_id !== row.submission_id ? (db.supplier_submissions ?? []).find((sub) => sub.id === patch.submission_id) : null;
      const manual = (sub: SupplierSubmission | null | undefined) => !!sub && (sub.target_level === 3 || isPartnerL2(sub));
      const touchesFile = ["submission_id", "supplier_id", "checklist_key", "media_id", "storage_path", "thumb_path", "mime"].some((key) => Object.hasOwn(patch, key));
      const factory = (sub: SupplierSubmission | null | undefined) => !!sub && sub.target_level === 2 && !isPartnerL2(sub);
      if (touchesFile && destination && (manual(parent) || manual(destination))) throw new Error("L2_PARTNER_KEY_MISMATCH");
      if (touchesFile && destination && (factory(parent) || factory(destination))) throw new Error("L2_FACTORY_ITEM_INVALID");
      if (touchesFile && parent && factory(parent)) {
        if (!["draft", "returned"].includes(parent.status)) throw new Error("L2_FACTORY_LOCKED");
        if ((patch.supplier_id !== undefined && patch.supplier_id !== parent.supplier_id) || (patch.checklist_key !== undefined && !L2_FACTORY_KEYS.has(patch.checklist_key))) throw new Error("L2_FACTORY_ITEM_INVALID");
      }
      if (touchesFile && parent && manual(parent)) {
        if (!["draft", "returned"].includes(parent.status)) throw new Error("L3_SUBMISSION_LOCKED");
        if ((patch.supplier_id !== undefined && patch.supplier_id !== row.supplier_id) || (patch.checklist_key !== undefined && patch.checklist_key !== row.checklist_key)) throw new Error("L2_PARTNER_KEY_MISMATCH");
        if (!row.media_id && patch.media_id && (db.supplier_submission_items ?? []).filter((item) => item.submission_id === row.submission_id && item.checklist_key === row.checklist_key && item.media_id).length >= 3) throw new Error("L3_EVIDENCE_LIMIT");
      }
      Object.assign(row, cleanPatch(patch));
      return row;
    });
  },
  async deleteSubmissionItem(id) {
    mutate((db) => {
      const item = (db.supplier_submission_items ?? []).find((i) => i.id === id);
      const submission = item && (db.supplier_submissions ?? []).find((s) => s.id === item.submission_id);
      if (submission && submission.target_level === 2 && !isPartnerL2(submission) && !["draft", "returned"].includes(submission.status)) throw new Error("L2_FACTORY_LOCKED");
      if (submission && (submission.target_level === 3 || isPartnerL2(submission)) && submission.status !== "draft" && submission.status !== "returned") {
        throw new Error("L3_SUBMISSION_LOCKED");
      }
      db.supplier_submission_items = (db.supplier_submission_items ?? []).filter((i) => i.id !== id);
    });
  },
  async listSubmissionLinks(submissionId) {
    return (load().supplier_submission_links ?? [])
      .filter((l) => l.submission_id === submissionId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  },
  async createSubmissionLink(input) {
    const row = {
      id: randomUUID(),
      submission_id: "",
      url: "",
      label: null,
      allowed_source: false,
      fetched_at: null,
      fetch_status: "pending",
      fetch_note: null,
      created_by: null,
      created_at: new Date().toISOString(),
      ...cleanPatch(input),
    } as SupplierSubmissionLink;
    mutate((db) => {
      db.supplier_submission_links = [...(db.supplier_submission_links ?? []), row];
    });
    return row;
  },
  async updateSubmissionLink(id, patch) {
    return mutate((db) => {
      const row = (db.supplier_submission_links ?? []).find((l) => l.id === id);
      if (!row) throw new Error("Submission link not found");
      Object.assign(row, cleanPatch(patch));
      return row;
    });
  },
  async deleteSubmissionLink(id) {
    mutate((db) => {
      db.supplier_submission_links = (db.supplier_submission_links ?? []).filter((l) => l.id !== id);
    });
  },

  async listSupplierOnboardingDecisions() {
    const actions = new Set(["supplier.portal_access_approved", "supplier.profile_changes_requested"]);
    return (load().audit_log ?? [])
      .filter((entry) => entry.entity === "supplier" && actions.has(entry.action))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async listSupplierProfileDeletions() {
    return (load().audit_log ?? [])
      .filter((entry) => entry.entity === "user" && entry.action === "supplier.profile_deleted")
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async listStaffDigestSends(sinceIso) {
    return (load().audit_log ?? [])
      .filter((entry) => entry.entity === "staff_digest" && entry.action === "staff_digest.sent" && entry.created_at >= sinceIso)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async listHarvestResearchRuns() {
    const actions = new Set(["category.harvest_research_updated", "category.harvest_research_failed"]);
    return (load().audit_log ?? [])
      .filter((entry) => entry.entity === "category" && actions.has(entry.action))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async addAuditLog(entry) {
    const row: AuditLogEntry = {
      id: (load().audit_log ?? []).length + 1,
      actor_id: entry.actor_id ?? null,
      actor_email: entry.actor_email ?? null,
      entity: entry.entity,
      entity_id: entry.entity_id,
      action: entry.action,
      before: entry.before ?? null,
      after: entry.after ?? null,
      created_at: new Date().toISOString(),
    };
    mutate((db) => {
      db.audit_log = [...(db.audit_log ?? []), row];
    });
    return row;
  },
};
