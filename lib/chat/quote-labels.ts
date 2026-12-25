/** Chữ của form "Báo giá" trong ô chat (phía nhà cung cấp). Giữ ngắn: form nằm ngay trên ô nhập tin. */
export const CHAT_QUOTE_LABELS = {
  vi: {
    more: "Thêm", open: "Báo giá", revise: "Sửa báo giá", title: "Báo giá cho {code}", rfq: "Báo giá cho RFQ", close: "Đóng",
    price: "Giá *", currency: "Tiền tệ", unit: "Đơn vị *", incoterm: "Incoterm", leadTime: "Thời gian giao hàng (ngày) *",
    validUntil: "Hiệu lực đến *", moq: "Số lượng đặt tối thiểu (MOQ)", moqPlaceholder: "Ví dụ: 1 container 20ft",
    payment: "Điều kiện thanh toán bạn chấp nhận", paymentNotSure: "Chưa rõ, thương lượng sau", paymentWanted: "Người mua muốn: {terms}",
    note: "Lời nhắn cho người mua", notePlaceholder: "Quy cách, đóng gói, ghi chú thanh toán…",
    follow: "Báo ngay qua email", followHint: "Mỗi tin người mua gửi, bạn nhận email và thông báo trong cổng ngay, không chờ gộp. Báo giá đầu tự bật.", followFailed: "Chưa đổi được. Hãy thử lại.",
    files: "Tài liệu (bảng giá, COA, ảnh) gửi bằng nút + cạnh ô nhập tin.",
    submit: "Gửi báo giá", sending: "Đang gửi…",
    sent: "Đã gửi báo giá. Người mua nhận email và thấy báo giá trong tài khoản.",
    errors: {
      price: "Nhập giá lớn hơn 0, tối đa 4 chữ số thập phân.", currency: "Chọn tiền tệ.", unit: "Nhập đơn vị, tối đa 20 ký tự.",
      incoterm: "Chọn Incoterm.", leadTime: "Thời gian giao hàng từ 1 đến 365 ngày.", validUntil: "Chọn ngày hiệu lực từ hôm nay tới 12 tháng tới.",
      payment: "Chọn điều kiện thanh toán trong danh sách.", paymentNote: "Ghi rõ điều kiện thanh toán trong lời nhắn cho người mua.",
      moq: "MOQ tối đa 60 ký tự, không kèm liên hệ.", buyerNote: "Lời nhắn tối đa 1000 ký tự, không kèm email, điện thoại hay đường dẫn.",
      closed: "RFQ này đã đổi hoặc đã đóng. Tải lại trang để xem trạng thái mới.",
      unavailable: "Cuộc chat này không gửi báo giá được nữa.", unknown: "Chưa gửi được báo giá. Hãy thử lại.",
    },
  },
  en: {
    more: "More", open: "Send quote", revise: "Revise quote", title: "Quote for {code}", rfq: "RFQ to quote", close: "Close",
    price: "Price *", currency: "Currency", unit: "Unit *", incoterm: "Incoterm", leadTime: "Lead time (days) *",
    validUntil: "Valid until *", moq: "Minimum order (MOQ)", moqPlaceholder: "e.g. 1 x 20ft container",
    payment: "Payment terms you accept", paymentNotSure: "Not sure yet, agree later", paymentWanted: "The buyer prefers: {terms}",
    note: "Message to the buyer", notePlaceholder: "Specification, packing, payment details…",
    follow: "Email me right away", followHint: "Get an email and a portal notice for every message from this buyer, without waiting for the digest. Turned on with your first quote.", followFailed: "Could not change this. Please try again.",
    files: "Send files (price list, COA, photos) with the + button next to the message box.",
    submit: "Send quote", sending: "Sending…",
    sent: "Quote sent. The buyer gets an email and sees it in their account.",
    errors: {
      price: "Enter a price greater than 0, with up to 4 decimals.", currency: "Choose a currency.", unit: "Enter a unit of up to 20 characters.",
      incoterm: "Choose an Incoterm.", leadTime: "Lead time must be between 1 and 365 days.", validUntil: "Choose a date from today up to 12 months ahead.",
      payment: "Choose payment terms from the list.", paymentNote: "Describe your payment terms in the message to the buyer.",
      moq: "Keep the MOQ under 60 characters, without contact details.", buyerNote: "Keep the message under 1000 characters, without email, phone or links.",
      closed: "This RFQ changed or closed. Refresh the page to see its latest status.",
      unavailable: "Quotes can no longer be sent in this chat.", unknown: "Could not send the quote. Please try again.",
    },
  },
} as const;

export type ChatQuoteLabels = (typeof CHAT_QUOTE_LABELS)["vi"] | (typeof CHAT_QUOTE_LABELS)["en"];
export type ChatQuoteErrorKey = keyof ChatQuoteLabels["errors"];
