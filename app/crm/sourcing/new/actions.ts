"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getStore } from "@/lib/db";
import { guard, getSession } from "@/lib/auth/session";
import { createStaffRfq, staffIntakeOf, type StaffRfqInput } from "@/lib/rfq/staff-create";
import { sendBuyerConfirmRequest, sendRfqAckBuyer } from "@/lib/email/rfq";
import { awaitingBuyerConfirm } from "@/lib/rfq/buyer-contact";
import { afterResponse } from "@/lib/rfq/background";
import { scheduleRfqEnrichment } from "@/lib/rfq/enrich";

export type StaffRfqFormState = { error: string | null };

const TEXT_FIELDS = [
  "company", "contact_name", "email", "phone", "country", "product_name", "product_text", "category_slug", "grade", "packaging",
  "certifications", "quantity", "unit", "frequency", "destination_country", "destination_port", "incoterm",
  "shipment_month", "shipping_method", "payment_terms", "target_price", "target_price_currency", "target_price_unit", "notes",
  "channel", "source_url", "source_posted_on", "intake_note", "website", "business_type", "board_display", "buyer_volume_note",
] as const;

/** Nhân viên tạo RFQ thay người mua. RFQ chung lên bảng sau khi duyệt; chưa có người mua xác nhận thì bài mang nhãn và chưa mở được. */
export async function createStaffRfqAction(_prev: StaffRfqFormState, fd: FormData): Promise<StaffRfqFormState> {
  const denied = await guard("rfq.manage");
  if (denied) return { error: denied.message };
  const actor = await getSession();
  if (!actor) return { error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  const input = Object.fromEntries(TEXT_FIELDS.map((key) => [key, String(fd.get(key) ?? "").slice(0, 5000)])) as Record<(typeof TEXT_FIELDS)[number], string>;
  const store = getStore();
  let result: Awaited<ReturnType<typeof createStaffRfq>>;
  try {
    result = await createStaffRfq(store, { ...input, send_ack: fd.get("send_ack") === "on", contact_agreed: fd.get("contact_agreed") === "on" } satisfies StaffRfqInput,
      // Hồ sơ người mua ghi phụ trách theo TÊN (lib/auth/scope.ts). Người không phải sale thì để trống cho quản trị viên phân công.
      { id: actor.uid, email: actor.email, ownerName: actor.role === "sale" ? actor.name?.trim() || null : null });
  } catch (error) {
    console.error("[rfq] staff create failed", error);
    return { error: "Chưa lưu được RFQ. Vui lòng thử lại sau ít phút." };
  }
  if (!result.ok) return { error: result.error };
  const { rfq, buyer } = result;
  // Email xác nhận chỉ gửi khi nhân viên chọn; người mua xem báo giá bằng cách đăng nhập email này.
  if (fd.get("send_ack") === "on") await afterResponse("buyer acknowledgement", async () => {
    if (awaitingBuyerConfirm(rfq)) await sendBuyerConfirmRequest({ rfq, buyer, sourceUrl: staffIntakeOf(rfq)?.source_url ?? null });
    else await sendRfqAckBuyer({ rfq, buyer });
  });
  try {
    scheduleRfqEnrichment({ rfqId: rfq.id, productText: rfq.product_text, message: null, categorySlug: input.category_slug || null,
      allowedCategories: input.category_slug ? [input.category_slug] : [], store });
  } catch (error) {
    console.warn("[rfq] enrichment skipped for staff RFQ", error);
  }
  revalidatePath("/crm/sourcing");
  revalidatePath("/crm", "layout");
  redirect(`/crm/rfqs/${encodeURIComponent(rfq.id)}?created=1`);
}
