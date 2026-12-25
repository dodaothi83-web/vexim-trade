"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { sendBuyerConfirmRequest } from "@/lib/email/rfq";
import { awaitingBuyerConfirm } from "@/lib/rfq/buyer-contact";
import { CONFIRM_RESEND_MS, lastConfirmMail } from "@/lib/rfq/confirm-mail";
import { staffIntakeOf } from "@/lib/rfq/staff-create";
import { assertStaffMayProcessRfq } from "@/lib/rfq/staff-access";

/** Gửi (lại) email mời người mua xác nhận RFQ Vexim nhập. Cách lần gửi trước ít nhất 3 ngày. */
export async function sendBuyerConfirmAction(fd: FormData) {
  if (await guard("rfq.manage")) redirect("/crm/dashboard");
  const rfqId = String(fd.get("rfq_id") ?? "");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, rfqId);
  const back = (state: string) => redirect(`/crm/rfqs/${encodeURIComponent(rfq.id)}?confirm=${state}`);
  if (!awaitingBuyerConfirm(rfq) || ["won", "lost", "spam"].includes(rfq.status) || !rfq.buyer_id) back("closed");
  const buyer = await store.getBuyer(rfq.buyer_id!);
  if (!buyer?.email) back("failed");
  const last = lastConfirmMail(await store.listMessagesForRfq(rfq.id));
  if (last && Date.now() - Date.parse(last) < CONFIRM_RESEND_MS) back("recent");
  const result = await sendBuyerConfirmRequest({ rfq, buyer: buyer!, sourceUrl: staffIntakeOf(rfq)?.source_url ?? null }).catch((error) => {
    console.error("[rfq] confirm request failed", error);
    return { ok: false };
  });
  const session = await getSession();
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfq.id,
    action: "buyer_confirm_requested", before: null, after: { ok: result.ok } }).catch(() => undefined);
  revalidatePath(`/crm/rfqs/${rfq.id}`);
  back(result.ok ? "sent" : "failed");
}
