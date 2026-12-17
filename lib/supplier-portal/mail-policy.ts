/**
 * Thư hệ thống tự gửi cho nhà cung cấp (17/12/2026, chủ sàn duyệt).
 *
 * Nhà cung cấp phản ánh bị nhắc xác thực và nhắc "lâu không vào" quá nhiều trong khi sàn chưa có
 * nhiều RFQ (194 thư nhắc so với 5 thư về RFQ tới 17/12/2026). Chỉ gửi thư khi có việc thật:
 * bài mới theo ngành, người mua nhắn hoặc đang chờ trả lời, kết quả duyệt, RFQ.
 *
 * - Thư nhắc hoàn thiện xác thực: tắt. Xác thực là tuỳ chọn; nhà cung cấp tự vào Trung tâm xác thực khi cần.
 * - Thư lâu không vào cổng: chỉ gửi khi có người mua đang chờ trả lời tin nhắn.
 *
 * Bật lại thì đổi hằng số ở đây; code gửi thư và giới hạn tần suất vẫn giữ nguyên.
 */
export const SUPPLIER_VERIFICATION_REMINDERS_ENABLED = false;
export const SUPPLIER_INACTIVITY_ONLY_WHEN_BUYER_WAITING = true;
