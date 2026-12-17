import type { CSSProperties, ReactNode } from "react";

import type { PublicSupplierCard } from "@/lib/public/catalog";
import { withoutDirectContacts } from "@/lib/public/product-selection";
import { supplierText } from "@/lib/public/supplier-display";
import { fill, supplierProfileCopy, type SupplierLang } from "@/lib/i18n/supplier-profile";
import { STOREFRONT_TONE_COLORS, type StorefrontStat, type StorefrontTheme } from "@/lib/storefront-theme";
import type { ShowcaseBlock } from "@/lib/supplier-showcase";
import { looksVietnamese } from "@/lib/vietnamese-text";
import { aplusVideoThumbnailUrl } from "@/lib/products/aplus";
import { HeroVideoButton } from "@/components/public/hero-video-button";

/**
 * Đầu trang và phần trưng bày của trang nhà cung cấp gói Premium/Pro theo 3 mẫu đã duyệt
 * (docs/storefront-templates). Màu tông chỉ áp trong khung này; khung Vexim, nút xác minh
 * xanh và các mục chung bên dưới giữ nguyên.
 */
const safe = (value: string | null | undefined) => withoutDirectContacts(value || "");

/** Giá trị số liệu lấy từ hồ sơ; trống thì bỏ, không hiện "On request" ở vị trí nổi bật. */
export function storefrontStatValue(s: PublicSupplierCard, stat: StorefrontStat, lang: SupplierLang = "en"): string {
  const text = supplierText(s, lang);
  const t = supplierProfileCopy[lang];
  switch (stat) {
    case "capacity": return safe(text.annualKind ? text.annualOutput : text.capacity);
    case "founded": return s.founded_year ? String(s.founded_year) : "";
    case "employees": return typeof s.employees === "number" && s.employees > 0 ? String(s.employees) : "";
    case "markets": {
      const markets = text.exportMarkets;
      // Hồ sơ thường ghi vùng (Southeast Asia, Middle East…) chứ không phải quốc gia → "markets".
      return markets.length > 2 ? fill(t.premium.markets, { n: markets.length }) : safe(markets.join(", "));
    }
    case "lead_time": return s.lead_time_days ? fill(t.days, { n: s.lead_time_days }) : "";
    case "moq": return safe(text.moq);
    case "incoterms": return safe(text.incoterms.join(", "));
  }
}

/**
 * Nhãn số liệu: `annual_output` là doanh thu năm (form hiện hỏi "Annual revenue"), nhưng hồ sơ cũ
 * ghi sản lượng có đơn vị khối lượng; khi đó ghi "Annual output" (supplierAnnualFigureLabel), không
 * để "Annual revenue" cạnh "tons". Không có trường này thì là công suất tháng.
 */
export function storefrontStatLabel(s: PublicSupplierCard, stat: StorefrontStat, lang: SupplierLang = "en"): string {
  const t = supplierProfileCopy[lang];
  if (stat === "capacity") {
    const kind = supplierText(s, lang).annualKind;
    return kind ? (kind === "output" ? t.annualOutput : t.annualRevenue) : t.monthlyCapacity;
  }
  return t.premium.stats[stat];
}

/**
 * Tách giá trị số liệu thành phần số và đơn vị để hiển thị khác nhịp: "100 tons" → 100 + tons,
 * "1,200 tons per year" → 1,200 + tons per year, "14 days" → 14 + days. Giá trị không mở đầu
 * bằng số (ví dụ "EU, India") giữ nguyên làm phần chính.
 */
export function splitStatValue(value: string): { number: string; unit: string } {
  const match = /^([<>~≈]?\s*\d[\d.,]*(?:\s*[-–]\s*\d[\d.,]*)?\+?)\s+(\S.*)$/u.exec(value.trim());
  return match ? { number: match[1].replace(/\s+/g, ""), unit: match[2] } : { number: value, unit: "" };
}

export interface PremiumStorefrontProps {
  supplier: PublicSupplierCard;
  theme: StorefrontTheme;
  name: string;
  /** Nhãn loại hình (Manufacturer…) kèm biểu tượng, dựng sẵn ở component cha. */
  typeBadge: ReactNode;
  location: string;
  checks: ReactNode;
  actions: ReactNode;
  coverUrl: string | null;
  avatarUrl: string | null;
  coverAction?: ReactNode;
  avatarAction?: ReactNode;
  /** Chỉ cổng nhà cung cấp (xem SupplierStorefront). */
  avatarHint?: ReactNode;
  nameAside?: ReactNode;
  ownerActions?: ReactNode;
  nameTag: "h1" | "h2";
  /** Ngôn ngữ giao diện (?lang=vi); cổng nhà cung cấp không truyền. */
  lang?: SupplierLang;
  showcase: ShowcaseBlock[];
  imageUrl: (path: string) => string;
  /**
   * Ảnh nền thay thế khi chưa có ảnh bìa (ảnh đầu tiên của A+ doanh nghiệp), để đầu trang không bị
   * khoảng tối trống.
   */
  fallbackImageUrl?: string | null;
}

export function PremiumStorefront(props: PremiumStorefrontProps) {
  const tone = STOREFRONT_TONE_COLORS[props.theme.tone];
  const style = { "--sf-accent": tone.accent, "--sf-dark": tone.dark, "--sf-tint": tone.tint } as CSSProperties;
  const stats = props.theme.stats
    .map((stat) => ({ stat, label: storefrontStatLabel(props.supplier, stat, props.lang), value: storefrontStatValue(props.supplier, stat, props.lang) }))
    .filter((item) => item.value);
  // Câu giới thiệu cũ viết bằng tiếng Việt (lưu trước khi có kiểm tra) không hiện cho người mua.
  // Trang tiếng Việt hiện được câu tiếng Việt.
  const tagline = props.lang !== "vi" && looksVietnamese(props.theme.tagline) ? "" : safe(props.theme.tagline);
  const shared = { ...props, stats, tagline };
  // Chỉ còn mẫu "Hiện đại" (chủ sàn chốt 2026-11-20).
  return <div style={style} data-storefront-template="modern" data-storefront-tone={props.theme.tone}>
    <Modern {...shared} />
  </div>;
}

type Shared = PremiumStorefrontProps & { stats: { stat: StorefrontStat; label: string; value: string }[]; tagline: string };

function Avatar({ avatarUrl, name, className, alt }: { avatarUrl: string | null; name: string; className: string; alt: string }) {
  return <div className={className}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {avatarUrl ? <img src={avatarUrl} alt={alt} className="h-full w-full object-cover" /> : name.slice(0, 1).toUpperCase()}
  </div>;
}

/* ---------- Mẫu 2: Hiện đại ---------- */
function Modern(p: Shared) {
  const NameTag = p.nameTag;
  const t = supplierProfileCopy[p.lang ?? "en"];
  const video = p.theme.hero_video;
  // Ảnh nền: ảnh bìa → ảnh đầu tiên của A+ doanh nghiệp → khối Showcase cũ → ảnh bìa video nhà máy
  // (có thể chưa có khi video đang xử lý nên để sau cùng). Không có ảnh nào thì nền tông màu đậm kèm
  // chữ cái đầu mờ, không để khoảng trống.
  const heroImage = p.coverUrl ?? p.fallbackImageUrl ?? (p.showcase[0] ? p.imageUrl(p.showcase[0].image_path) : null)
    ?? (video ? aplusVideoThumbnailUrl(video.video_uid, 1080) : null);
  return <section className="mt-5" aria-labelledby="supplier-name">
    <div className="relative overflow-hidden rounded-2xl bg-[var(--sf-dark)] text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {heroImage && <img src={heroImage} alt={fill(t.coverAlt, { name: p.name })} fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
      {!heroImage && <span aria-hidden="true" className="pointer-events-none absolute -right-6 -top-16 select-none text-[16rem] font-black leading-none text-white/[0.06] sm:text-[22rem]">{p.name.slice(0, 1).toUpperCase()}</span>}
      {/* Lớp phủ tối dần xuống dưới (nơi có tên công ty và nút) để chữ trắng luôn nổi trên ảnh bìa. */}
      <div className={`absolute inset-0 ${heroImage ? "bg-gradient-to-b from-black/35 via-black/50 to-black/80" : "bg-gradient-to-br from-transparent to-black/30"}`} aria-hidden="true" />
      {p.coverAction}
      {/* Nút của chủ gian hàng (Nâng cấp gói) ở góc trên bên trái, ngang hàng nút đổi ảnh bìa (góc trên
          bên phải), để khu vực tên công ty và nút báo giá trông đúng như người mua thấy. */}
      {p.ownerActions && <div className="absolute left-4 top-4 z-10">{p.ownerActions}</div>}
      {/* Có ô số liệu: chừa đáy khung (pb-14) cho phần ô đè lên, để ô không che hai nút. */}
      <div className={`relative flex min-h-[360px] flex-col justify-end gap-4 p-6 sm:min-h-[460px] sm:p-12 ${p.stats.length > 0 ? "pb-14 sm:pb-16" : ""}`}>
        {/* Logo bên trái, canh theo dòng đầu của tên; tên công ty bên phải, địa chỉ (chữ trơn) ngay dưới tên.
            Cỡ tên giống trang gói cơ bản. */}
        {/* Logo gọn bên trái (44px điện thoại, 56px desktop), căn giữa theo cụm tên công ty + địa chỉ. */}
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="relative shrink-0">
            <Avatar avatarUrl={p.avatarUrl} name={p.name} alt={fill(t.logoAlt, { name: p.name })} className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-lg bg-white text-lg font-semibold text-[var(--sf-accent)] sm:h-14 sm:w-14 sm:rounded-xl sm:text-xl" />
            {p.avatarAction}
          </div>
          <div className="min-w-0 flex-1">
            <NameTag id="supplier-name" className="max-w-3xl break-words text-[21px] font-semibold leading-7 tracking-tight sm:text-[30px] sm:leading-[38px]">{p.name}</NameTag>
            <p className="mt-0.5 text-sm leading-5 text-white/90 sm:text-[15px] sm:leading-6">{p.location}</p>
          </div>
        </div>
        {p.nameAside && <div className="flex flex-wrap items-center gap-2">{p.nameAside}</div>}
        {p.tagline && <p className="max-w-2xl text-[15px] leading-7 text-white/90 sm:text-[17px]">{p.tagline}</p>}
        <div className="flex max-w-xl flex-col gap-2 sm:flex-row [&>*]:sm:w-auto">{p.actions}
          {video && <HeroVideoButton uid={video.video_uid} title={fill(t.premium.video, { name: p.name })} />}</div>
      </div>
    </div>
    {p.stats.length > 0 && <dl className="relative z-10 mx-3 -mt-8 grid grid-cols-2 gap-3 sm:mx-8 sm:grid-cols-4">
      {p.stats.map((item) => {
        // Tách số và đơn vị ("100" + "tons") để số nổi bật, đơn vị nhỏ và nhạt hơn.
        const { number, unit } = splitStatValue(item.value);
        return <div key={item.stat} className="flex flex-col rounded-xl border-t-4 border-[var(--sf-accent)] bg-white p-4 shadow-card sm:p-5">
          <dd className="order-1 break-words text-ink-900">
            <span className="text-[22px] font-semibold leading-7 tracking-tight tabular-nums sm:text-[26px] sm:leading-8">{number}</span>
            {unit && <span className="ml-1.5 text-[13px] font-medium text-ink-500 sm:text-sm">{unit}</span>}
          </dd>
          <dt className="order-2 mt-1.5 text-[13px] text-ink-600">{item.label}</dt>
        </div>;
      })}
    </dl>}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">{p.checks}{p.typeBadge}</div>
    {p.showcase.length > 0 && <div id="showcase" className="mt-10 scroll-mt-24">
      <p className="text-xs font-bold uppercase tracking-widest text-[var(--sf-accent)]">{t.premium.showcase}</p>
      <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink-900">{fill(t.premium.inside, { name: p.name })}</h2>
      <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {p.showcase.map((block) => <article key={block.id} className="overflow-hidden rounded-2xl bg-[var(--sf-tint)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.imageUrl(block.image_path)} alt={safe(block.title)} loading="lazy" decoding="async" className="aspect-[16/10] w-full object-cover" />
          <div className="p-5">
            <h3 className="break-words text-lg font-bold text-ink-900">{safe(block.title)}</h3>
            {block.body && <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-ink-600">{safe(block.body)}</p>}
          </div>
        </article>)}
      </div>
      <p className="mt-4 text-xs text-ink-500">{t.premium.notEvidence}</p>
    </div>}
  </section>;
}
