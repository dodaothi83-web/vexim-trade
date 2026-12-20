import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, ClipboardCheck, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { VeximInspectionIcon as Factory, VeximDocumentIcon as FileCheck2, VeximDeliveryIcon as Truck } from "@/components/brand/vexim-icons";

import { Breadcrumbs } from "@/components/ui";
import type { LangPageLang } from "@/lib/public/lang-page-route";

/**
 * Nội dung trang /how-we-verify cho cả hai ngôn ngữ (?lang=vi). Bản dựng sẵn theo ngôn ngữ ở
 * /how-we-verify/render/[lang] (lib/public/lang-page-route.ts). Tiếng Việt dùng "xác thực" (AGENTS.md).
 */
const COPY = {
  en: {
    title: "How we verify suppliers | Vexim Trade",
    description: "What each Vexim verification means: Business, Export History, Factory Video, Partner Factory and Certificate Verified. Approved by a Vexim reviewer, never automatically. Verification does not affect ranking.",
    home: "Home",
    crumb: "How we verify",
    h1: "Know what\u2019s been checked before you request a quote",
    intro: "Sourcing from Vietnam usually means weeks of screening: is this a real company, do they actually make the product, have they exported before? We check these for you, and every supplier profile shows exactly which checks have passed.",
    benefitsTitle: "What verification gives you",
    benefits: [
      { lead: "Less time screening.", body: "Start conversations with suppliers whose basics are already reviewed." },
      { lead: "Fewer surprises.", body: "Know whether you\u2019re dealing with the producer or a trading company, and where the goods come from." },
      { lead: "Confidence on export readiness.", body: "See which suppliers have shipped internationally before." },
      { lead: "Clear, honest signals.", body: "Each label means one specific check passed, nothing more and nothing less." },
    ],
    checksTitle: "What each verification means",
    checksBefore: "A supplier shows",
    checksAfter: "once its business registration is verified. Tap or hover the label to see every attribute Vexim has verified for that supplier.",
    verified: "Verified",
    steps: [
      { title: "Business Verified", question: "Is this a real, legally registered company?",
        body: "We verify the supplier\u2019s legal identity against its tax number and business registry details before they can appear on Vexim Trade." },
      { title: "Export History Verified", question: "Have they shipped internationally before?",
        body: "We review evidence of past export shipments for a stated scope, a strong sign the supplier understands export documents, packing and timelines." },
      { title: "Factory Video Verified · Partner Factory Verified", question: "Who actually makes the goods?",
        body: "A Vexim review lead walks through the facility with the supplier on a live video call and records what was seen. For trading companies, the call takes place at the partner factory and their contract is reviewed too (Partner Factory Verified). Signed-in buyers can download the review report, and each report has a code you can check on this site. This is Vexim\u2019s own review, not a third-party audit." },
      { title: "Certificate Verified", question: "Are the HACCP, ISO or FSSC certificates real and relevant?",
        body: "We check that each certificate is issued to this supplier or its partner factory, is still valid, and that its scope covers the product. Certificates that fail any of these are not shown." },
    ],
    independent: "Each verification is independent. A supplier may have some and not others; the supplier profile lists every item, including those not yet verified.",
    rankingTitle: "Equal visibility. Transparent verification. Competitive capability.",
    ranking: "Verification does not change where a supplier appears. Products are ranked by how well they match your search and how complete the offer is, and suppliers take turns in the results. Use the \u201cVerified by Vexim\u201d and certificate filters when a specific check matters to you.",
    peopleTitle: "Reviewed by people, not automated",
    people: "Every verification is approved by a Vexim reviewer. Nothing a supplier uploads is published or approved automatically.",
    limitsTitle: "What verification does not cover",
    limits: "Verification helps you shortlist with confidence. It does not guarantee product quality or a deal outcome, and it does not replace your own inspection, sample approval or legal review. Quotes and samples are discussed between you and the supplier.",
    ctaKicker: "Ready to source from reviewed suppliers?",
    ctaTitle: "Post a buying request and get quotes in your account.",
    ctaPrimary: "Post a buying request",
    ctaSecondary: "Browse categories",
  },
  vi: {
    title: "Cách Vexim xác thực nhà cung cấp | Vexim Trade",
    description: ["Ý nghĩa từng mục xác thực của Vexim: doanh nghiệp, lịch sử xuất khẩu, nhà máy, nhà máy đối tác, chứng nhận.", "Nhân viên Vexim duyệt, không tự động. Xác thực không ảnh hưởng thứ hạng."],
    home: "Trang chủ",
    crumb: "Cách Vexim xác thực",
    h1: "Biết rõ điều gì đã được kiểm tra trước khi hỏi giá",
    intro: ["Tìm nguồn hàng ở Việt Nam thường mất nhiều tuần sàng lọc.", "Vexim kiểm tra thay bạn, và hồ sơ nhà cung cấp ghi rõ mục nào đã đạt."],
    benefitsTitle: "Xác thực giúp gì cho bạn",
    benefits: [
      { lead: "Bớt thời gian sàng lọc.", body: "Bắt đầu trao đổi với nhà cung cấp đã được kiểm tra thông tin cơ bản." },
      { lead: "Ít bất ngờ hơn.", body: "Biết bạn đang làm việc với nhà sản xuất hay công ty thương mại, và hàng đến từ đâu." },
      { lead: "Yên tâm về năng lực xuất khẩu.", body: "Thấy nhà cung cấp nào đã từng xuất khẩu." },
      { lead: "Tín hiệu rõ ràng, trung thực.", body: "Mỗi nhãn chỉ có nghĩa là một mục kiểm tra cụ thể đã đạt, không hơn không kém." },
    ],
    checksTitle: "Ý nghĩa từng mục xác thực",
    checksBefore: "Nhà cung cấp hiện nhãn",
    checksAfter: "khi đăng ký kinh doanh đã được xác thực. Chạm hoặc di chuột vào nhãn để xem mọi mục Vexim đã xác thực.",
    verified: "Đã xác thực",
    steps: [
      { title: "Xác thực doanh nghiệp", question: "Đây có phải công ty thật, đăng ký hợp pháp không?",
        body: "Vexim xem giấy phép và đăng ký kinh doanh trước khi nhà cung cấp được hiện trên Vexim Trade." },
      { title: "Xác thực lịch sử xuất khẩu", question: "Họ đã từng xuất khẩu chưa?",
        body: ["Vexim xem bằng chứng các lô hàng xuất khẩu trước đây theo phạm vi đã khai.", "Đây là dấu hiệu họ nắm chứng từ, đóng gói và thời hạn."] },
      { title: "Xác thực nhà máy · Xác thực nhà máy đối tác", question: "Ai thật sự sản xuất hàng?",
        body: [
          "Nhân viên Vexim đi xem cơ sở cùng nhà cung cấp qua gọi video trực tiếp và ghi lại những gì thấy.",
          "Với công ty thương mại, buổi gọi diễn ra tại nhà máy đối tác và hợp đồng hai bên cũng được xem.",
          "Người mua đã đăng nhập tải được báo cáo. Mỗi báo cáo có mã để kiểm tra trên trang này.",
          "Đây là đánh giá của Vexim, không phải kiểm định của bên thứ ba.",
        ] },
      { title: "Xác thực chứng nhận", question: "Chứng nhận HACCP, ISO, FSSC có thật và đúng sản phẩm không?",
        body: ["Vexim kiểm tra chứng nhận cấp cho nhà cung cấp hoặc nhà máy đối tác, còn hiệu lực, phạm vi bao gồm sản phẩm.", "Chứng nhận không đạt sẽ không hiện."] },
    ],
    independent: "Mỗi mục xác thực độc lập. Hồ sơ nhà cung cấp liệt kê mọi mục, kể cả mục chưa xác thực.",
    rankingTitle: "Hiển thị công bằng. Xác thực minh bạch. Cạnh tranh bằng năng lực.",
    ranking: [
      "Xác thực không thay đổi vị trí hiển thị. Sản phẩm xếp theo mức khớp với tìm kiếm và độ đầy đủ của chào hàng.",
      "Các nhà cung cấp hiện xen kẽ. Dùng bộ lọc \u201cVexim đã xác thực\u201d và chứng nhận khi bạn cần một mục cụ thể.",
    ],
    peopleTitle: "Con người duyệt, không tự động",
    people: "Mọi mục xác thực đều do nhân viên Vexim duyệt. Không tài liệu nào nhà cung cấp tải lên được tự động công bố hay duyệt.",
    limitsTitle: "Xác thực không bao gồm những gì",
    limits: [
      "Xác thực giúp bạn chọn lọc nhà cung cấp tự tin hơn, nhưng không bảo đảm chất lượng hàng hay kết quả giao dịch.",
      "Bạn vẫn cần tự kiểm hàng, duyệt mẫu và rà soát pháp lý. Báo giá và hàng mẫu do bạn và nhà cung cấp trao đổi.",
    ],
    ctaKicker: "Sẵn sàng tìm nguồn hàng từ nhà cung cấp đã được kiểm tra?",
    ctaTitle: "Gửi yêu cầu mua hàng và nhận báo giá trong tài khoản.",
    ctaPrimary: "Gửi yêu cầu mua hàng",
    ctaSecondary: "Xem ngành hàng",
  },
} as const;

/** Câu dài lưu thành mảng câu ngắn (scripts/check-ui-copy.mjs), hiển thị nối lại thành đoạn. */
const txt = (value: string | readonly string[]): string => (typeof value === "string" ? value : value.join(" "));

const href = (path: string, lang: LangPageLang) => (lang === "vi" ? `${path}${path.includes("?") ? "&" : "?"}lang=vi` : path);

export function howWeVerifyMetadata(lang: LangPageLang): Metadata {
  const t = COPY[lang];
  const url = lang === "vi" ? "/how-we-verify?lang=vi" : "/how-we-verify";
  return {
    title: { absolute: t.title },
    description: txt(t.description),
    alternates: { canonical: url, languages: { en: "/how-we-verify", vi: "/how-we-verify?lang=vi", "x-default": "/how-we-verify" } },
    openGraph: { title: t.title, description: txt(t.description), url, siteName: "Vexim Trade", type: "website", locale: lang === "vi" ? "vi_VN" : "en_US" },
  };
}

const ICONS = [
  <ClipboardCheck key="b" className="h-5 w-5" />,
  <Truck key="e" className="h-5 w-5" />,
  <Factory key="f" className="h-5 w-5" />,
  <FileCheck2 key="c" className="h-5 w-5" />,
];

export function HowWeVerifyContent({ lang }: { lang: LangPageLang }) {
  const t = COPY[lang];
  return (
    <div lang={lang} className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-14">
      <Breadcrumbs items={[{ label: t.home, href: href("/", lang) }, { label: t.crumb }]} />

      <h1 className="mt-4 max-w-3xl text-[32px] font-bold leading-tight tracking-tight text-ink-900 sm:text-[42px]">{t.h1}</h1>
      <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-700">{txt(t.intro)}</p>

      <section className="mt-10" aria-labelledby="benefits-title">
        <h2 id="benefits-title" className="text-[20px] font-bold text-ink-900">{t.benefitsTitle}</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {t.benefits.map((item) => (
            <li key={item.lead} className="flex gap-3 rounded-lg border border-ink-200 bg-white p-4">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <p className="text-[14.5px] leading-relaxed text-ink-700">
                <strong className="font-semibold text-ink-900">{item.lead}</strong> {item.body}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12" aria-labelledby="checks-title">
        <h2 id="checks-title" className="text-[20px] font-bold text-ink-900">{t.checksTitle}</h2>
        <p className="mt-2 text-[14.5px] leading-relaxed text-ink-700">
          {t.checksBefore} <VerifiedSample label={t.verified} /> {t.checksAfter}
        </p>
        <ol className="mt-4 space-y-4">
          {t.steps.map((step, index) => <Step key={step.title} icon={ICONS[index]} title={step.title} question={step.question} body={txt(step.body)} />)}
        </ol>
        <p className="mt-4 text-[14.5px] leading-relaxed text-ink-700">{t.independent}</p>
      </section>

      <section className="mt-12 rounded-lg border border-ink-200 bg-white p-6 sm:p-8" aria-labelledby="ranking-title">
        <h2 id="ranking-title" className="text-[18px] font-bold text-ink-900">{t.rankingTitle}</h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-700">{txt(t.ranking)}</p>
      </section>

      <section className="mt-12 rounded-lg border border-ink-200 bg-white p-6 sm:p-8" aria-labelledby="people-title">
        <h2 id="people-title" className="flex items-center gap-2 text-[18px] font-bold text-ink-900">
          <ShieldCheck className="h-5 w-5 text-emerald-700" /> {t.peopleTitle}
        </h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-700">{t.people}</p>
      </section>

      <section className="mt-6 rounded-lg border border-ink-200 bg-white p-6 sm:p-8" aria-labelledby="limits-title">
        <h2 id="limits-title" className="flex items-center gap-2 text-[18px] font-bold text-ink-900">
          <FileCheck2 className="h-5 w-5 text-emerald-700" /> {t.limitsTitle}
        </h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-700">{txt(t.limits)}</p>
      </section>

      <section className="mt-12 rounded-lg border border-ink-900 bg-ink-900 p-8 text-white">
        <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-white/70">{t.ctaKicker}</p>
        <h2 className="mt-2 text-[24px] font-bold leading-snug sm:text-[28px]">{t.ctaTitle}</h2>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href={href("/rfq", lang)}
            className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-[14px] font-semibold text-ink-900 hover:bg-ink-100">
            {t.ctaPrimary} <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href={href("/", lang)}
            className="inline-flex items-center gap-2 rounded-md border border-white/30 px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-white/10">
            {t.ctaSecondary}
          </Link>
        </div>
      </section>
    </div>
  );
}

/** Nhãn mẫu, cùng kiểu với nhãn trên thẻ sản phẩm (không bấm được ở đây). */
function VerifiedSample({ label }: { label: string }) {
  return <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 py-px pl-2 pr-[3px] align-middle text-[12px] font-semibold text-emerald-800">
    {label}<span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white" aria-hidden="true"><Check className="h-2.5 w-2.5" strokeWidth={3.5} /></span>
  </span>;
}

/**
 * Mỗi thuộc tính một thẻ: câu hỏi người mua thật sự hỏi, rồi một câu trả lời ngắn.
 * Không đi vào giấy tờ hay quy trình nội bộ, vì trang này dành cho người mua.
 */
function Step({ icon, title, question, body }: { icon: ReactNode; title: string; question: string; body: ReactNode }) {
  return (
    <li className="rounded-lg border border-ink-200 bg-white p-5 sm:p-6">
      <div className="flex gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-emerald-400 bg-emerald-100 text-emerald-700">
          {icon}
        </div>
        <div className="min-w-0">
          <h3 className="text-[18px] font-bold leading-snug text-ink-900">{title}</h3>
          <p className="mt-1 text-[14px] italic leading-relaxed text-ink-600">{question}</p>
          <p className="mt-2 text-[14.5px] leading-relaxed text-ink-700">{body}</p>
        </div>
      </div>
    </li>
  );
}
