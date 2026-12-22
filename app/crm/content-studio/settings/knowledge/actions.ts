"use server";

import { revalidatePath } from "next/cache";

import { getStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import * as h from "./handlers";
import type { KnowledgeActionResult, KnowledgeDeps } from "./handlers";

export type { KnowledgeActionResult } from "./handlers";

/** Vỏ server action: lấy phiên và revalidate. Toàn bộ logic kiểm tra nằm trong handlers.ts. */
function deps(): KnowledgeDeps {
  return {
    getActor: async () => {
      const s = await getSession();
      return s ? { email: s.email, role: s.role } : null;
    },
    store: getStore(),
    audit: async ({ action, entityId, actor, after }) => {
      await getStore().addAuditLog({ actor_email: actor, entity: "category_knowledge", entity_id: entityId, action, after }).catch(() => undefined);
    },
    refresh: (categoryId) => {
      revalidatePath("/crm/content-studio/settings");
      revalidatePath("/crm/content-studio/settings/knowledge");
      if (categoryId) revalidatePath(`/crm/content-studio/settings/knowledge/${categoryId}`);
    },
  };
}

export async function saveKnowledgeDraftAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  return h.saveDraft(deps(), formData);
}
export async function submitKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  return h.submitDraft(deps(), formData);
}
export async function approveKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  return h.approveDraft(deps(), formData);
}
export async function rejectKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  return h.rejectDraft(deps(), formData);
}
export async function archiveKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  return h.archiveVersion(deps(), formData);
}
export async function restoreKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  return h.restoreVersion(deps(), formData);
}
