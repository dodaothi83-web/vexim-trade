import { randomUUID } from "node:crypto";

import type { Post } from "@/lib/types";
import type { DataStore } from "@/lib/db/types";
import { getStore } from "@/lib/db";
import { runStudioAi, type StudioAiRequest, type StudioAiResult } from "@/lib/ai/studio-openai";
import { runDeterministicChecks } from "@/lib/content-studio/editorial-rules";
import { buildReviewInput } from "@/lib/content-studio/editorial-service";
import {
  BLOCK_EDIT_INSTRUCTIONS, BLOCK_EDIT_LABELS, BLOCK_EDIT_OPS, BLOCK_EDIT_SCHEMA, blockText, buildBlockEditInput,
  missingCommercialData, newNumericClaims, parseBlockEditOutput, replaceBlockText, type BlockEditOp,
} from "@/lib/content-studio/block-edit";

export interface BlockEditProposal {
  id: string;
  block_id: string;
  op: BlockEditOp;
  original: string;
  proposed: string;
  new_facts: string[];
  numeric_new: string[];
  status: "pending" | "applied" | "kept";
  created_at: string;
  created_by: string;
}

export type BlockEditResult = { ok: true; proposal: BlockEditProposal } | { ok: false; message: string };
export type BlockApplyResult = { ok: true } | { ok: false; message: string };

export interface BlockEditDeps {
  store?: DataStore;
  runAi?: (req: StudioAiRequest) => Promise<StudioAiResult>;
  fetchImpl?: typeof fetch;
  apiKey?: string;
  now?: Date;
}

const PENDING_LIMIT = 20;

function reviewOf(post: Post): Record<string, unknown> {
  return (post.ai_review ?? {}) as Record<string, unknown>;
}

function proposalsOf(post: Post): BlockEditProposal[] {
  const list = reviewOf(post).block_edits;
  return Array.isArray(list) ? (list as BlockEditProposal[]) : [];
}

/** Lớp 1 không được xấu đi: đề xuất không được làm xuất hiện lỗi chặn mới. */
async function introducesNewBlock(post: Post, blockId: string, proposed: string, store: DataStore): Promise<string | null> {
  const before = runDeterministicChecks((await buildReviewInput(post, store)).input);
  const content = replaceBlockText(post.content, blockId, proposed);
  if (content === null) return "Không tìm thấy đoạn cần sửa.";
  const after = runDeterministicChecks((await buildReviewInput({ ...post, content }, store)).input);
  const beforeCodes = new Set(before.filter((i) => i.severity === "BLOCK").map((i) => i.code));
  const fresh = after.find((i) => i.severity === "BLOCK" && !beforeCodes.has(i.code));
  return fresh ? `Đề xuất gây ra lỗi chặn mới: ${fresh.explanation}` : null;
}

/**
 * Tạo đề xuất cho một khối. Không thay đổi nội dung bài. Một khối chỉ có một đề xuất đang chờ;
 * đề xuất mới thay đề xuất cũ của cùng khối.
 */
export async function proposeBlockEdit(
  postId: string,
  blockId: string,
  op: string,
  actor: { email: string; name: string | null },
  deps: BlockEditDeps = {},
): Promise<BlockEditResult> {
  const store = deps.store ?? getStore();
  if (!(BLOCK_EDIT_OPS as readonly string[]).includes(op)) return { ok: false, message: "Thao tác không được hỗ trợ." };
  const editOp = op as BlockEditOp;
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bài viết." };
  const original = blockText(post.content, blockId);
  if (original === null) return { ok: false, message: "Đoạn này không thể chỉnh sửa bằng AI." };
  if (!original.trim()) return { ok: false, message: "Đoạn trống, không có gì để sửa." };

  const req: StudioAiRequest = {
    feature: "writing",
    instructions: BLOCK_EDIT_INSTRUCTIONS[editOp],
    input: buildBlockEditInput({ op: editOp, text: original, title: post.title }),
    schemaName: "block_edit",
    schema: BLOCK_EDIT_SCHEMA as unknown as Record<string, unknown>,
    maxOutputTokens: 800,
    postId,
    actorName: actor.name,
  };
  const ai = await (deps.runAi
    ? deps.runAi(req)
    : runStudioAi(req, { store, fetchImpl: deps.fetchImpl, apiKey: deps.apiKey }));
  if (!ai.ok) return { ok: false, message: ai.message };

  const parsed = parseBlockEditOutput(ai.text, original);
  if (!parsed.ok) return { ok: false, message: `Đề xuất không đạt kiểm tra: ${parsed.reason}` };
  const proposed = parsed.value.text;

  const lost = missingCommercialData(original, proposed);
  if (lost.length) return { ok: false, message: `Đề xuất làm mất số liệu thương mại (${lost.join(", ")}). Không lưu.` };

  const blocked = await introducesNewBlock(post, blockId, proposed, store);
  if (blocked) return { ok: false, message: blocked };

  const proposal: BlockEditProposal = {
    id: randomUUID(),
    block_id: blockId,
    op: editOp,
    original,
    proposed,
    new_facts: parsed.value.new_facts,
    numeric_new: newNumericClaims(original, proposed),
    status: "pending",
    created_at: (deps.now ?? new Date()).toISOString(),
    created_by: actor.email,
  };
  const others = proposalsOf(post).filter((p) => !(p.block_id === blockId && p.status === "pending"));
  const list = [...others, proposal].slice(-PENDING_LIMIT);
  await store.updatePost(postId, { ai_review: { ...reviewOf(post), block_edits: list } });
  return { ok: true, proposal };
}

/**
 * Áp dụng đề xuất: chỉ thay đúng khối đó. Khẳng định và số liệu mới được thêm vào danh sách claim
 * với trạng thái UNVERIFIED, nên phải được kiểm tra lại. Vân tay nội dung đổi, nên duyệt cũ mất hiệu lực.
 */
export async function applyBlockEdit(
  postId: string,
  proposalId: string,
  deps: { store?: DataStore } = {},
): Promise<BlockApplyResult> {
  const store = deps.store ?? getStore();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bài viết." };
  const proposal = proposalsOf(post).find((p) => p.id === proposalId);
  if (!proposal || proposal.status !== "pending") return { ok: false, message: "Đề xuất không còn hiệu lực." };
  if (blockText(post.content, proposal.block_id) !== proposal.original) {
    return { ok: false, message: "Đoạn đã thay đổi sau khi có đề xuất. Hãy tạo đề xuất mới." };
  }
  const content = replaceBlockText(post.content, proposal.block_id, proposal.proposed);
  if (content === null) return { ok: false, message: "Không tìm thấy đoạn cần sửa." };

  const review = reviewOf(post);
  const existingClaims = Array.isArray(review.claims) ? (review.claims as Record<string, unknown>[]) : [];
  const added = [
    ...proposal.new_facts.map((statement) => ({ statement, source_id: "", scope: "", status: "UNVERIFIED", origin: "block_edit" })),
    ...proposal.numeric_new.map((n) => ({ statement: `Số liệu mới trong đoạn đã sửa: ${n}`, source_id: "", scope: "", status: "UNVERIFIED", origin: "block_edit" })),
  ];
  const block_edits = proposalsOf(post).map((p) => (p.id === proposalId ? { ...p, status: "applied" as const } : p));
  await store.updatePost(postId, {
    content,
    ai_review: { ...review, claims: [...existingClaims, ...added], block_edits },
  });
  return { ok: true };
}

/** Giữ nguyên: đánh dấu đề xuất đã bỏ, nội dung không đổi. */
export async function keepBlockEdit(postId: string, proposalId: string, deps: { store?: DataStore } = {}): Promise<BlockApplyResult> {
  const store = deps.store ?? getStore();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bài viết." };
  const list = proposalsOf(post);
  if (!list.some((p) => p.id === proposalId && p.status === "pending")) return { ok: false, message: "Đề xuất không còn hiệu lực." };
  const block_edits = list.map((p) => (p.id === proposalId ? { ...p, status: "kept" as const } : p));
  await store.updatePost(postId, { ai_review: { ...reviewOf(post), block_edits } });
  return { ok: true };
}

export { BLOCK_EDIT_LABELS };
