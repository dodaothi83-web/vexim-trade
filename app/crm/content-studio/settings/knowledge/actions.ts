"use server";

import { revalidatePath } from "next/cache";

import { getStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { applyProposal, previewProposal, requestProposal, type JobView, type ProposalFailure } from "@/lib/content-knowledge/ai-proposal-service";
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

/* ---------- Đề xuất tri thức bằng AI (Phase 4B.2C nhóm 4). Mỗi hành động đều kiểm quyền ở lớp dịch vụ. ---------- */


const PROPOSAL_FAILED = "Chưa xử lý được yêu cầu. Vui lòng thử lại.";

function proposalDeps() {
  return {
    store: getStore(),
    audit: async ({ action, entityId, actor, after }: { action: string; entityId: string; actor: string; after: Record<string, unknown> }) => {
      await getStore().addAuditLog({ actor_email: actor, entity: "category_knowledge", entity_id: entityId, action, after }).catch(() => undefined);
    },
  };
}

async function currentActor() {
  const s = await getSession();
  return s ? { email: s.email, role: s.role } : null;
}

export async function previewAiProposalAction(categoryId: string, scope: string, group: string | null) {
  try {
    return await previewProposal(proposalDeps(), await currentActor(), { categoryId, scope, group });
  } catch {
    return { ok: false as const, code: "ai_failed" as const, message: PROPOSAL_FAILED };
  }
}

export async function requestAiProposalAction(
  categoryId: string, scope: string, group: string | null, requestId: string,
): Promise<{ ok: true; job: JobView; reused: boolean } | ProposalFailure> {
  try {
    const out = await requestProposal(proposalDeps(), await currentActor(), { categoryId, scope, group, requestId });
    revalidatePath(`/crm/content-studio/settings/knowledge/${categoryId}`);
    return out;
  } catch {
    return { ok: false, code: "ai_failed", message: PROPOSAL_FAILED };
  }
}

export async function applyAiProposalAction(categoryId: string, jobId: string, itemIds: string[], edits?: Record<string, { title?: string; text?: string }>) {
  try {
    const out = await applyProposal(proposalDeps(), await currentActor(), { categoryId, jobId, itemIds, edits });
    if (out.ok) revalidatePath(`/crm/content-studio/settings/knowledge/${categoryId}`);
    return out;
  } catch {
    return { ok: false as const, code: "draft_failed" as const, message: PROPOSAL_FAILED };
  }
}
