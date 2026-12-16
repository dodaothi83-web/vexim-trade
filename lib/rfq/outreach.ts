/** Email báo nhà cung cấp có RFQ trực tiếp trong cổng. Chỉ thông báo kèm link, không có nội dung RFQ. */
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";
import type { Rfq, Supplier } from "@/lib/types";

/** No RFQ contents, buyer identity or Reply-To route ever leave in a notification. */
export function buildRfqSupplierEmail(input: { rfq: Rfq; supplier: Supplier; deadline: Date; portalUrl: string }) {
  const { rfq, portalUrl } = input;
  const subject = `[${rfq.code}] Có yêu cầu báo giá trong cổng nhà cung cấp`;
  const body = `<p>Một yêu cầu báo giá mới đã được lưu trong cổng nhà cung cấp Vexim Trade.</p>
    <p><a href="${escapeHtml(portalUrl)}">Đăng nhập để xem yêu cầu và gửi báo giá</a></p>
    <p>Chỉ báo giá và tin nhắn gửi trên cổng mới được ghi nhận. Email này chỉ để thông báo, không nhận báo giá hay trả lời.</p>`;
  return { subject, html: wrapPlainEmail({ title: escapeHtml(subject), body }),
    text: `${subject}\n${portalUrl}\nĐăng nhập để xem và gửi báo giá. Email này chỉ thông báo.` };
}
