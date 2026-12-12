import "server-only";

import { getSupabaseClient } from "@/lib/db/supabase";
import type { SiteTrafficRow } from "@/lib/traffic/site-report";
import { TRAFFIC_SOURCES, type TrafficSource } from "@/lib/traffic/source";

export async function recordSitePage(key: string): Promise<void> {
  const db = getSupabaseClient();
  if (!db) throw new Error("Site traffic requires Supabase");
  const { error } = await db.rpc("record_vexim_site_page_view", { p_page_key: key });
  if (error) throw new Error(`record site traffic: ${error.message}`);
}

/** SQL aggregates the existing NCC profile/product counters with the other public routes. */
export async function readSiteTraffic(days: 7 | 30 | 90): Promise<SiteTrafficRow[] | null> {
  const db = getSupabaseClient();
  if (!db) return null;
  const rows: SiteTrafficRow[] = [];
  // PostgREST often caps one response at 1,000 rows; published articles/categories can exceed it.
  for (let start = 0; ; start += 1000) {
    const { data, error } = await db.rpc("read_vexim_site_traffic", { p_days: days })
      .order("day").order("page_key").range(start, start + 999);
    if (error) throw new Error(`read site traffic: ${error.message}`);
    rows.push(...((data ?? []) as SiteTrafficRow[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

/** Lượt xem toàn sàn theo nguồn truy cập trong `days` ngày gần nhất (ngày UTC). null = chưa đọc được. */
export async function readSiteTrafficSources(days: 7 | 30 | 90): Promise<Array<{ source: TrafficSource; views: number }> | null> {
  const db = getSupabaseClient();
  if (!db) return null;
  const from = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await db.from("vexim_site_traffic_source_daily").select("source, views").gte("day", from);
  if (error) { console.error("[site traffic] sources", error.message); return null; }
  return totalsBySource(data ?? []);
}

export function totalsBySource(rows: Array<{ source: string; views: number | string | null }>): Array<{ source: TrafficSource; views: number }> {
  const totals = new Map<TrafficSource, number>();
  for (const row of rows) {
    const source = row.source as TrafficSource;
    if (TRAFFIC_SOURCES.includes(source)) totals.set(source, (totals.get(source) ?? 0) + Number(row.views ?? 0));
  }
  return [...totals].map(([source, views]) => ({ source, views })).filter((r) => r.views > 0)
    .sort((a, b) => b.views - a.views || TRAFFIC_SOURCES.indexOf(a.source) - TRAFFIC_SOURCES.indexOf(b.source));
}
