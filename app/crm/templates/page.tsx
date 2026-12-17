import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/page-header";
import { ProspectOutreachTemplateEditor } from "@/components/prospect-outreach-template-editor";
import { PROSPECT_OUTREACH_TEMPLATES } from "@/lib/prospects/outreach-templates";

export const dynamic = "force-dynamic";

export const metadata = { title: "Templates" };

export default async function TemplatesPage() {
  // Chỉ quản trị viên được vào Templates (kể cả mẫu email tiếp cận prospect)
  const session = await requirePagePermission("templates.manage", "/crm/dashboard");
  const canEdit = hasPermission(session.role, "templates.manage");
  const store = getStore();
  const outreachOverrides = await store.listProspectOutreachTemplateOverrides();
  const outreachTemplates = PROSPECT_OUTREACH_TEMPLATES.map((template) => {
    const override = outreachOverrides.find((item) => item.id === template.id);
    return { ...template, ...(override ?? {}), isOverridden: Boolean(override) };
  });

  return (
    <>
      <PageHeader
        title="Templates nội dung email"
        sub="Mẫu email tiếp cận doanh nghiệp tiềm năng. Lưu lại để lần gửi sau dùng bản mới."
      />

      <ProspectOutreachTemplateEditor templates={outreachTemplates} canEdit={canEdit} />
    </>
  );
}
