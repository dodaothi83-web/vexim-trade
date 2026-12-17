import type { AuditLogEntry, Supplier } from "@/lib/types";

/** Use the latest audit event matching each supplier's current onboarding decision. */
export function buildSupplierReviewTimes(
  suppliers: Pick<Supplier, "id" | "onboarding_status">[],
  decisions: Pick<AuditLogEntry, "entity_id" | "action" | "created_at">[],
): Record<string, string> {
  const expectedAction = new Map(suppliers.map((supplier) => [
    supplier.id,
    supplier.onboarding_status === "approved" ? "supplier.portal_access_approved"
      : supplier.onboarding_status === "changes_requested" ? "supplier.profile_changes_requested" : null,
  ] as const));
  const reviewedAt: Record<string, string> = {};
  for (const decision of decisions) {
    if (decision.action !== expectedAction.get(decision.entity_id)) continue;
    if (!reviewedAt[decision.entity_id] || decision.created_at > reviewedAt[decision.entity_id]) {
      reviewedAt[decision.entity_id] = decision.created_at;
    }
  }
  return reviewedAt;
}
