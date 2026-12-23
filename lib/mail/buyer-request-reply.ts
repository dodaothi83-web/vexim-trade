import type { DataStore } from "@/lib/db/types";
import { supplierShortName } from "@/lib/public/supplier-name";
import { rfqChannel } from "@/lib/rfq/channel";
import type { Buyer, Rfq } from "@/lib/types";

/**
 * Nút "AI viết tiếp cận" với người mua đã gửi RFQ trên sàn: Vexim không viết thư thay hai bên.
 * RFQ trực tiếp do nhà cung cấp được chọn trả lời; RFQ chung do nhà cung cấp mở RFQ
 * thẳng trong tài khoản người mua. Chỉ trả ghi chú; chưa có RFQ nào thì trả null để dùng thư
 * tiếp cận cũ. Chỉ đọc dữ liệu; không lưu thư, không đổi trạng thái.
 */
export type BuyerRequestReply = { kind: "direct"; message: string };

export async function buyerRequestReply(store: Pick<DataStore, "listRfqs" | "getSupplier">, buyer: Buyer): Promise<BuyerRequestReply | null> {
  const rfqs = (await store.listRfqs({ buyerId: buyer.id }).catch(() => [] as Rfq[]))
    .filter((r) => r.status !== "spam" && rfqChannel(r) !== "question")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!rfqs.length) return null;

  const open = rfqs.filter((r) => rfqChannel(r) === "sourcing");
  if (open.length) {
    const codes = open.slice(0, 3).map((r) => r.code).join(", ");
    return {
      kind: "direct",
      message: `${codes} là RFQ chung trên bảng. Nhà cung cấp báo giá thẳng trong tài khoản người mua, nên AI không viết thư thay.`,
    };
  }
  const managed = rfqs.filter((r) => rfqChannel(r) === "managed");
  if (managed.length) {
    return {
      kind: "direct",
      message: `${managed.slice(0, 3).map((r) => r.code).join(", ")} là yêu cầu nhờ Vexim tìm. Người phụ trách tư vấn trực tiếp ở mục RFQ qua Vexim, nên AI không viết thư thay.`,
    };
  }
  const supplierIds = [...new Set(rfqs.flatMap((r) => r.preferred_supplier_ids ?? []))];
  const names = (
    await Promise.all(supplierIds.slice(0, 3).map((id) => store.getSupplier(id).catch(() => null)))
  )
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .map((s) => supplierShortName(s));
  const codes = rfqs.slice(0, 3).map((r) => r.code).join(", ");
  const who = names.length ? names.join(", ") : "nhà cung cấp người mua đã chọn";
  return {
    kind: "direct",
    message: `${codes} đã gửi thẳng tới ${who}. Nhà cung cấp trả lời trong tài khoản người mua, nên AI không viết thư báo giá thay.`,
  };
}
