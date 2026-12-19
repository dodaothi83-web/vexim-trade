"use client";

import { useActionState } from "react";
import { translateOpenBoardPostsAction, type BoardTranslateResult } from "./actions";

const initial: BoardTranslateResult = { ok: false, message: "" };

export function BoardTranslationForm() {
  const [result, action, pending] = useActionState(translateOpenBoardPostsAction, initial);
  return <section className="rounded-xl border border-ink-200 bg-white p-5">
    <h2 className="font-bold text-ink-900">Dịch bài đang mở</h2>
    <p className="mt-1 text-sm leading-6 text-ink-600">
      Bài RFQ chung đăng trước khi có bản dịch tự động sẽ chưa có bản dịch trên cổng nhà cung cấp. Bấm để dịch tối đa 9 bài mỗi lượt; lặp lại đến khi hết bài.
    </p>
    <form action={action} className="mt-4 space-y-3">
      {result.message && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-emerald-700" : "text-sm text-rose-700"}>{result.message}</p>}
      <button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Đang dịch…" : "Dịch bài đang mở"}</button>
    </form>
  </section>;
}
