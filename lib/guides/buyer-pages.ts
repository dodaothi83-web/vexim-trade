/**
 * Trang hướng dẫn công khai cho người mua, nhân viên sửa ở CRM, mục Hướng dẫn. Mỗi ngôn ngữ là một
 * bài trong bảng `supplier_guides` với chủ đề riêng và đường dẫn cố định, nên không lẫn vào trung tâm
 * hướng dẫn của nhà cung cấp (nơi đó chỉ đọc GUIDE_TOPICS). Chưa có bài xuất bản thì trang hiện nội
 * dung mặc định ở đây: link từ form RFQ không bao giờ dẫn tới trang trống.
 *
 * Trang ghi giá khởi điểm; nhân viên báo mức chính xác qua WhatsApp, không thu tiền trên website (chủ sàn chốt 25 và 29/12/2026).
 */
import type { SupplierGuide } from "@/lib/types";

export const BUYER_GUIDE_TOPIC = "nguoi-mua";
export const MANAGED_GUIDE_PATH = "/how-it-works/vexim-sourcing";

export type BuyerGuideLang = "en" | "vi";
export type BuyerGuideDraft = Pick<SupplierGuide, "title" | "slug" | "topic" | "summary" | "content" | "sort_order">;

const heading = (id: string, text: string) => ({ id, type: "heading", data: { text, level: 2, align: "left" } });
const list = (id: string, style: "ordered" | "unordered", items: string[]) => ({ id, type: "list", data: { style, items } });
const table = (id: string, content: string[][]) => ({ id, type: "table", data: { rows: content.length, cols: content[0].length, content, hasHeader: true } });
const paragraph = (id: string, text: string) => ({ id, type: "paragraph", data: { text } });
const note = (id: string, text: string) => ({ id, type: "callout", data: { tone: "note", text } });

// Mức phí chủ sàn chốt 25/12/2026. Đổi phí thì sửa cả bảng phí, ô lợi ích và bảng so sánh bên dưới.
const EN = [
  heading("f1", "Fees"),
  table("f2", [
    ["Vexim finds suppliers", "From USD 350 per product"],
    ["You receive", "A list of 3 to 5 suppliers that fit your request, with prices to compare"],
    ["Delivery time", "7 business days after Vexim receives the fee"],
    ["Refund", "Full refund if Vexim cannot deliver the list"],
    ["Payment", "Pay Vexim directly after you agree to the fee. No payment on this website."],
    ["Not included", "Samples and lab testing (fees below), factory audits and goods inspection"],
  ]),
  heading("f3", "Samples and lab testing"),
  table("f4", [
    ["", "Samples sent to you", "Product testing"],
    ["Vexim fee", "From USD 99 each time", "From USD 79 each time"],
    ["Vexim does", "Collects samples from up to 3 suppliers and sends them to you in one parcel", "Chooses a lab, sends the sample and follows up on the result"],
    ["You receive", "Samples to try and compare", "The lab test report"],
    ["You also pay", "Samples, if the supplier charges for them, and shipping. You can use your own DHL or FedEx account.", "The lab fee, and shipping if any"],
  ]),
  paragraph("f5", 'Vexim tells you the total cost first and sends the samples once you have paid in full. Extra costs are charged at the invoiced amount. To order, <a href="https://wa.me/84383154311">message Vexim on WhatsApp</a>.'),
  heading("b1", "What you get"),
  list("b2", "unordered", [
    "<strong>Save time</strong> Vexim finds and contacts suitable suppliers for you.",
    "<strong>Suppliers that fit</strong> Vexim checks each supplier against your specification, quantity and destination.",
    "<strong>Your request is not public</strong> Only Vexim sees your contact details.",
    "<strong>Know the cost first</strong> The supplier search starts from USD 350. Vexim confirms the exact fee before the search starts.",
    "<strong>Easy to follow</strong> See the progress in your account.",
  ]),
  heading("b3", "How it works"),
  list("b4", "ordered", [
    "Write your buying request and tick <strong>Ask Vexim to find suppliers</strong>.",
    "Vexim contacts you on WhatsApp to confirm what you need and the fee.",
    "Once you agree and pay the fee, Vexim starts the supplier search.",
    "You receive the supplier list and contact the suppliers directly.",
  ]),
  heading("b5", "Which option fits you?"),
  table("b6", [
    ["", "Post publicly", "Vexim finds suppliers"],
    ["Cost", "Free", "From USD 350"],
    ["Who finds suppliers", "Suppliers contact you. You check and compare them.", "Vexim finds and checks suppliers for you."],
    ["Your request", "Public, contact details partly hidden", "Not public"],
    ["Who sees your contact details", "Up to 8 suppliers who open your request", "Only Vexim"],
    ["Good for", "Getting quotes from several suppliers", "Saving time, or special requirements"],
  ]),
  note("b7", "You agree on price, payment and delivery with the supplier. Vexim does not sign contracts for you."),
];

const VI = [
  heading("f1", "Biểu phí"),
  table("f2", [
    ["Vexim tìm nhà cung cấp", "Từ 350 USD cho mỗi sản phẩm"],
    ["Bạn nhận được", "Danh sách 3 đến 5 nhà cung cấp phù hợp yêu cầu, kèm giá để so sánh"],
    ["Thời gian", "7 ngày làm việc từ khi Vexim nhận phí"],
    ["Hoàn phí", "Hoàn toàn bộ nếu Vexim không giao được danh sách"],
    ["Thanh toán", "Trả trực tiếp cho Vexim sau khi bạn đồng ý mức phí. Không thanh toán trên website."],
    ["Chưa gồm", "Hàng mẫu và kiểm nghiệm (xem phí bên dưới), kiểm tra nhà máy và kiểm hàng"],
  ]),
  heading("f3", "Hàng mẫu và kiểm nghiệm"),
  table("f4", [
    ["", "Gửi hàng mẫu cho bạn", "Kiểm nghiệm sản phẩm"],
    ["Phí Vexim", "Từ 99 USD mỗi lần", "Từ 79 USD mỗi lần"],
    ["Vexim làm", "Lấy mẫu từ tối đa 3 nhà cung cấp, gom thành một kiện và gửi cho bạn", "Chọn phòng kiểm nghiệm, gửi mẫu và theo dõi kết quả"],
    ["Bạn nhận được", "Hàng mẫu để thử và so sánh", "Phiếu kết quả kiểm nghiệm"],
    ["Bạn trả thêm", "Tiền mẫu, nếu nhà cung cấp tính phí, và cước gửi. Bạn có thể dùng tài khoản DHL hoặc FedEx của mình.", "Phí phòng kiểm nghiệm và cước gửi, nếu có"],
  ]),
  paragraph("f5", 'Vexim báo tổng chi phí trước và gửi mẫu sau khi bạn trả đủ. Các khoản trả thêm tính đúng theo hóa đơn. Để đặt dịch vụ, <a href="https://wa.me/84383154311">nhắn Vexim qua WhatsApp</a>.'),
  heading("b1", "Bạn nhận được gì"),
  list("b2", "unordered", [
    "<strong>Tiết kiệm thời gian</strong> Vexim thay bạn tìm và liên hệ nhà cung cấp phù hợp.",
    "<strong>Đúng nhu cầu</strong> Vexim đối chiếu từng nhà cung cấp với quy cách, số lượng và cảng đích bạn cần.",
    "<strong>Yêu cầu của bạn không đăng công khai</strong> Chỉ Vexim thấy thông tin liên hệ của bạn.",
    "<strong>Biết chi phí trước</strong> Phí tìm nhà cung cấp từ 350 USD. Vexim báo mức phí chính xác trước khi bắt đầu tìm.",
    "<strong>Thuận tiện theo dõi</strong> Xem tiến độ trong tài khoản của bạn.",
  ]),
  heading("b3", "Cách thực hiện"),
  list("b4", "ordered", [
    "Viết yêu cầu mua hàng và chọn ô <strong>Yêu cầu Vexim tìm nhà cung cấp</strong>.",
    "Vexim liên hệ với bạn qua WhatsApp để xác nhận yêu cầu và báo phí.",
    "Khi bạn đồng ý và trả phí, Vexim bắt đầu triển khai tìm kiếm.",
    "Bạn nhận danh sách và liên hệ trực tiếp với nhà cung cấp.",
  ]),
  heading("b5", "Nên chọn cách nào?"),
  table("b6", [
    ["", "Đăng công khai", "Vexim tìm nhà cung cấp"],
    ["Chi phí", "Miễn phí", "Từ 350 USD"],
    ["Ai tìm nhà cung cấp", "Nhà cung cấp liên hệ bạn. Bạn tự kiểm tra và so sánh.", "Vexim tìm và đối chiếu giúp bạn."],
    ["Yêu cầu của bạn", "Công khai, ẩn một phần thông tin liên hệ", "Không công khai"],
    ["Ai thấy thông tin liên hệ", "Tối đa 8 nhà cung cấp mở yêu cầu", "Chỉ Vexim"],
    ["Phù hợp khi", "Bạn muốn nhận báo giá từ nhiều nhà cung cấp", "Bạn cần tiết kiệm thời gian hoặc có yêu cầu riêng"],
  ]),
  note("b7", "Bạn tự thỏa thuận giá, thanh toán và giao hàng với nhà cung cấp. Vexim không ký hợp đồng thay bạn."),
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

/** Mở thẳng phần biểu phí, nằm đầu nội dung trang. */
export const managedFeesHref = (lang: BuyerGuideLang): string => `${managedGuideHref(lang)}#fees`;

/** Ngôn ngữ của một đường dẫn cố định; null nghĩa là slug thường của bài nhà cung cấp. */
export function buyerGuideLang(slug: string): BuyerGuideLang | null {
  return (["en", "vi"] as const).find((lang) => MANAGED_GUIDE[lang].slug === slug) ?? null;
}
