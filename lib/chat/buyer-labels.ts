import type { ChatLabels } from "@/components/chat/chat-workspace";

/** Nhãn khung chat phía người mua: dùng ở trang Tin nhắn và cửa sổ chat trên trang sản phẩm. */
export const BUYER_CHAT_LABELS: Record<"en" | "vi", ChatLabels> = {
  en: {
    title: "Messages", empty: "No messages yet",
    emptyHint: "Click Chat with supplier on any product page to start a conversation with the supplier.",
    pick: "Choose a conversation to read and reply.", placeholder: "Type your message…", send: "Send",
    back: "Back to conversations", about: "Product", unread: "Unread",
    failed: "Message not sent. Please try again.", rateLimited: "You are sending too fast. Wait a few minutes and try again.",
    tooLong: "The message is too long (maximum 4,000 characters).", loadError: "Could not load this conversation. Reload the page to try again.",
    enterHint: "Enter to send, Shift + Enter for a new line.",
    notice: "You get an email when the supplier replies. Your contact details are shared only if you agreed to it.",
    attached: "Asking about", removeAttached: "Remove product", quickTitle: "Start with a common question",
    newConversation: "New conversation", newMessages: "New messages", productUnavailable: "This product cannot receive messages right now.",
    followUp: "No reply from this supplier yet. Vexim is contacting them for you, and you will get an email when they answer.",
    followUpAction: "Need it sooner? Post a buying request",
    contactBlocked: "Remove the email, phone number or website. Use Share contact on the quote when you want this supplier to reach you.",
    translated: "Translated automatically", seeOriginal: "See original", seeTranslation: "See translation",
  },
  vi: {
    title: "Tin nhắn", empty: "Chưa có tin nhắn",
    emptyHint: "Bấm Chat with supplier trên trang sản phẩm để bắt đầu trò chuyện với nhà cung cấp.",
    pick: "Chọn một cuộc trò chuyện để đọc và trả lời.", placeholder: "Nhập tin nhắn…", send: "Gửi",
    back: "Quay lại danh sách", about: "Sản phẩm", unread: "Chưa đọc",
    failed: "Chưa gửi được tin. Hãy thử lại.", rateLimited: "Bạn đang gửi quá nhanh. Đợi vài phút rồi thử lại.",
    tooLong: "Tin nhắn quá dài (tối đa 4.000 ký tự).", loadError: "Chưa tải được cuộc trò chuyện. Tải lại trang để thử lại.",
    enterHint: "Enter để gửi, Shift + Enter để xuống dòng.",
    notice: "Bạn nhận email khi nhà cung cấp trả lời. Liên hệ của bạn chỉ được chia sẻ khi bạn đã đồng ý.",
    attached: "Đang hỏi về", removeAttached: "Bỏ sản phẩm", quickTitle: "Bắt đầu bằng câu hỏi hay gặp",
    newConversation: "Cuộc trò chuyện mới", newMessages: "Tin nhắn mới", productUnavailable: "Sản phẩm này hiện chưa nhận tin nhắn.",
    followUp: "Nhà cung cấp chưa trả lời. Vexim đang liên hệ họ giúp bạn, bạn sẽ nhận email khi họ trả lời.",
    followUpAction: "Cần sớm hơn? Đăng yêu cầu mua hàng",
    contactBlocked: "Hãy bỏ email, số điện thoại hoặc website. Bấm Chia sẻ liên hệ trên báo giá khi bạn muốn nhà cung cấp liên hệ.",
    translated: "Đã dịch tự động", seeOriginal: "Xem bản gốc", seeTranslation: "Xem bản dịch",
  },
};
