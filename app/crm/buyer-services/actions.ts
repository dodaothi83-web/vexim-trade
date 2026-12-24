"use server";

import { revalidatePath } from "next/cache";

import { getSession } from "@/lib/auth/session";
import { parseBuyerService } from "@/lib/buyer-services";
import { getStore } from "@/lib/db";
import { MANAGED_GUIDE_PATH } from "@/lib/guides/buyer-pages";
import type { BuyerServiceInput } from "@/lib/types";

export type BuyerServiceResult = { ok: boolean; message: string; draft?: BuyerServiceInput } | null;

async function requireAdmin() {
  const session = await getSession();
  return session?.role === "admin" ? session : null;
}

function refresh() {
  revalidatePath("/crm/buyer-services");
  revalidatePath(MANAGED_GUIDE_PATH);
}

/** Thêm (id rỗng) hoặc sửa một dịch vụ. Lưu lỗi thì trả lại nội dung vừa nhập để không phải gõ lại. */
export async function saveBuyerServiceAction(_previous: BuyerServiceResult, form: FormData): Promise<BuyerServiceResult> {
  const session = await requireAdmin();
  if (!session) return { ok: false, message: "Chỉ quản trị viên được sửa dịch vụ." };
  const parsed = parseBuyerService(form);
  if (!parsed.ok) return { ok: false, message: parsed.message, draft: rawDraft(form) };
  const id = String(form.get("id") ?? "");
  const store = getStore();
  try {
    const before = id ? (await store.listBuyerServices()).find((s) => s.id === id) ?? null : null;
    if (id && !before) return { ok: false, message: "Dịch vụ này đã bị xoá. Tải lại trang." };
    const saved = id ? await store.updateBuyerService(id, parsed.input) : await store.createBuyerService(parsed.input);
    await store.addAuditLog({ actor_id: session.uid, actor_email: session.email, entity: "buyer_service", entity_id: saved.id,
      action: id ? "updated" : "created", before: before && { ...before }, after: { ...parsed.input } }).catch((error) => console.error("[buyer-services] audit", error));
  } catch (error) {
    console.error("[buyer-services] save", error);
    return { ok: false, message: "Chưa lưu được dịch vụ. Thử lại sau ít phút.", draft: rawDraft(form) };
  }
  refresh();
  return { ok: true, message: parsed.input.is_visible ? "Đã lưu. Dịch vụ đang hiện với người mua." : "Đã lưu. Dịch vụ đang ẩn." };
}

export async function deleteBuyerServiceAction(form: FormData): Promise<void> {
  const session = await requireAdmin();
  if (!session) return;
  const id = String(form.get("id") ?? "");
  const store = getStore();
  const before = (await store.listBuyerServices()).find((s) => s.id === id);
  if (!before) return;
  await store.deleteBuyerService(id);
  await store.addAuditLog({ actor_id: session.uid, actor_email: session.email, entity: "buyer_service", entity_id: id,
    action: "deleted", before: { ...before }, after: null }).catch((error) => console.error("[buyer-services] audit", error));
  refresh();
}

function rawDraft(form: FormData): BuyerServiceInput {
  const text = (key: string) => String(form.get(key) ?? "");
  return { name_en: text("name_en"), name_vi: text("name_vi"), description_en: text("description_en"), description_vi: text("description_vi"),
    price_en: text("price_en"), price_vi: text("price_vi"), sort_order: Number(text("sort_order")) || 0, is_visible: form.get("is_visible") === "yes" };
}
