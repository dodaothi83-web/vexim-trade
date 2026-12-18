/**
 * Khung chờ của trang một RFQ: cùng bố cục hai cột với trang thật, để bấm vào thẻ RFQ là trang
 * đổi ngay (Next.js tải trước khung này khi thẻ hiện trên màn hình) rồi nội dung điền vào sau.
 */
export default function SupplierRfqDetailLoading() {
  return <div className="mx-auto max-w-6xl animate-pulse motion-reduce:animate-none" aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading…</span>
    <div className="h-10 w-40 rounded bg-ink-50" />
    <div className="mt-3 h-3 w-48 rounded bg-ink-100" />
    <div className="mt-2 h-8 w-2/3 rounded bg-ink-100" />
    <div className="mt-3 h-7 w-28 rounded-full bg-ink-50" />
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
      <div className="space-y-5">
        <div className="rounded-2xl border border-ink-200 bg-white p-5 sm:p-6">
          <div className="flex gap-4"><div className="size-24 shrink-0 rounded-lg bg-ink-100 sm:size-28" />
            <div className="flex-1 space-y-2"><div className="h-4 w-1/2 rounded bg-ink-100" /><div className="h-3 w-2/3 rounded bg-ink-50" /><div className="h-3 w-1/3 rounded bg-ink-50" /></div></div>
          <div className="mt-6 space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-3 rounded bg-ink-50" style={{ width: `${90 - i * 15}%` }} />)}</div>
        </div>
        <div className="h-40 rounded-2xl border border-ink-200 bg-white" />
      </div>
      <div className="space-y-4"><div className="h-44 rounded-2xl border border-ink-200 bg-white" /><div className="h-16 rounded-xl bg-ink-50" /></div>
    </div>
  </div>;
}
