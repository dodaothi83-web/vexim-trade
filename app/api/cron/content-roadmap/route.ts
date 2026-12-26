/**
 * Tự viết bản nháp theo lộ trình nội dung. Không đăng bài.
 *
 * External cron: GET /api/cron/content-roadmap
 * Header: Authorization: Bearer <CRON_SECRET>
 * Suggested schedule: every 15 minutes. Each call advances one step (outline, write, check).
 * Trả lời ngay rồi làm việc phía sau, vì dịch vụ cron chỉ chờ khoảng 30 giây.
 */
import { after, NextResponse } from "next/server";

import { refreshSupplierTranslations } from "@/lib/ai/supplier-translation-refresh";
import { runRoadmapStep, scheduleState } from "@/lib/content-opportunities/roadmap-run";
import { getStore } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function isAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (token.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i += 1) diff |= token.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) return new NextResponse("Unauthorized", { status: 401 });
  // Việc riêng, không phụ thuộc lộ trình bài viết: dịch lại hồ sơ nhà cung cấp còn sót tiếng Việt.
  after(() => refreshSupplierTranslations(getStore()).catch((error) => console.error("[supplier-translation] refresh", error)));
  try {
    const state = scheduleState(await getStore().getStudioSettings(), new Date());
    if (state === "due") {
      after(async () => {
        try {
          const result = await runRoadmapStep();
          if (result.step === "failed") console.error("[content-roadmap] chặng chưa hoàn tất:", result.message);
          else console.info("[content-roadmap]", result.step);
        } catch (error) {
          console.error("[content-roadmap] lượt chạy gặp lỗi", error);
        }
      });
    }
    return NextResponse.json({ ok: true, state });
  } catch (error) {
    console.error("[content-roadmap] không đọc được cấu hình", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
