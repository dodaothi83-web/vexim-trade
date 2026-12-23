import type { DataStore } from "@/lib/db/types";
import { rfqChannel } from "./channel";

/** CRM may read direct RFQs for support/disputes, never process them. Keep this
 * check inside every staff action: hiding controls alone is not authorization.
 */
export async function assertStaffMayProcessRfq(store: DataStore, rfqId: string) {
  const rfq = await store.getRfq(rfqId);
  if (!rfq) throw new Error("RFQ không tồn tại.");
  if (rfqChannel(rfq) !== "sourcing") {
    throw new Error("Chỉ RFQ chung mới có việc duyệt đăng; RFQ trực tiếp chỉ được xem trong CRM.");
  }
  return rfq;
}

/** RFQ nhờ Vexim tìm: nhân viên xử lý ở /crm/managed-rfqs. Không dùng cho RFQ công khai hay trực tiếp. */
export async function assertStaffMayHandleManagedRfq(store: DataStore, rfqId: string) {
  const rfq = await store.getRfq(rfqId);
  if (!rfq || rfqChannel(rfq) !== "managed") throw new Error("Không tìm thấy yêu cầu nhờ Vexim tìm.");
  return rfq;
}
