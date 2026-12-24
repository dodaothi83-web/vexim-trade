/**
 * Trang hướng dẫn công khai cho người mua, nhân viên sửa ở CRM, mục Hướng dẫn. Mỗi ngôn ngữ là một
 * bài trong bảng `supplier_guides` với chủ đề riêng và đường dẫn cố định, nên không lẫn vào trung tâm
 * hướng dẫn của nhà cung cấp (nơi đó chỉ đọc GUIDE_TOPICS). Chưa có bài xuất bản thì trang hiện nội
 * dung mặc định ở đây: link từ form RFQ không bao giờ dẫn tới trang trống.
 *
 * Không ghi mức phí ở đây: nhân viên báo phí trực tiếp cho người mua, sàn không thu (chủ sàn chốt 24/12/2026).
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
    "<strong>Save time</strong> We find and contact suitable suppliers on your behalf.",
    "<strong>Suppliers that fit</strong> Vexim checks each supplier against your specification, quantity and destination.",
    "<strong>Your request is not public</strong> Your details are kept strictly confidential.",
    "<strong>Know the cost first</strong> Vexim will tell you the fee before the supplier search starts.",
    "<strong>Easy to follow</strong> See the progress in your buyer account.",
  ]),
  heading("b3", "How it works"),
  list("b4", "ordered", [
    "Write your buying request and tick <strong>Ask Vexim to find suppliers</strong>.",
    "Vexim contacts you on WhatsApp to confirm what you need and the fee.",
    "Once you agree, Vexim starts the supplier search.",
    "You receive the supplier list and contact the suppliers directly.",
  ]),
  heading("b5", "Which option fits you?"),
  table("b6", [
    ["", "Post publicly", "Vexim finds suppliers"],
    ["Cost", "Free", "Paid"],
    ["Who finds suppliers", "Suppliers contact you. You check and compare them.", "Vexim finds and checks suppliers for you."],
    ["Your request", "Public, contact details partly hidden", "Not public"],
    ["Who sees your contact details", "Up to 8 suppliers who open your request", "Only Vexim"],
    ["Good for", "Getting quotes from several suppliers", "Saving time, or special requirements"],
  ]),
  note("b7", "You agree on price, samples, payment and delivery with the supplier. Vexim does not sign contracts for you."),
];

const VI = [
  heading("b1", "Bạn nhận được gì"),
  list("b2", "unordered", [
    "<strong>Tiết kiệm thời gian</strong> Chúng tôi thay mặt bạn tìm và liên hệ nhà cung cấp phù hợp.",
    "<strong>Đúng nhu cầu</strong> Vexim đối chiếu từng nhà cung cấp với quy cách, số lượng và nơi giao bạn cần.",
    "<strong>Yêu cầu của bạn không đăng công khai</strong> Thông tin của bạn sẽ được bảo mật tuyệt đối.",
    "<strong>Biết chi phí trước</strong> Vexim sẽ báo phí cho bạn trước khi bắt đầu tìm kiếm nhà cung cấp.",
    "<strong>Thuận tiện theo dõi</strong> Xem tiến độ trong tài khoản buyer.",
  ]),
  heading("b3", "Cách thực hiện"),
  list("b4", "ordered", [
    "Viết yêu cầu mua hàng và chọn ô <strong>Yêu cầu Vexim tìm nhà cung cấp</strong>.",
    "Vexim liên hệ với bạn qua WhatsApp để xác nhận yêu cầu và báo phí.",
    "Khi bạn đồng ý, Vexim bắt đầu triển khai tìm kiếm.",
    "Bạn nhận danh sách và liên hệ trực tiếp với nhà cung cấp.",
  ]),
  heading("b5", "Nên chọn cách nào?"),
  table("b6", [
    ["", "Đăng công khai", "Vexim tìm nhà cung cấp"],
    ["Chi phí", "Miễn phí", "Có phí"],
    ["Ai tìm nhà cung cấp", "Nhà cung cấp liên hệ bạn. Bạn tự kiểm tra và so sánh.", "Vexim tìm và đối chiếu giúp bạn."],
    ["Yêu cầu của bạn", "Công khai, ẩn một phần thông tin liên hệ", "Không công khai"],
    ["Ai thấy thông tin liên hệ", "Tối đa 8 nhà cung cấp mở yêu cầu", "Chỉ Vexim"],
    ["Phù hợp khi", "Bạn muốn nhận báo giá từ nhiều nhà cung cấp", "Bạn cần tiết kiệm thời gian hoặc có yêu cầu riêng"],
  ]),
  note("b7", "Bạn tự thỏa thuận giá, hàng mẫu, thanh toán và giao hàng với nhà cung cấp. Vexim không ký hợp đồng thay bạn."),
];

export const MANAGED_GUIDE: Record<BuyerGuideLang, BuyerGuideDraft> = {
  en: { topic: BUYER_GUIDE_TOPIC, slug: "nho-vexim-tim-en", sort_order: 0, title: "Let Vexim find suppliers for you",
    summary: "Send your request. Vexim will find suppliers that fit and send you a list to compare.", content: JSON.stringify(EN) },
  vi: { topic: BUYER_GUIDE_TOPIC, slug: "nho-vexim-tim-vi", sort_order: 1, title: "Để Vexim tìm nhà cung cấp cho bạn",
    summary: "Gửi yêu cầu của bạn. Vexim sẽ tìm nhà cung cấp phù hợp và gửi danh sách để bạn so sánh.", content: JSON.stringify(VI) },
};

export function managedGuideHref(lang: BuyerGuideLang): string {
  return lang === "vi" ? `${MANAGED_GUIDE_PATH}?lang=vi` : MANAGED_GUIDE_PATH;
}

/** Ngôn ngữ của một đường dẫn cố định; null nghĩa là slug thường của bài nhà cung cấp. */
export function buyerGuideLang(slug: string): BuyerGuideLang | null {
  return (["en", "vi"] as const).find((lang) => MANAGED_GUIDE[lang].slug === slug) ?? null;
}
