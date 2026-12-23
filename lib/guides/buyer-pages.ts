/**
 * Trang hướng dẫn công khai cho người mua, nhân viên sửa ở CRM, mục Hướng dẫn. Mỗi ngôn ngữ là một
 * bài trong bảng `supplier_guides` với chủ đề riêng và đường dẫn cố định, nên không lẫn vào trung tâm
 * hướng dẫn của nhà cung cấp (nơi đó chỉ đọc GUIDE_TOPICS). Chưa có bài xuất bản thì trang hiện nội
 * dung mặc định ở đây: link từ form RFQ không bao giờ dẫn tới trang trống.
 *
 * Mức phí, số nhà cung cấp, thời hạn và điều kiện hoàn tiền chưa chốt (23/12/2026): không tự điền.
 */
import type { SupplierGuide } from "@/lib/types";

export const BUYER_GUIDE_TOPIC = "nguoi-mua";
export const MANAGED_GUIDE_PATH = "/how-it-works/vexim-sourcing";

export type BuyerGuideLang = "en" | "vi";
export type BuyerGuideDraft = Pick<SupplierGuide, "title" | "slug" | "topic" | "summary" | "content" | "sort_order">;

const heading = (id: string, text: string) => ({ id, type: "heading", data: { text, level: 2, align: "left" } });
const list = (id: string, style: "ordered" | "unordered", items: string[]) => ({ id, type: "list", data: { style, items } });
const table = (id: string, content: string[][]) => ({ id, type: "table", data: { rows: content.length, cols: content[0].length, content, hasHeader: true } });
const note = (id: string, text: string) => ({ id, type: "callout", data: { tone: "note", text } });

const EN = [
  heading("b1", "What you get"),
  list("b2", "unordered", [
    "<strong>Less searching</strong> Vexim finds and contacts suppliers for you.",
    "<strong>A list that fits</strong> Each supplier is checked against your specification, quantity and destination.",
    "<strong>Privacy</strong> Your request is not posted publicly. Only Vexim sees your contact details.",
    "<strong>New suppliers</strong> Suppliers you have already met through Vexim Trade are left out of the list.",
    "<strong>Fee agreed first</strong> Sending a request is free. You agree on the scope and fee before you pay.",
    "<strong>Progress you can follow</strong> See the current stage in your Vexim account.",
  ]),
  heading("b3", "How it works"),
  list("b4", "ordered", [
    "Send a buying request and tick <strong>Ask Vexim to find suppliers</strong>.",
    "Vexim emails you to agree on the scope and fee.",
    "After you pay, Vexim finds and checks suppliers.",
    "Vexim emails you the supplier list. You then deal with the suppliers directly.",
  ]),
  heading("b5", "Which option fits you?"),
  table("b6", [
    ["", "Post publicly", "Vexim finds suppliers"],
    ["Cost", "Free", "Paid"],
    ["Who does the work", "Suppliers contact you. You check and compare them.", "Vexim finds and checks suppliers for you."],
    ["Your request", "On the public board, contact details hidden", "Not posted publicly"],
    ["Who sees your contact details", "Up to 8 suppliers who open your request", "Only Vexim"],
    ["Good for", "Receiving offers from several suppliers", "Saving time, or specific requirements"],
  ]),
  note("b7", "Vexim does not set prices or sign contracts for you. You agree on price, samples, payment and delivery with the supplier."),
];

const VI = [
  heading("b1", "Bạn nhận được gì"),
  list("b2", "unordered", [
    "<strong>Đỡ mất thời gian tìm</strong> Vexim tìm và liên hệ nhà cung cấp thay bạn.",
    "<strong>Danh sách sát yêu cầu</strong> Từng nhà cung cấp được đối chiếu với quy cách, số lượng và nơi giao của bạn.",
    "<strong>Kín đáo</strong> Yêu cầu không đăng công khai. Chỉ Vexim thấy liên hệ của bạn.",
    "<strong>Nhà cung cấp mới</strong> Danh sách không gồm những nhà cung cấp bạn đã gặp qua Vexim Trade.",
    "<strong>Biết phí trước</strong> Gửi yêu cầu không mất phí. Bạn thống nhất phạm vi và mức phí rồi mới thanh toán.",
    "<strong>Theo dõi được tiến độ</strong> Xem yêu cầu đang ở bước nào trong tài khoản Vexim.",
  ]),
  heading("b3", "Cách thực hiện"),
  list("b4", "ordered", [
    "Gửi yêu cầu mua hàng và tick <strong>Yêu cầu Vexim tìm nhà cung cấp</strong>.",
    "Vexim gửi email để thống nhất phạm vi và mức phí.",
    "Sau khi bạn thanh toán, Vexim tìm và đối chiếu nhà cung cấp.",
    "Vexim gửi danh sách nhà cung cấp qua email. Bạn làm việc trực tiếp với họ.",
  ]),
  heading("b5", "Nên chọn cách nào?"),
  table("b6", [
    ["", "Đăng công khai", "Nhờ Vexim tìm"],
    ["Chi phí", "Miễn phí", "Có phí"],
    ["Ai làm phần tìm kiếm", "Nhà cung cấp liên hệ bạn. Bạn tự kiểm tra và so sánh.", "Vexim tìm và đối chiếu giúp bạn."],
    ["Yêu cầu của bạn", "Lên bảng công khai, ẩn thông tin liên hệ", "Không đăng công khai"],
    ["Ai thấy liên hệ của bạn", "Tối đa 8 nhà cung cấp mở yêu cầu", "Chỉ Vexim"],
    ["Hợp khi", "Bạn muốn nhận chào hàng từ nhiều nhà cung cấp", "Bạn ít thời gian hoặc có yêu cầu riêng"],
  ]),
  note("b7", "Vexim không quyết định giá và không ký hợp đồng thay bạn. Giá, hàng mẫu, thanh toán và giao hàng do bạn và nhà cung cấp thỏa thuận."),
];

export const MANAGED_GUIDE: Record<BuyerGuideLang, BuyerGuideDraft> = {
  en: { topic: BUYER_GUIDE_TOPIC, slug: "nho-vexim-tim-en", sort_order: 0, title: "Let Vexim find suppliers for you",
    summary: "Send one request. Vexim searches, checks suppliers against your requirements and sends you a list to compare.", content: JSON.stringify(EN) },
  vi: { topic: BUYER_GUIDE_TOPIC, slug: "nho-vexim-tim-vi", sort_order: 1, title: "Để Vexim tìm nhà cung cấp cho bạn",
    summary: "Gửi một yêu cầu. Vexim tìm, đối chiếu nhà cung cấp với yêu cầu của bạn và gửi danh sách để bạn so sánh.", content: JSON.stringify(VI) },
};

export function managedGuideHref(lang: BuyerGuideLang): string {
  return lang === "vi" ? `${MANAGED_GUIDE_PATH}?lang=vi` : MANAGED_GUIDE_PATH;
}

/** Ngôn ngữ của một đường dẫn cố định; null nghĩa là slug thường của bài nhà cung cấp. */
export function buyerGuideLang(slug: string): BuyerGuideLang | null {
  return (["en", "vi"] as const).find((lang) => MANAGED_GUIDE[lang].slug === slug) ?? null;
}
