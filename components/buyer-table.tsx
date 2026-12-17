"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpDown, CalendarClock, Globe2, MailWarning, Search, UserPlus } from "lucide-react";

import type { BuyerRfqSummary } from "@/lib/crm/buyer-rfq-summary";
import { RFQ_TONE_CLASS } from "@/lib/crm/buyer-rfq-summary";
import type { BuyerWithSupplier } from "@/lib/types";
import { Badge, Button, EmptyState, cx, formatDate, relativeTime } from "@/components/ui";

type SortKey = "activity" | "quotes" | "company";
type RfqFilter = "all" | "withRfq" | "noRfq" | "quoted";

const EMPTY: BuyerRfqSummary = { rfqs: [], quotes: 0, lastActivityAt: null };

/** Lần cuối có thay đổi: RFQ/báo giá của người mua, hoặc hồ sơ CRM nếu mới hơn. */
function lastActivity(buyer: BuyerWithSupplier, summary: BuyerRfqSummary): string {
  const rfq = summary.lastActivityAt;
  return rfq && rfq > buyer.updated_at ? rfq : buyer.updated_at;
}

/**
 * Danh sách người mua trong CRM: chỉ đọc dữ liệu thật (RFQ người mua gửi, báo giá nhà cung cấp gửi).
 * Không có giai đoạn thủ công, không gửi email khi thao tác trên bảng.
 */
export function BuyerTable({
  buyers,
  summaries,
  canManage = false,
  ownerOptions = [],
}: {
  buyers: BuyerWithSupplier[];
  /** RFQ thật của từng người mua, đã giới hạn theo các người mua được xem ở server. */
  summaries: Record<string, BuyerRfqSummary>;
  /** Có quyền thêm / sửa người mua (buyers.manage) hay chỉ được xem */
  canManage?: boolean;
  /** Tên tài khoản sale đang hoạt động, luôn có trong bộ lọc */
  ownerOptions?: string[];
}) {
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("all");
  const [rfqFilter, setRfqFilter] = useState<RfqFilter>("all");
  const [sort, setSort] = useState<SortKey>("activity");

  const owners = useMemo(
    () =>
      Array.from(
        new Set([...ownerOptions, ...buyers.map((b) => b.owner).filter((o): o is string => Boolean(o))]),
      ).sort((a, b) => a.localeCompare(b, "vi")),
    [buyers, ownerOptions],
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = buyers.filter((b) => {
      const s = summaries[b.id] ?? EMPTY;
      if (owner !== "all" && b.owner !== owner) return false;
      if (rfqFilter === "withRfq" && s.rfqs.length === 0) return false;
      if (rfqFilter === "noRfq" && s.rfqs.length > 0) return false;
      if (rfqFilter === "quoted" && s.quotes === 0) return false;
      if (!needle) return true;
      return [b.company, b.contact_name, b.country, b.product, b.email, ...s.rfqs.map((r) => r.code)]
        .filter(Boolean)
        .some((v) => (v as string).toLowerCase().includes(needle));
    });
    return [...out].sort((a, b) => {
      const sa = summaries[a.id] ?? EMPTY;
      const sb = summaries[b.id] ?? EMPTY;
      switch (sort) {
        case "quotes":
          return sb.quotes - sa.quotes || lastActivity(b, sb).localeCompare(lastActivity(a, sa));
        case "company":
          return a.company.localeCompare(b.company, "vi");
        default:
          return lastActivity(b, sb).localeCompare(lastActivity(a, sa));
      }
    });
  }, [buyers, summaries, q, owner, rfqFilter, sort]);

  const withRfq = rows.filter((b) => (summaries[b.id]?.rfqs.length ?? 0) > 0).length;
  const quotes = rows.reduce((n, b) => n + (summaries[b.id]?.quotes ?? 0), 0);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            className="input pl-9"
            placeholder="Tìm người mua, mã RFQ, quốc gia, email..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <select
          className="input w-auto min-w-[160px] text-[13px]"
          aria-label="Lọc theo RFQ"
          value={rfqFilter}
          onChange={(e) => setRfqFilter(e.target.value as RfqFilter)}
        >
          <option value="all">Mọi người mua</option>
          <option value="withRfq">Đã gửi RFQ</option>
          <option value="quoted">Đã nhận báo giá</option>
          <option value="noRfq">Chưa gửi RFQ</option>
        </select>

        <select className="input w-auto min-w-[140px]" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="all">Mọi sale phụ trách</option>
          {owners.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>

        <div className="ml-auto flex items-center gap-1.5">
          <ArrowUpDown className="h-3.5 w-3.5 text-ink-400" />
          <select
            className="input w-auto py-1.5 text-[13px]"
            aria-label="Sắp xếp"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
          >
            <option value="activity">Hoạt động gần nhất</option>
            <option value="quotes">Nhiều báo giá nhất</option>
            <option value="company">Tên A→Z</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-ink-200 bg-ink-50/70 px-4 py-2 text-xs text-ink-600">
        <span>
          <strong className="text-ink-900">{rows.length}</strong> người mua
        </span>
        <span>
          Đã gửi RFQ: <strong className="text-ink-900">{withRfq}</strong>
        </span>
        <span>
          Báo giá đã nhận: <strong className="text-ink-900">{quotes}</strong>
        </span>
        <span>
          Thiếu email: <strong className="text-ink-900">{rows.filter((b) => !b.email).length}</strong>
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Globe2 className="h-5 w-5" />}
          title={buyers.length === 0 ? "Chưa có người mua nào" : "Không tìm thấy người mua phù hợp"}
          sub={
            buyers.length === 0
              ? "Người mua gửi RFQ trên website sẽ tự hiện ở đây."
              : "Thử bỏ bớt bộ lọc hoặc từ khoá tìm kiếm."
          }
          action={
            buyers.length === 0 ? (
              canManage ? (
                <Link href="/crm/buyers/new" className="btn btn-primary">
                  <UserPlus className="h-4 w-4" />
                  Thêm buyer
                </Link>
              ) : null
            ) : (
              <Button
                variant="ghost"
                onClick={() => {
                  setQ("");
                  setOwner("all");
                  setRfqFilter("all");
                }}
              >
                Xoá bộ lọc
              </Button>
            )
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="table-th">Người mua</th>
                <th className="table-th">RFQ</th>
                <th className="table-th">Báo giá</th>
                <th className="table-th">Hoạt động gần nhất</th>
                <th className="table-th">Phụ trách &amp; việc tiếp theo</th>
                <th className="table-th" />
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => {
                const s = summaries[b.id] ?? EMPTY;
                const last = lastActivity(b, s);
                const overdue = Boolean(b.next_action_date && b.next_action_date < today);
                return (
                  <tr key={b.id} className="group transition hover:bg-brand-50/40">
                    <td className="table-td">
                      <Link
                        href={`/crm/buyers/${b.id}`}
                        className="block max-w-[240px] truncate text-[13.5px] font-semibold text-ink-900 transition hover:text-brand-700"
                      >
                        {b.company}
                      </Link>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-ink-500">
                        {b.contact_name && <span>{b.contact_name}</span>}
                        {b.country && (
                          <span className="inline-flex items-center gap-1">
                            <Globe2 className="h-3 w-3" />
                            {b.country}
                          </span>
                        )}
                      </p>
                      {b.email ? (
                        <p className="mt-0.5 max-w-[240px] truncate text-[11.5px] text-ink-500">{b.email}</p>
                      ) : (
                        <Badge className="mt-1 bg-amber-50 text-amber-700">
                          <MailWarning className="h-3 w-3" />
                          thiếu email
                        </Badge>
                      )}
                    </td>
                    <td className="table-td min-w-[220px]">
                      {s.rfqs.length === 0 ? (
                        <span className="text-[12px] text-ink-400">Chưa gửi RFQ</span>
                      ) : (
                        <ul className="space-y-1">
                          {s.rfqs.slice(0, 2).map((r) => (
                            <li key={r.id} className="flex flex-wrap items-center gap-1.5 text-[12px]">
                              <Link href={`/crm/rfqs/${r.id}`} className="font-mono font-semibold text-brand-700 hover:underline">
                                {r.code}
                              </Link>
                              <span className={cx("rounded px-1.5 py-px text-[11px] font-semibold", RFQ_TONE_CLASS[r.tone])}>
                                {r.statusText}
                              </span>
                            </li>
                          ))}
                          {s.rfqs.length > 2 && (
                            <li className="text-[11px] text-ink-500">và {s.rfqs.length - 2} RFQ khác</li>
                          )}
                        </ul>
                      )}
                    </td>
                    <td className="table-td">
                      <span className={cx("text-[13px] font-semibold tabular-nums", s.quotes ? "text-ink-900" : "text-ink-400")}>
                        {s.quotes}
                      </span>
                    </td>
                    <td className="table-td whitespace-nowrap">
                      <p className="text-[12.5px] text-ink-700">{relativeTime(last)}</p>
                      <p className="text-[11px] text-ink-400">{formatDate(last)}</p>
                    </td>
                    <td className="table-td max-w-[220px]">
                      <p className={cx("text-[12px]", b.owner ? "text-ink-700" : "font-semibold text-amber-700")}>
                        {b.owner || "Chưa có sale phụ trách"}
                      </p>
                      {b.next_action && (
                        <>
                          <p className="mt-0.5 truncate text-[12px] text-ink-600">{b.next_action}</p>
                          {b.next_action_date && (
                            <p
                              className={cx(
                                "mt-0.5 inline-flex items-center gap-1 text-[11px]",
                                overdue ? "font-semibold text-red-600" : "text-ink-400",
                              )}
                            >
                              <CalendarClock className="h-3 w-3" />
                              {overdue ? "Trễ hạn · " : ""}
                              {formatDate(b.next_action_date)}
                            </p>
                          )}
                        </>
                      )}
                    </td>
                    <td className="table-td text-right">
                      <Link
                        href={`/crm/buyers/${b.id}`}
                        className="rounded-lg px-2 py-1 text-[12px] font-semibold text-brand-700 opacity-0 transition group-hover:opacity-100"
                      >
                        Mở →
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
