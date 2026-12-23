/**
 * Hợp nhất kế thừa tri thức theo chuỗi danh mục (gốc → lá).
 *
 * Quy tắc theo loại mục (ghi rõ để biên tập viên hiểu):
 * - Tổng quan: danh mục gần nhất có nội dung được dùng; không ghép.
 * - Thuật ngữ: cùng tên, định nghĩa con được coi là tinh chỉnh (refined); mục được bảo vệ không bị bỏ bảo vệ.
 * - Danh sách câu hỏi, ưu tiên, rủi ro, checklist: nối và khử trùng lặp, giữ nguồn gốc.
 * - Đơn vị, tiêu chí so sánh, ghi chú thuộc tính, yêu cầu bằng chứng, nguồn, hướng dẫn ảnh:
 *   cùng khóa nhưng khác nội dung → xung đột. Không ghép ngầm; cả hai biến thể được giữ và đánh dấu.
 * - Giả định cấm và hướng dẫn toàn cục: luôn có, không thể loại bỏ.
 * - Loại trừ (exclude_inherited): chỉ loại mục kế thừa, không loại mục được bảo vệ.
 */
import { GLOBAL_SAFEGUARDS, type GlobalSafeguard } from "@/lib/content-knowledge/policy";
import type {
  CategoryKnowledgePayload, ExclusionKind, KnowledgeAttributeNote, KnowledgeClassification,
  KnowledgeComparisonCriterion, KnowledgeEvidenceRequirement, KnowledgeImageGuideline,
  KnowledgeMeasurementUnit, KnowledgeProhibition, KnowledgeRegulatoryTopic, KnowledgeSource,
  KnowledgeTerm,
} from "@/lib/content-knowledge/schema";

export interface KnowledgeLevel {
  categoryId: string;
  payload: CategoryKnowledgePayload;
}

export interface Item<T> {
  value: T;
  /** Danh mục đã khai báo mục này. */
  from: string;
  /** true nếu mục đến từ danh mục cha (không phải danh mục đang xem). */
  inherited: boolean;
  /** true nếu mục nằm trong một xung đột và không được dùng tự động. */
  conflict: boolean;
}

export interface Conflict {
  kind: string;
  key: string;
  categoryIds: string[];
  detail: string;
}

export interface Exclusion {
  kind: ExclusionKind;
  key: string;
  by: string;
  applied: boolean;
  /** Lý do khi không áp dụng, ví dụ mục được bảo vệ. */
  reason: string | null;
}

export type ListKey = "procurement_priorities" | "buyer_questions" | "supplier_evaluation" | "commercial_risks" | "sourcing_checklists" | "editorial_guidance";
export const LIST_KEYS: readonly ListKey[] = ["procurement_priorities", "buyer_questions", "supplier_evaluation", "commercial_risks", "sourcing_checklists", "editorial_guidance"];

export interface EffectiveTerm extends KnowledgeTerm { refined: boolean }

export interface EffectiveKnowledge {
  leafId: string;
  industryOverview: Item<string> | null;
  terminology: Item<EffectiveTerm>[];
  productClassifications: Item<KnowledgeClassification>[];
  attributeNotes: Item<KnowledgeAttributeNote>[];
  measurementUnits: Item<KnowledgeMeasurementUnit>[];
  comparisonCriteria: Item<KnowledgeComparisonCriterion>[];
  evidenceRequirements: Item<KnowledgeEvidenceRequirement>[];
  approvedSources: Item<KnowledgeSource>[];
  regulatoryTopics: Item<KnowledgeRegulatoryTopic>[];
  imageGuidelines: Item<KnowledgeImageGuideline>[];
  prohibitedAssumptions: Item<KnowledgeProhibition>[];
  excludedTerms: Item<string>[];
  lists: Record<ListKey, Item<string>[]>;
  conflicts: Conflict[];
  exclusions: Exclusion[];
  globalSafeguards: readonly GlobalSafeguard[];
}

const lower = (s: string) => s.trim().toLowerCase();

/** Gom các mục theo khóa, giữ thứ tự gốc → lá. Đánh dấu xung đột khi nội dung khác nhau. */
function groupMerge<T>(
  levels: readonly KnowledgeLevel[],
  pick: (p: CategoryKnowledgePayload) => T[],
  keyOf: (v: T) => string,
  sameContent: (a: T, b: T) => boolean,
  kind: string,
  conflicts: Conflict[],
  leafId: string,
  excludedFrom?: (v: T, from: string) => boolean,
): Item<T>[] {
  const out: Item<T>[] = [];
  const byKey = new Map<string, Item<T>[]>();
  for (const level of levels) {
    for (const v of pick(level.payload)) {
      const k = keyOf(v);
      if (excludedFrom?.(v, level.categoryId)) continue;
      const item: Item<T> = { value: v, from: level.categoryId, inherited: level.categoryId !== leafId, conflict: false };
      const list = byKey.get(k) ?? [];
      list.push(item);
      byKey.set(k, list);
    }
  }
  for (const [key, items] of byKey) {
    const distinct = items.filter((it, i) => items.findIndex((o) => sameContent(o.value, it.value)) === i);
    if (distinct.length > 1) {
      const ids = Array.from(new Set(items.map((i) => i.from)));
      conflicts.push({ kind, key, categoryIds: ids, detail: "Hai danh mục khai báo khác nhau cho cùng một mục. Cần biên tập viên chọn." });
      for (const it of items) it.conflict = true;
    }
    out.push(...items);
  }
  return out;
}

function unionStrings(levels: readonly KnowledgeLevel[], list: ListKey, leafId: string, excluded: (s: string, from: string) => boolean): Item<string>[] {
  const seen = new Map<string, Item<string>>();
  for (const level of levels) {
    for (const raw of level.payload[list]) {
      if (excluded(raw, level.categoryId)) continue;
      const k = lower(raw);
      if (seen.has(k)) continue;
      seen.set(k, { value: raw, from: level.categoryId, inherited: level.categoryId !== leafId, conflict: false });
    }
  }
  return Array.from(seen.values());
}

/** `leafId` là danh mục đang được xem. Mục đến từ danh mục khác được đánh dấu là kế thừa. */
export function mergeKnowledge(levels: readonly KnowledgeLevel[], leafId: string, globalSafeguards: readonly GlobalSafeguard[] = GLOBAL_SAFEGUARDS): EffectiveKnowledge {
  const conflicts: Conflict[] = [];
  const exclusions: Exclusion[] = [];
  const levelIndex = new Map(levels.map((l, i) => [l.categoryId, i]));

  // 1. Loại trừ: chỉ áp dụng cho mục của danh mục cha (chỉ số nhỏ hơn). Mục được bảo vệ không bị loại.
  const excluded = new Set<string>(); // "kind|key|fromCategory"
  const protectedKeys = new Set<string>();
  for (const level of levels) {
    for (const p of level.payload.terminology) if (p.protected) protectedKeys.add(`terminology|${lower(p.term)}`);
    for (const s of level.payload.approved_sources) if (s.kind === "regulation" || s.kind === "standard") protectedKeys.add(`approved_sources|${s.id}`);
  }
  for (let i = 0; i < levels.length; i += 1) {
    for (const ex of levels[i].payload.exclude_inherited) {
      const key = lower(ex.key);
      // Chỉ áp dụng cho mục ở danh mục cha, không tự loại mục do chính danh mục khai báo.
      const targets = levels.slice(0, i).filter((l) => hasItem(l.payload, ex.kind, key));
      if (targets.length === 0) {
        exclusions.push({ kind: ex.kind, key: ex.key, by: levels[i].categoryId, applied: false, reason: "Không có mục kế thừa tương ứng." });
        continue;
      }
      if (protectedKeys.has(`${ex.kind}|${key}`)) {
        exclusions.push({ kind: ex.kind, key: ex.key, by: levels[i].categoryId, applied: false, reason: "Mục được bảo vệ, không thể loại bỏ." });
        continue;
      }
      for (const t of targets) excluded.add(`${ex.kind}|${key}|${t.categoryId}`);
      exclusions.push({ kind: ex.kind, key: ex.key, by: levels[i].categoryId, applied: true, reason: null });
    }
  }
  const isExcluded = (kind: ExclusionKind, key: string, from: string) => excluded.has(`${kind}|${lower(key)}|${from}`);

  // 2. Tổng quan: danh mục gần nhất có nội dung.
  let industryOverview: Item<string> | null = null;
  for (let i = levels.length - 1; i >= 0; i -= 1) {
    const text = levels[i].payload.industry_overview;
    if (text) {
      industryOverview = { value: text, from: levels[i].categoryId, inherited: levels[i].categoryId !== leafId, conflict: false };
      break;
    }
  }

  // 3. Thuật ngữ: tinh chỉnh định nghĩa, OR-hóa cờ bảo vệ.
  const termMap = new Map<string, Item<EffectiveTerm>>();
  for (const level of levels) {
    for (const t of level.payload.terminology) {
      if (isExcluded("terminology", t.term, level.categoryId)) continue;
      const k = lower(t.term);
      const prev = termMap.get(k);
      const refined = !!prev && prev.value.definition !== t.definition;
      const value: EffectiveTerm = {
        term: t.term,
        definition: t.definition,
        protected: t.protected || (prev?.value.protected ?? false),
        refined: refined || (prev?.value.refined ?? false),
      };
      termMap.set(k, { value, from: level.categoryId, inherited: level.categoryId !== leafId, conflict: false });
    }
  }
  const terminology = Array.from(termMap.values());

  // 4. Mục theo khóa, có xung đột.
  const productClassifications = groupMerge(levels, (p) => p.product_classifications, (v) => lower(v.label), (a, b) => a.description === b.description, "product_classifications", [], leafId);
  const attributeNotes = groupMerge(levels, (p) => p.attribute_notes, (v) => lower(v.attribute_key), (a, b) => JSON.stringify(a) === JSON.stringify(b), "attribute_notes", conflicts, leafId, (v, f) => isExcluded("attribute_notes", v.attribute_key, f));
  const measurementUnits = groupMerge(levels, (p) => p.measurement_units, (v) => lower(v.code), (a, b) => a.dimension === b.dimension && a.label === b.label, "measurement_units", conflicts, leafId, (v, f) => isExcluded("measurement_units", v.code, f));
  const comparisonCriteria = groupMerge(levels, (p) => p.comparison_criteria, (v) => lower(v.key), (a, b) => a.label === b.label && a.attribute_keys.join(",") === b.attribute_keys.join(",") && a.basis === b.basis, "comparison_criteria", conflicts, leafId, (v, f) => isExcluded("comparison_criteria", v.key, f));
  const evidenceRequirements = groupMerge(levels, (p) => p.evidence_requirements, (v) => lower(v.claim_type), (a, b) => a.requirement === b.requirement, "evidence_requirements", conflicts, leafId);
  const approvedSources = groupMerge(levels, (p) => p.approved_sources, (v) => v.id, (a, b) => a.url === b.url && a.title === b.title && a.expires_at === b.expires_at, "approved_sources", conflicts, leafId, (v, f) => isExcluded("approved_sources", v.id, f));
  const regulatoryTopics = groupMerge(levels, (p) => p.regulatory_topics, (v) => lower(v.topic), (a, b) => a.note === b.note, "regulatory_topics", conflicts, leafId);
  const imageGuidelines = groupMerge(levels, (p) => p.image_guidelines, (v) => v.id, (a, b) => a.requirement === b.requirement && a.prohibited === b.prohibited, "image_guidelines", conflicts, leafId, (v, f) => isExcluded("image_guidelines", v.id, f));

  // 5. Giả định cấm: hợp các cụm từ theo mã.
  const prohibitedMap = new Map<string, Item<KnowledgeProhibition>>();
  for (const level of levels) {
    for (const p of level.payload.prohibited_assumptions) {
      const prev = prohibitedMap.get(p.id);
      const phrases = Array.from(new Set([...(prev?.value.phrases ?? []), ...p.phrases]));
      prohibitedMap.set(p.id, { value: { id: p.id, label: p.label, phrases }, from: level.categoryId, inherited: level.categoryId !== leafId, conflict: false });
    }
  }

  // 6. Thuật ngữ không liên quan và danh sách văn bản.
  const excludedTermItems: Item<string>[] = [];
  const seenTerm = new Set<string>();
  for (const level of levels) {
    for (const t of level.payload.excluded_terms) {
      const k = lower(t);
      if (seenTerm.has(k)) continue;
      seenTerm.add(k);
      excludedTermItems.push({ value: t, from: level.categoryId, inherited: level.categoryId !== leafId, conflict: false });
    }
  }

  const lists = {} as Record<ListKey, Item<string>[]>;
  for (const key of LIST_KEYS) {
    lists[key] = unionStrings(levels, key, leafId, (s, from) => isExcluded(key, s, from));
  }

  return {
    leafId,
    industryOverview,
    terminology,
    productClassifications,
    attributeNotes,
    measurementUnits,
    comparisonCriteria,
    evidenceRequirements,
    approvedSources,
    regulatoryTopics,
    imageGuidelines,
    prohibitedAssumptions: Array.from(prohibitedMap.values()),
    excludedTerms: excludedTermItems,
    lists,
    conflicts,
    exclusions,
    globalSafeguards,
  };
}

function hasItem(p: CategoryKnowledgePayload, kind: ExclusionKind, key: string): boolean {
  switch (kind) {
    case "terminology": return p.terminology.some((t) => lower(t.term) === key);
    case "attribute_notes": return p.attribute_notes.some((a) => lower(a.attribute_key) === key);
    case "measurement_units": return p.measurement_units.some((m) => lower(m.code) === key);
    case "comparison_criteria": return p.comparison_criteria.some((c) => lower(c.key) === key);
    case "approved_sources": return p.approved_sources.some((s) => lower(s.id) === key);
    case "image_guidelines": return p.image_guidelines.some((g) => lower(g.id) === key);
    case "excluded_terms": return p.excluded_terms.some((t) => lower(t) === key);
    default: {
      const list = p[kind as "buyer_questions"] as string[] | undefined;
      return Array.isArray(list) && list.some((s) => lower(s) === key);
    }
  }
}
