import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, ClipboardCheck, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { VeximInspectionIcon as Factory, VeximDocumentIcon as FileCheck2, VeximDeliveryIcon as Truck } from "@/components/brand/vexim-icons";

import { Breadcrumbs } from "@/components/ui";

export const metadata: Metadata = {
  title: { absolute: "How we verify suppliers | Vexim Trade" },
  description:
    "What each Vexim verification means: Business, Export History, Factory Video, Partner Factory and Certificate Verified. Approved by a Vexim reviewer, never automatically. Verification does not affect ranking.",
  alternates: { canonical: "/how-we-verify" },
  openGraph: {
    title: "How we verify suppliers | Vexim Trade",
    description:
      "What each Vexim verification means: Business, Export History, Factory Video, Partner Factory and Certificate Verified. Approved by a Vexim reviewer, never automatically. Verification does not affect ranking.",
    url: "/how-we-verify",
    siteName: "Vexim Trade",
    type: "website",
  },
};

/** Bốn lợi ích người mua nhận được; câu chữ do người phụ trách nội dung chốt. */
const BENEFITS = [
  { lead: "Less time screening.", body: "Start conversations with suppliers whose basics are already reviewed." },
  { lead: "Fewer surprises.", body: "Know whether you’re dealing with the producer or a trading company, and where the goods come from." },
  { lead: "Confidence on export readiness.", body: "See which suppliers have shipped internationally before." },
  { lead: "Clear, honest signals.", body: "Each label means one specific check passed, nothing more and nothing less." },
] as const;

export default function HowWeVerifyPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-14">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "How we verify" },
        ]}
      />

      <h1 className="mt-4 max-w-3xl text-[32px] font-bold leading-tight tracking-tight text-ink-900 sm:text-[42px]">
        Know what&apos;s been checked before you request a quote
      </h1>
      <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-700">
        Sourcing from Vietnam usually means weeks of screening: is this a real company, do they actually
        make the product, have they exported before? We check these for you, and every supplier profile
        shows exactly which checks have passed.
      </p>

      <section className="mt-10" aria-labelledby="benefits-title">
        <h2 id="benefits-title" className="text-[20px] font-bold text-ink-900">What verification gives you</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {BENEFITS.map((item) => (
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
        <h2 id="checks-title" className="text-[20px] font-bold text-ink-900">What each verification means</h2>
        <p className="mt-2 text-[14.5px] leading-relaxed text-ink-700">
          A supplier shows <VerifiedSample /> once its business registration is verified. Tap or hover the label
          to see every attribute Vexim has verified for that supplier.
        </p>
        <ol className="mt-4 space-y-4">
          <Step icon={<ClipboardCheck className="h-5 w-5" />} title="Business Verified"
            question="Is this a real, legally registered company?"
            body="We review the supplier’s business licence and registration before they can appear on Vexim Trade." />
          <Step icon={<Truck className="h-5 w-5" />} title="Export History Verified"
            question="Have they shipped internationally before?"
            body="We review evidence of past export shipments for a stated scope, a strong sign the supplier understands export documents, packing and timelines." />
          <Step icon={<Factory className="h-5 w-5" />} title="Factory Video Verified · Partner Factory Verified"
            question="Who actually makes the goods?"
            body="A Vexim review lead walks through the facility with the supplier on a live video call and records what was seen. For trading companies, the call takes place at the partner factory and their contract is reviewed too (Partner Factory Verified). Signed-in buyers can download the review report, and each report has a code you can check on this site. This is Vexim’s own review, not a third-party audit." />
          <Step icon={<FileCheck2 className="h-5 w-5" />} title="Certificate Verified"
            question="Are the HACCP, ISO or FSSC certificates real and relevant?"
            body="We check that each certificate is issued to this supplier or its partner factory, is still valid, and that its scope covers the product. Certificates that fail any of these are not shown." />
        </ol>
        <p className="mt-4 text-[14.5px] leading-relaxed text-ink-700">
          Each verification is independent. A supplier may have some and not others; the supplier profile lists
          every item, including those not yet verified.
        </p>
      </section>

      <section className="mt-12 rounded-lg border border-ink-200 bg-white p-6 sm:p-8" aria-labelledby="ranking-title">
        <h2 id="ranking-title" className="text-[18px] font-bold text-ink-900">Equal visibility. Transparent verification. Competitive capability.</h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-700">
          Verification does not change where a supplier appears. Products are ranked by how well they match your
          search and how complete the offer is, and suppliers take turns in the results. Use the
          “Verified by Vexim” and certificate filters when a specific check matters to you.
        </p>
      </section>

      <section className="mt-12 rounded-lg border border-ink-200 bg-white p-6 sm:p-8" aria-labelledby="people-title">
        <h2 id="people-title" className="flex items-center gap-2 text-[18px] font-bold text-ink-900">
          <ShieldCheck className="h-5 w-5 text-emerald-700" /> Reviewed by people, not automated
        </h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-700">
          Every verification is approved by a Vexim reviewer. Nothing a supplier uploads is published or approved
          automatically.
        </p>
      </section>

      <section className="mt-6 rounded-lg border border-ink-200 bg-white p-6 sm:p-8" aria-labelledby="limits-title">
        <h2 id="limits-title" className="flex items-center gap-2 text-[18px] font-bold text-ink-900">
          <FileCheck2 className="h-5 w-5 text-emerald-700" /> What verification does not cover
        </h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-700">
          Verification helps you shortlist with confidence. They do not guarantee product quality or a deal outcome,
          and they do not replace your own inspection, sample approval or legal review. For general sourcing RFQs, Vexim coordinates quotes and samples; on direct RFQs, you and the supplier discuss them.
        </p>
      </section>

      <section className="mt-12 rounded-lg border border-ink-900 bg-ink-900 p-8 text-white">
        <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-white/70">
          Ready to source from reviewed suppliers?
        </p>
        <h2 className="mt-2 text-[24px] font-bold leading-snug sm:text-[28px]">
          Post a buying request and get quotes in your account.
        </h2>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/rfq"
            className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-[14px] font-semibold text-ink-900 hover:bg-ink-100"
          >
            Post a buying request <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-md border border-white/30 px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-white/10"
          >
            Browse categories
          </Link>
        </div>
      </section>
    </div>
  );
}

/** Nhãn mẫu, cùng kiểu với nhãn trên thẻ sản phẩm (không bấm được ở đây). */
function VerifiedSample() {
  return <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 py-px pl-2 pr-[3px] align-middle text-[12px] font-semibold text-emerald-800">
    Verified<span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white" aria-hidden="true"><Check className="h-2.5 w-2.5" strokeWidth={3.5} /></span>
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
