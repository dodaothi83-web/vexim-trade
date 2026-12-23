import { getStore } from "@/lib/db";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import { REVISION_REASON_LABELS } from "@/lib/content-studio/labels";
import { Card, formatDateTime } from "@/components/ui";

/**
 * Lịch sử chỉnh sửa bài viết (ảnh chụp sau mỗi lần lưu). Thu gọn mặc định.
 * Đọc lỗi thì không chặn trang sửa bài.
 */
export async function RevisionHistory({ postId }: { postId: string }) {
  let state: "ok" | "needs_setup" | "unavailable" = "ok";
  let revisions: Awaited<ReturnType<ReturnType<typeof getStore>["listPostRevisions"]>> = [];
  try {
    revisions = await getStore().listPostRevisions(postId, 30);
  } catch (error) {
    state = isMissingSchemaError(error) ? "needs_setup" : "unavailable";
    if (state === "unavailable") console.error("[content-studio] không đọc được lịch sử bài viết");
  }

  return (
    <Card className="mt-5 p-0">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-[14px] font-bold text-ink-900">
          Lịch sử chỉnh sửa
          <span className="text-sm font-semibold text-brand-700 group-open:hidden">Mở</span>
          <span className="hidden text-sm font-semibold text-brand-700 group-open:inline">Thu gọn</span>
        </summary>
        <div className="border-t border-ink-200 px-5 py-4">
          {state === "needs_setup" && <p className="text-sm text-ink-500">Lịch sử sẽ hiện sau khi cơ sở dữ liệu được cập nhật.</p>}
          {state === "unavailable" && <p className="text-sm text-ink-500">Chưa có dữ liệu. Tải lại trang sau ít phút.</p>}
          {state === "ok" && revisions.length === 0 && <p className="text-sm text-ink-500">Chưa có lần chỉnh sửa nào được ghi lại.</p>}
          {state === "ok" && revisions.length > 0 && (
            <ol className="divide-y divide-ink-100">
              {revisions.map((rev) => (
                <li key={rev.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                  <span className="font-semibold text-ink-900">{REVISION_REASON_LABELS[rev.reason]}</span>
                  <span className="text-ink-600">
                    {rev.status === "published" ? "Đã đăng" : "Bản nháp"}
                    {rev.created_by ? ` · ${rev.created_by}` : ""}
                  </span>
                  <time dateTime={rev.created_at} className="w-full text-xs text-ink-500 sm:w-auto">{formatDateTime(rev.created_at)}</time>
                </li>
              ))}
            </ol>
          )}
        </div>
      </details>
    </Card>
  );
}
