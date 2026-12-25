import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { GuideHint } from "@/components/guides/guide-hint";
import { ChatWorkspace } from "@/components/chat/chat-workspace";
import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { portalApproved } from "@/lib/supplier-portal/onboarding";
import { getPortalMessages } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { m } = await getPortalMessages();
  return { title: m.chat.metaTitle, robots: { index: false, follow: false } };
}

/** Tin nhắn với người mua (thay cho email trực tiếp của "Ask supplier"). */
export default async function SupplierMessagesPage({ searchParams }: { searchParams: Promise<{ c?: string; quote?: string }> }) {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  const { intl, m } = await getPortalMessages();
  const { c, quote } = await searchParams;
  const id = (value?: string) => value && /^[0-9a-f-]{8,64}$/i.test(value) ? value : null;
  return <>
    <PageHeader help={<GuideHint topic="bao-gia" />} title={m.chat.title} sub={m.chat.sub} />
    <ChatWorkspace side="supplier" labels={m.chat} locale={intl} initialId={id(c)} initialQuote={id(quote)} />
  </>;
}
