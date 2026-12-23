/**
 * Khung chờ của danh sách RFQ. Có tệp này thì Next.js tải trước được phần khung khi thẻ/link
 * hiện trên màn hình (trang động không có loading.js thì không được tải trước), nên bấm vào là
 * thấy khung ngay thay vì đứng ở trang cũ tới khi máy chủ dựng xong.
 */
export default function SupplierRfqsLoading() {
  return <div className="mx-auto max-w-5xl animate-pulse motion-reduce:animate-none" aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading…</span>
    <div className="mb-5 flex gap-2"><div className="h-10 w-40 rounded-lg bg-ink-100" /><div className="h-10 w-40 rounded-lg bg-ink-50" /></div>
    <div className="h-4 w-24 rounded bg-ink-100" />
    <div className="mt-3 h-8 w-72 max-w-full rounded bg-ink-100" />
    <div className="mt-2 h-4 w-96 max-w-full rounded bg-ink-50" />
    <div className="mt-6 h-28 rounded-xl border border-ink-200 bg-white" />
    <div className="mt-5 overflow-hidden rounded-xl border border-ink-200 bg-white">
      <div className="h-16 border-b border-ink-200 bg-ink-50/60" />
      {[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-5 border-b border-ink-100 px-4 py-4 last:border-0 sm:px-6">
        <div className="size-20 shrink-0 rounded-lg bg-ink-100 sm:size-24" />
        <div className="min-w-0 flex-1 space-y-2"><div className="h-4 w-2/3 rounded bg-ink-100" /><div className="h-3 w-1/2 rounded bg-ink-50" /><div className="h-3 w-1/3 rounded bg-ink-50" /></div>
        <div className="hidden h-10 w-32 rounded-lg bg-ink-50 sm:block" />
      </div>)}
    </div>
  </div>;
}
