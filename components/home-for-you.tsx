"use client";

import { withBuyerLang } from "@/lib/buyer/account-lang";
import { useEffect, useState } from "react";
import Link from "next/link";

import { HomeProductFeed } from "@/components/home-product-feed";
import { supplierAvatar } from "@/components/public/search-supplier-card";
import { supplierNameCase } from "@/lib/public/supplier-name";
import { readInterestSignals } from "@/components/buyer-interest-recorder";
import { usePublicSession } from "@/lib/buyer/public-session-context";
import type { ForYouResponse } from "@/app/api/public/for-you/route";

/**
 * "Dành cho bạn": sản phẩm và nhà cung cấp của các ngành người mua quan tâm, chấm điểm theo hành vi
 * (hỏi giá, chat, lưu, xem, tìm kiếm); ngành tự chọn chỉ làm nền cho người mua mới (app/api/public/for-you).
 *
 * Trang chủ là bản dựng sẵn giống nhau cho mọi người, nên khối này chỉ hỏi /api/public/for-you khi
 * trình duyệt đã biết đây là người mua đăng nhập. Khách, hoặc người mua chưa có ngành nào, không thấy gì
 * (không có khung giữ chỗ, để trang của số đông không nhảy).
 */
export function HomeForYou({ isVi }: { isVi: boolean }) {
  const { buyerEmail } = usePublicSession();
  const [data, setData] = useState<ForYouResponse | null>(null);

  useEffect(() => {
    if (!buyerEmail) { setData(null); return; }
    let active = true;
    fetch("/api/public/for-you", {
      method: "POST", cache: "no-store", credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      // Lượt xem và tìm kiếm 30 ngày gần nhất, giữ trên trình duyệt này; máy chủ chấm điểm xong là bỏ.
      body: JSON.stringify({ signals: readInterestSignals() }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: ForYouResponse | null) => { if (active) setData(body); })
      .catch(() => { /* khối phụ: lỗi mạng thì thôi không hiện */ });
    return () => { active = false; };
  }, [buyerEmail]);

  if (!buyerEmail || !data?.products.length) return null;
  const names = data.categories.map((c) => (isVi ? c.name.vi : c.name.en));
  const first = data.categories[0];

  return (
    <section aria-labelledby="home-for-you-title" className="border-t border-slate-200 bg-brand-50/40 py-14">
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand-700">{isVi ? "Dành cho bạn" : "For you"}</p>
            <h2 id="home-for-you-title" className="mt-1.5 text-2xl font-black text-ink-900 sm:text-3xl">
              {isVi ? `Nguồn hàng mới trong ngành bạn quan tâm` : `New offers in the categories you source`}
            </h2>
            <p className="mt-1.5 text-sm text-ink-600">
              {data.fromActivity
                ? (isVi ? `Theo hoạt động gần đây của bạn trên Vexim: ${names.join(", ")}.` : `Based on your recent activity on Vexim: ${names.join(", ")}.`)
                : (isVi ? `Theo ngành bạn đã chọn: ${names.join(", ")}.` : `Based on the categories you picked: ${names.join(", ")}.`)}
              {!data.fromActivity && <>
                {" "}
                <Link href={withBuyerLang("/buyer/account?tab=profile", isVi ? "vi" : "en")} className="font-semibold text-brand-700 hover:underline">
                  {isVi ? "Đổi ngành" : "Change categories"}
                </Link>
              </>}
            </p>
          </div>
          {first && data.categories.length === 1 &&
            <Link href={`/products/${encodeURIComponent(first.slug)}${isVi ? "?lang=vi" : ""}`} className="text-sm font-semibold text-brand-700 hover:underline">
              {isVi ? `Xem tất cả ${names[0]} →` : `See all ${names[0]} →`}
            </Link>}
        </div>

        <HomeProductFeed items={data.products} isVi={isVi} />

        {data.suppliers.length > 0 &&
          <div className="mt-8">
            <h3 className="text-sm font-bold text-ink-900">{isVi ? "Nhà cung cấp trong các ngành này" : "Suppliers in these categories"}</h3>
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.suppliers.map((s) => {
                const name = supplierNameCase(s.name);
                const avatar = supplierAvatar(s.image, s.id);
                return <li key={s.id}>
                  <Link href={isVi ? `${s.href}?lang=vi` : s.href} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-brand-300 hover:shadow-sm">
                    <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-brand-50 text-sm font-bold text-brand-700">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {avatar ? <img src={avatar} alt="" loading="lazy" className="h-full w-full object-contain" /> : name.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink-900">{name}</span>
                      {s.province && <span className="block truncate text-xs text-ink-600">{s.province}</span>}
                    </span>
                  </Link>
                </li>;
              })}
            </ul>
          </div>}
      </div>
    </section>
  );
}
