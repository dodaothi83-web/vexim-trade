import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BOARD_RENDER_LANGS, type BoardRenderLang } from "@/lib/public/board-route";
import { enablePrebuiltBoardRender } from "@/lib/public/board-render-mode";
import BuyingRequestsPage, { generateMetadata as generateBoardMetadata } from "../../page";

/**
 * Bản dựng sẵn (ISR) của /buying-requests cho từng ngôn ngữ. Người dùng không bao giờ thấy URL này:
 * middleware.ts viết lại /buying-requests (và ?lang=vi) sang đây khi không lọc ngành hàng (xem
 * lib/public/board-route.ts). Nội dung và metadata dùng CHUNG mã với app/(public)/buying-requests/page.tsx.
 */
// 5 phút: suất giữ chỗ hết hạn sau 48 giờ và số ngày còn lại đổi theo thời gian, không có sự kiện nào báo.
// Đăng/đóng bài, nhận/trả suất, chọn báo giá thì làm mới ngay (lib/public/revalidate-board.ts).
export const revalidate = 300;

/** Không dựng trước lúc build (cần CSDL); trang được dựng ở lượt xem đầu rồi cache. */
export function generateStaticParams(): Array<{ lang: BoardRenderLang }> {
  return [];
}

type Props = { params: Promise<{ lang: string }> };

async function searchParamsFor(params: Props["params"]) {
  const { lang } = await params;
  if (!(BOARD_RENDER_LANGS as readonly string[]).includes(lang)) notFound();
  return Promise.resolve(lang === "vi" ? { lang: "vi" } : {});
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  enablePrebuiltBoardRender();
  return generateBoardMetadata({ searchParams: searchParamsFor(params) });
}

export default async function StaticBuyingRequestsPage({ params }: Props) {
  enablePrebuiltBoardRender();
  return <BuyingRequestsPage searchParams={searchParamsFor(params)} />;
}
