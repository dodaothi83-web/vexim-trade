"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { canOwnRfq } from "@/lib/rfq/assignees";
import { assertStaffMayHandleManagedRfq } from "@/lib/rfq/staff-access";
import { MANAGED_NOTE_MAX, MANAGED_STAGE_LABEL, checkManagedMove, managedRfqStatus, managedStage, type ManagedStage } from "@/lib/rfq/managed";

type Specs = Record<string, unknown>;

async function begin(fd: FormData) {
  if (await guard("rfq.manage")) redirect("/crm/dashboard");
  const id = String(fd.get("rfq_id") ?? "");
  const store = getStore();
  return { id, store, session: await getSession(), rfq: await assertStaffMayHandleManagedRfq(store, id) };
}

function withNote(specs: Specs, author: string, text: string): Specs {
  if (!text) return specs;
  const at = new Date().toLocaleString("vi-VN", { hour12: false, timeZone: "Asia/Ho_Chi_Minh" });
  const line = `[${at}] ${author}: ${text}`;
  const old = specs.notes_internal;
  return { ...specs, notes_internal: typeof old === "string" && old ? `${old}\n${line}` : line };
}

function done(id: string, notice: string): never {
  revalidatePath("/crm", "layout");
  revalidatePath(`/buyer/account/requests/${id}`);
  redirect(`/crm/managed-rfqs/${encodeURIComponent(id)}?notice=${notice}`);
}

/** Chuyển giai đoạn. Nhận tiền và tìm nguồn làm ngoài hệ thống; ở đây ghi lại ai xác nhận, lúc nào, căn cứ gì. */
export async function moveManagedStageAction(fd: FormData) {
  const { id, store, session, rfq } = await begin(fd);
  const to = String(fd.get("to") ?? "");
  const note = String(fd.get("note") ?? "").replace(/\s+/g, " ").trim().slice(0, MANAGED_NOTE_MAX);
  const current = managedStage(rfq);
  const error = checkManagedMove(current, String(fd.get("from") ?? ""), to, note);
  if (error) redirect(`/crm/managed-rfqs/${encodeURIComponent(id)}?notice=${error}`);
  const stage = to as ManagedStage;
  const at = new Date().toISOString();
  const author = session?.name?.trim() || session?.email || "Không rõ";
  const specs = withNote({ ...((rfq.specs ?? {}) as Specs), managed: { stage, at } }, author,
    `${MANAGED_STAGE_LABEL[current]} → ${MANAGED_STAGE_LABEL[stage]}${note ? `. ${note}` : ""}`);
  await store.updateRfq(id, {
    specs, status: managedRfqStatus(stage),
    ...(stage === "closed" ? { closed_reason: note } : {}),
  });
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: id,
    action: "managed_stage", before: { stage: current, status: rfq.status }, after: { stage, note: note || null } });
  done(id, "moved");
}

export async function addManagedNoteAction(fd: FormData) {
  const { id, store, session, rfq } = await begin(fd);
  const note = String(fd.get("note") ?? "").trim().slice(0, MANAGED_NOTE_MAX);
  if (note) await store.updateRfq(id, { specs: withNote((rfq.specs ?? {}) as Specs, session?.name?.trim() || session?.email || "Không rõ", note) });
  done(id, "noted");
}

export async function assignManagedRfqAction(fd: FormData) {
  const { id, store, session, rfq } = await begin(fd);
  const to = String(fd.get("to") ?? "").trim();
  if (to) {
    const target = await store.getUser(to).catch(() => null);
    if (!target || !canOwnRfq(target)) redirect(`/crm/managed-rfqs/${encodeURIComponent(id)}?notice=invalid`);
  }
  await store.updateRfq(id, { assigned_to: to || null });
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: id,
    action: to ? "assign" : "unassign", before: { assigned_to: rfq.assigned_to }, after: { assigned_to: to || null } });
  done(id, "assigned");
}
