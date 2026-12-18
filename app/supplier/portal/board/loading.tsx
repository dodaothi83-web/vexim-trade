/**
 * Khung chờ của bảng Yêu cầu mua hàng trong cổng NCC. Bấm "Mở RFQ" trên trang công khai hoặc menu
 * là trang đổi ngay sang khung này (Next.js chỉ tải trước trang động khi có loading.js), rồi các bài
 * điền vào khi máy chủ dựng xong; ScrollToPost cuộn tới đúng bài đã bấm.
 */
export default function SupplierBoardLoading() {
  return <div className="animate-pulse space-y-4 motion-reduce:animate-none" aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading…</span>
    <div className="flex gap-2"><div className="h-10 w-40 rounded-lg bg-ink-50" /><div className="h-10 w-40 rounded-lg bg-ink-100" /></div>
    <div className="h-8 w-64 max-w-full rounded bg-ink-100" />
    <div className="h-4 w-96 max-w-full rounded bg-ink-50" />
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-3">
        <div className="h-10 rounded-lg border border-ink-200 bg-white" />
        <div className="flex gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-8 w-24 rounded-full bg-ink-50" />)}</div>
        {[0, 1, 2].map((i) => <div key={i} className="space-y-3 rounded-xl border border-ink-200 bg-white p-4">
          <div className="h-3 w-1/3 rounded bg-ink-50" /><div className="h-5 w-2/3 rounded bg-ink-100" />
          <div className="h-3 w-full rounded bg-ink-50" /><div className="h-3 w-4/5 rounded bg-ink-50" />
          <div className="flex justify-end"><div className="h-9 w-28 rounded-lg bg-ink-100" /></div>
        </div>)}
      </div>
      <div className="hidden h-60 rounded-xl border border-ink-200 bg-white lg:block" />
    </div>
  </div>;
}
