import "server-only";

import { translateChatMessage } from "./translate";
import { messageTextFor } from "./translate-core";

import type { DataStore } from "@/lib/db/types";
import { publicMediaUrlAt } from "@/lib/media/public-url";
import { getPublicProductRecordsByIds } from "@/lib/public/product-catalog";
import { presenceKey, readPresence } from "./presence";
import { supplierShortName } from "@/lib/public/supplier-name";
import { portalApproved } from "@/lib/supplier-portal/onboarding";
import type { ChatConversation, ChatMessage, ChatSender, Supplier } from "@/lib/types";
import { chatPreview, chatRateLimited, cleanChatBody, hasUnread, tooManyNewConversations, unansweredEscalated } from "./core";
import { attachmentsByMessage, readyAttachmentsFor, type ChatAttachmentView } from "./attachments";
import { attachmentsPreview, chatFileExpiresAt } from "./attachments-core";
import { SHOW_SUPPLIER_ACTIVITY_TO_BUYERS } from "@/lib/public/supplier-activity";
import { withoutDirectContacts } from "@/lib/public/product-selection";
import { contactSharedWith, isOpenPolicyRfq, openRevealConsented, rfqBuyerContact } from "@/lib/rfq/buyer-contact";
import { rfqChannel } from "@/lib/rfq/channel";
import { boardBuyerLabel } from "@/lib/rfq/board";
import { markEmailBuyersContacted } from "@/lib/crm/buyer-contacted";

/**
 * Chat người mua ↔ nhà cung cấp. Thay luồng email trực tiếp của "Ask supplier": cuộc trò
 * chuyện nằm trên Vexim, email chỉ là lời báo có tin mới (giới hạn tần suất, không mang
 * email người mua cho nhà cung cấp). Mọi kiểm quyền nằm ở đây và ở API, không ở trình duyệt.
 */

export class ChatError extends Error {
  constructor(public code: "not_found" | "forbidden" | "empty" | "too_long" | "rate_limited" | "product_unavailable" | "supplier_unavailable" | "contact") { super(code); }
}

/**
 * Cuộc mở từ RFQ chung (chính sách mở) mà người mua chưa chia sẻ liên hệ với nhà cung cấp này:
 * trả nhãn ẩn danh cho phía nhà cung cấp. Không đọc được RFQ thì vẫn coi là riêng tư (đóng an toàn).
 * Cuộc không gắn RFQ, RFQ theo luồng cũ, hoặc đã chia sẻ liên hệ: null (giữ cách hiện tên như trước).
 */
export async function rfqChatPrivacy(store: DataStore, c: Pick<ChatConversation, "rfq_id" | "supplier_id">): Promise<{ label: string } | null> {
  if (!c.rfq_id) return null;
  const rfq = await store.getRfq(c.rfq_id).catch(() => null);
  // Người mua đồng ý cho nhà cung cấp mở RFQ thấy liên hệ (form từ 17/12/2026): chat như cuộc thường.
  if (rfq && (!isOpenPolicyRfq(rfq) || openRevealConsented(rfq) || contactSharedWith(rfq.specs, c.supplier_id))) return null;
  const post = rfq ? await store.getRfqBoardPostByRfq(rfq.id).catch(() => null) : null;
  const contact = ((rfq?.specs as Record<string, unknown> | undefined)?.buyer_contact ?? {}) as Record<string, unknown>;
  const label = post?.buyer_label?.trim() || (rfq ? boardBuyerLabel(typeof contact.business_type === "string" ? contact.business_type : null, rfq.destination_country) : "");
  return { label: label && label !== "Người mua" ? label : "Người mua ẩn danh" };
}

/** Tên người mua phía nhà cung cấp thấy trong cuộc này (danh sách, khung chat, email báo tin). */
export async function supplierSideBuyerLabel(store: DataStore, c: Pick<ChatConversation, "rfq_id" | "supplier_id" | "buyer_email">): Promise<string> {
  const hidden = await rfqChatPrivacy(store, c);
  return hidden ? hidden.label : buyerLabel(store, c.buyer_email);
}

export interface ChatConversationView {
  id: string;
  /** Tên bên kia hiển thị cho người đang xem. */
  counterpart: string;
  counterpartHref: string | null;
  productName: string | null;
  preview: string | null;
  lastMessageAt: string | null;
  unread: boolean;
  /** Bên kia đã đọc tới mốc này: tin của mình gửi trước mốc là "đã xem". */
  counterpartReadAt: string | null;
  /** Lần cuối bên kia còn mở Vexim; null là chưa biết. */
  counterpartLastSeen: string | null;
  /** Chỉ phía người mua: nhà cung cấp chưa trả lời quá 48 giờ, Vexim đang liên hệ họ. */
  veximFollowingUp: boolean;
}

/** Thẻ sản phẩm trong khung chat: cả hai bên nhìn thấy cùng một hàng hoá. */
export interface ChatProductCard {
  id: string;
  name: string;
  /** Có khi sản phẩm còn công khai; sản phẩm đã gỡ chỉ còn tên đã lưu trong tin. */
  imageUrl: string | null;
  href: string | null;
  price: string | null;
}

export interface ChatMessageView {
  id: string;
  mine: boolean;
  body: string;
  productName: string | null;
  product: ChatProductCard | null;
  /** Tệp gửi kèm tin (có thể rỗng). */
  attachments: ChatAttachmentView[];
  createdAt: string;
  /** Có khi `body` là bản dịch tự động: nội dung gốc người gửi đã viết. */
  original?: string | null;
}

/** Tên ngắn (tên hiển thị, tên thương mại, rồi pháp nhân đã bỏ tiền tố, hạ kiểu chữ). */
export function supplierName(s: Pick<Supplier, "display_name" | "trade_name" | "name" | "profile_translation_meta">): string {
  return supplierShortName({ name: s.name || "Supplier", trade_name: s.trade_name, display_name: s.display_name, profile_translation_meta: s.profile_translation_meta }) || "Supplier";
}

/** Nhà cung cấp chỉ thấy tên công ty người mua đã khai, không thấy email. */
export async function buyerLabel(store: DataStore, email: string): Promise<string> {
  const account = await store.getBuyerUserByEmail(email).catch(() => null);
  if (account?.company_name?.trim()) return account.company_name.trim();
  const crm = typeof store.getBuyerByEmail === "function" ? await store.getBuyerByEmail(email).catch(() => null) : null;
  return crm?.company?.trim() || "Người mua";
}

/**
 * Tên và đường dẫn bên kia trong danh sách: danh sách được hỏi lại 15 giây/lần, mỗi cuộc trước
 * đây tốn 1–2 truy vấn tra nhà cung cấp / công ty người mua. Những nhãn này hiếm khi đổi nên giữ
 * trong bộ nhớ của máy chủ một lúc (có thì 5 phút, chưa có thì 1 phút). Chỉ để hiển thị, không
 * dùng để kiểm quyền (quyền xem cuộc luôn kiểm theo bản ghi cuộc trò chuyện).
 */
const LABEL_TTL_MS = 5 * 60_000;
const LABEL_MISS_TTL_MS = 60_000;
const LABEL_CACHE_MAX = 2000;
type Cached<T> = { value: T; expires: number };
type Counterpart = { name: string; href: string | null };
const supplierLabels = new Map<string, Cached<Counterpart | null>>();
const buyerLabels = new Map<string, Cached<string>>();

async function remember<T>(cache: Map<string, Cached<T>>, key: string, load: () => Promise<T>, hit: (value: T) => boolean): Promise<T> {
  const nowMs = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expires > nowMs) return cached.value;
  const value = await load();
  if (cache.size >= LABEL_CACHE_MAX) cache.clear();
  cache.set(key, { value, expires: nowMs + (hit(value) ? LABEL_TTL_MS : LABEL_MISS_TTL_MS) });
  return value;
}

/** Quên nhãn đã nhớ (kiểm thử, hoặc khi vừa biết dữ liệu đổi). */
export function forgetChatLabels(): void { supplierLabels.clear(); buyerLabels.clear(); }

async function counterpartOf(store: DataStore, c: ChatConversation, side: ChatSender): Promise<Counterpart> {
  if (side === "supplier") {
    // Cuộc gắn RFQ: nhãn đổi khi người mua chia sẻ liên hệ, nên không dùng bộ nhớ theo email.
    if (c.rfq_id) return { name: await supplierSideBuyerLabel(store, c), href: null };
    const name = await remember(buyerLabels, c.buyer_email.trim().toLowerCase(), () => buyerLabel(store, c.buyer_email), (v) => v !== "Người mua");
    return { name, href: null };
  }
  const supplier = await remember(supplierLabels, c.supplier_id, async () => {
    const s = await store.getSupplier(c.supplier_id).catch(() => null);
    return s ? { name: supplierName(s), href: s.status === "published" ? `/suppliers/${encodeURIComponent(s.slug || s.id)}` : null } : null;
  }, (v) => v !== null);
  return supplier ?? { name: "Supplier", href: null };
}

const otherKeyOf = (c: ChatConversation, side: ChatSender) => side === "buyer" ? presenceKey.supplier(c.supplier_id) : presenceKey.buyer(c.buyer_email);

/**
 * Người mua có được thấy online / lần cuối hoạt động của nhà cung cấp không (tạm ẩn 02/12/2026,
 * xem SHOW_SUPPLIER_ACTIVITY_TO_BUYERS). Nhà cung cấp vẫn thấy trạng thái của người mua.
 */
const presenceVisible = (side: ChatSender) => side === "supplier" || SHOW_SUPPLIER_ACTIVITY_TO_BUYERS;
const readCounterparts = (store: DataStore, rows: ChatConversation[], side: ChatSender) =>
  presenceVisible(side) ? readPresence(store, rows.map((c) => otherKeyOf(c, side))) : Promise.resolve({} as Record<string, string>);

/** Phần của một dòng danh sách đổi theo thời gian mà không cần có tin mới: chưa đọc, đã xem, online. */
export type ChatConversationListStatus = Pick<ChatConversationView, "id" | "lastMessageAt" | "unread" | "counterpartReadAt" | "counterpartLastSeen" | "veximFollowingUp">;

function listStatus(c: ChatConversation, side: ChatSender, seen: Record<string, string>): ChatConversationListStatus {
  return { id: c.id, lastMessageAt: c.last_message_at ?? c.created_at, unread: hasUnread(c, side),
    counterpartReadAt: side === "buyer" ? c.supplier_last_read_at : c.buyer_last_read_at,
    counterpartLastSeen: seen[otherKeyOf(c, side)] ?? null,
    // Nhà cung cấp không thấy cờ này: đó là việc giữa người mua và Vexim.
    veximFollowingUp: side === "buyer" && unansweredEscalated(c) };
}

async function fullView(store: DataStore, c: ChatConversation, side: ChatSender, seen: Record<string, string>): Promise<ChatConversationView> {
  const other = await counterpartOf(store, c, side);
  return { ...listStatus(c, side, seen), counterpart: other.name, counterpartHref: other.href, productName: c.product_name, preview: c.last_message_preview };
}

export async function conversationViews(store: DataStore, rows: ChatConversation[], side: ChatSender): Promise<ChatConversationView[]> {
  const seen = await readCounterparts(store, rows, side);
  return Promise.all(rows.map((c) => fullView(store, c, side, seen)));
}

/**
 * Lượt hỏi lại danh sách (`?since=`): cuộc có tin mới hơn mốc (hoặc mới tạo) trả đủ; các cuộc
 * khác chỉ trả phần đổi theo thời gian, trình duyệt giữ tên, sản phẩm và câu xem trước đã có.
 * Thứ tự vẫn là thứ tự của máy chủ, cuộc không còn trong danh sách thì trình duyệt bỏ đi.
 */
export async function conversationListUpdate(store: DataStore, rows: ChatConversation[], side: ChatSender, since: string): Promise<Array<ChatConversationView | ChatConversationListStatus>> {
  const seen = await readCounterparts(store, rows, side);
  const sinceMs = Date.parse(since);
  return Promise.all(rows.map((c) => {
    const changed = !(Date.parse(c.last_message_at ?? c.created_at) <= sinceMs);
    return changed ? fullView(store, c, side, seen) : listStatus(c, side, seen);
  }));
}

/** Phần của cuộc trò chuyện đổi theo thời gian; tên và đường dẫn bên kia thì không. */
export type ChatConversationStatus = Pick<ChatConversationView, "id" | "productName" | "preview" | "lastMessageAt" | "counterpartReadAt" | "counterpartLastSeen" | "veximFollowingUp">;

/**
 * Bản gọn cho các lần khung chat hỏi lại tin mới: chỉ đọc trạng thái online của bên kia, không
 * tra lại tên nhà cung cấp / công ty người mua mỗi 6 giây (khung chat giữ tên từ lần tải đầu).
 */
export async function conversationStatus(store: DataStore, c: ChatConversation, side: ChatSender): Promise<ChatConversationStatus> {
  const seen = await readCounterparts(store, [c], side);
  return { id: c.id, productName: c.product_name, preview: c.last_message_preview, lastMessageAt: c.last_message_at ?? c.created_at,
    counterpartReadAt: side === "buyer" ? c.supplier_last_read_at : c.buyer_last_read_at,
    counterpartLastSeen: seen[otherKeyOf(c, side)] ?? null, veximFollowingUp: side === "buyer" && unansweredEscalated(c) };
}

/** Ảnh, giá và đường dẫn của các sản phẩm còn công khai, qua đúng cổng công bố của trang danh mục. */
async function productCards(ids: string[]): Promise<Map<string, ChatProductCard>> {
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 30);
  if (!unique.length) return new Map();
  const records = await getPublicProductRecordsByIds(unique, { cachedCatalog: true }).catch(() => []);
  return new Map(records.map((r) => {
    const path = r.card.cardImagePath ?? r.card.imagePaths[0] ?? null;
    return [r.product.id, {
      id: r.product.id,
      name: (r.card.name || r.product.name).slice(0, 200),
      imageUrl: path ? publicMediaUrlAt(path, 400) : null,
      href: `/products/${encodeURIComponent(r.category.slug)}/${encodeURIComponent(r.card.id)}`,
      price: r.card.price ?? null,
    }];
  }));
}

export async function messageViews(messages: ChatMessage[], side: ChatSender, store?: DataStore): Promise<ChatMessageView[]> {
  const [cards, files] = await Promise.all([
    productCards(messages.map((m) => m.product_id ?? "")),
    store ? attachmentsByMessage(store, messages.map((m) => m.id), side) : Promise.resolve(new Map<string, ChatAttachmentView[]>()),
  ]);
  return messages.map((m) => ({
    id: m.id, mine: m.sender === side, ...messageTextFor(m, side), productName: m.product_name, createdAt: m.created_at,
    attachments: files.get(m.id) ?? [],
    product: m.product_id ? cards.get(m.product_id) ?? { id: m.product_id, name: m.product_name ?? "", imageUrl: null, href: null, price: null } : null,
  }));
}

/** Cuộc trò chuyện của đúng người đang xem; không phải của họ thì coi như không tồn tại. */
export async function ownedConversation(store: DataStore, id: string, viewer: { side: "buyer"; email: string } | { side: "supplier"; supplierId: string }): Promise<ChatConversation> {
  const conversation = /^[0-9a-f-]{8,64}$/i.test(id) ? await store.getChatConversation(id) : null;
  if (!conversation) throw new ChatError("not_found");
  const owns = viewer.side === "buyer"
    ? conversation.buyer_email === viewer.email.trim().toLowerCase()
    : conversation.supplier_id === viewer.supplierId;
  if (!owns) throw new ChatError("not_found");
  return conversation;
}

export async function markConversationRead(store: DataStore, conversation: ChatConversation, side: ChatSender): Promise<void> {
  if (!hasUnread(conversation, side)) return;
  // Không lùi sau tin cuối: lệch đồng hồ giữa máy chủ và CSDL không được để tin còn "chưa đọc".
  const now = new Date().toISOString();
  const at = conversation.last_message_at && conversation.last_message_at > now ? conversation.last_message_at : now;
  await store.updateChatConversation(conversation.id, side === "buyer" ? { buyer_last_read_at: at } : { supplier_last_read_at: at });
}

/**
 * Người mua bấm "Ask supplier": mở cuộc trò chuyện với nhà cung cấp của sản phẩm (hoặc mở
 * lại cuộc cũ) và gửi tin đầu. Sản phẩm phải đang công khai, nên không hỏi được sản phẩm
 * đã gỡ hay nhà cung cấp chưa duyệt.
 */
/**
 * Nhà cung cấp có trả lời chat được không: hồ sơ đang công khai, cổng đã được duyệt, và có
 * ít nhất một tài khoản cổng đang hoạt động. Hồ sơ Vexim tự tạo chưa có tài khoản thì không
 * mở chat (người mua sẽ chờ mãi); khi đó chỉ còn Request a quote để Vexim xử lý thay.
 */
export async function supplierChatAvailable(store: DataStore, supplierId: string, known?: Supplier | null): Promise<boolean> {
  // Trang đã đọc nhà cung cấp thì truyền vào để khỏi đọc lại.
  const supplier = known !== undefined && (known === null || known.id === supplierId)
    ? known : await store.getSupplier(supplierId).catch(() => null);
  if (!supplier || supplier.status !== "published" || !portalApproved(supplier)) return false;
  const users = await store.listUsers().catch(() => []);
  return users.some((u) => u.is_active && u.role === "supplier" && u.supplier_id === supplierId);
}

/** Người mua bấm Chat with supplier trên trang nhà cung cấp: cuộc trò chuyện không gắn sản phẩm. */
export async function startSupplierConversation(input: { store: DataStore; buyerEmail: string; supplierId: string; body: string }): Promise<ChatConversation> {
  const checked = cleanChatBody(input.body);
  if (!checked.ok) throw new ChatError(checked.error);
  const existing = await input.store.findChatConversation(input.buyerEmail, input.supplierId);
  if (!existing) {
    if (!(await supplierChatAvailable(input.store, input.supplierId))) throw new ChatError("supplier_unavailable");
    if (tooManyNewConversations(await input.store.listChatConversations({ buyerEmail: input.buyerEmail, limit: 100 }))) throw new ChatError("rate_limited");
  }
  const conversation = existing ?? await input.store.createChatConversation({
    buyer_email: input.buyerEmail, supplier_id: input.supplierId, product_id: null, product_name: null,
  });
  await postMessage({ store: input.store, conversation, sender: "buyer", senderEmail: input.buyerEmail, body: checked.body });
  return conversation;
}

/**
 * Nhà cung cấp hỏi lại người mua về một RFQ trực tiếp (thay khung trao đổi riêng theo RFQ đã
 * bỏ): mở lại cuộc chat sẵn có giữa hai bên, chưa có thì tạo, rồi gửi tin đầu. Quyền (người
 * mua chọn đích danh nhà cung cấp này và đồng ý chia sẻ liên hệ) kiểm ở nơi gọi; cuộc chat chỉ
 * hiện tên công ty người mua cho nhà cung cấp, không thêm thông tin liên hệ nào.
 */
export async function startSupplierRfqConversation(input: { store: DataStore; supplierId: string; supplierEmail: string; buyerEmail: string; label: string; body: string; rfqId?: string | null }): Promise<ChatConversation> {
  const checked = cleanChatBody(input.body);
  if (!checked.ok) throw new ChatError(checked.error);
  const buyerEmail = input.buyerEmail.trim().toLowerCase();
  // RFQ chung: cuộc riêng của RFQ này, để cuộc chung (có tên công ty người mua) không lộ danh tính.
  const existing = await input.store.findChatConversation(buyerEmail, input.supplierId, input.rfqId ?? null);
  const conversation = existing ?? await input.store.createChatConversation({
    buyer_email: buyerEmail, supplier_id: input.supplierId, product_id: null, product_name: input.label.slice(0, 200) || null,
    ...(input.rfqId ? { rfq_id: input.rfqId } : {}),
  });
  await postMessage({ store: input.store, conversation, sender: "supplier", senderEmail: input.supplierEmail, body: checked.body });
  return conversation;
}

/**
 * Người mua bấm "Nhắn tin" trên một báo giá của RFQ chung: mở cuộc riêng của RFQ này với nhà cung cấp
 * (chưa có thì tạo). Nhà cung cấp thấy nhãn ẩn danh cho tới khi người mua chia sẻ liên hệ; cuộc chung
 * sẵn có giữa hai bên không được dùng, vì ở đó nhà cung cấp thấy tên công ty. Không gửi tin đầu: người mua viết trong khung chat. Quyền (RFQ của người mua, báo giá đã
 * công bố) kiểm ở nơi gọi.
 */
export async function openBuyerRfqConversation(input: { store: DataStore; buyerEmail: string; supplierId: string; rfqId: string; label: string }): Promise<ChatConversation> {
  const buyerEmail = input.buyerEmail.trim().toLowerCase();
  return await input.store.findChatConversation(buyerEmail, input.supplierId, input.rfqId) ?? await input.store.createChatConversation({
    buyer_email: buyerEmail, supplier_id: input.supplierId, product_id: null, product_name: input.label.slice(0, 200) || null, rfq_id: input.rfqId,
  });
}

export async function existingConversationForSupplier(store: DataStore, buyerEmail: string, supplierId: string): Promise<string | null> {
  return (await store.findChatConversation(buyerEmail, supplierId))?.id ?? null;
}

export async function startConversation(input: { store: DataStore; buyerEmail: string; productId: string; body: string }): Promise<ChatConversation> {
  const checked = cleanChatBody(input.body);
  if (!checked.ok) throw new ChatError(checked.error);
  const [record] = await getPublicProductRecordsByIds([input.productId]);
  if (!record) throw new ChatError("product_unavailable");
  const productName = (record.card.name || record.product.name).slice(0, 200);
  const existing = await input.store.findChatConversation(input.buyerEmail, record.supplier.id);
  if (!existing && !(await supplierChatAvailable(input.store, record.supplier.id))) throw new ChatError("supplier_unavailable");
  if (!existing && tooManyNewConversations(await input.store.listChatConversations({ buyerEmail: input.buyerEmail, limit: 100 }))) {
    throw new ChatError("rate_limited");
  }
  const conversation = existing ?? await input.store.createChatConversation({
    buyer_email: input.buyerEmail, supplier_id: record.supplier.id, product_id: record.product.id, product_name: productName,
  });
  await postMessage({ store: input.store, conversation, sender: "buyer", senderEmail: input.buyerEmail, body: checked.body,
    product: { id: record.product.id, name: productName } });
  return conversation;
}

/**
 * Sản phẩm đính kèm vào một tin trong cuộc đã có: chỉ nhận sản phẩm đang công khai và đúng
 * nhà cung cấp của cuộc trò chuyện, để người mua không gắn hàng của bên khác vào.
 */
export async function attachableProduct(conversation: ChatConversation, productId: string): Promise<{ id: string; name: string } | null> {
  if (!productId) return null;
  const [record] = await getPublicProductRecordsByIds([productId]);
  if (!record || record.supplier.id !== conversation.supplier_id) return null;
  return { id: record.product.id, name: (record.card.name || record.product.name).slice(0, 200) };
}

/** Cửa sổ chat trên trang sản phẩm hỏi trước: người mua đã có cuộc với nhà cung cấp này chưa. */
export async function existingConversationForProduct(store: DataStore, buyerEmail: string, productId: string): Promise<string | null> {
  const [record] = await getPublicProductRecordsByIds([productId]);
  if (!record) throw new ChatError("product_unavailable");
  return (await store.findChatConversation(buyerEmail, record.supplier.id))?.id ?? null;
}

export async function postMessage(input: {
  store: DataStore; conversation: ChatConversation; sender: ChatSender; senderEmail: string; body: string;
  product?: { id: string; name: string } | null;
  /** Mã các tệp đã tải xong (tối đa 5); có tệp thì phần chữ được để trống. */
  attachmentIds?: unknown;
  /** "supplier:<id>" | "buyer:<email>": bắt buộc khi có tệp. */
  uploaderKey?: string;
}): Promise<ChatMessage> {
  const { store, conversation, sender } = input;
  const files = input.uploaderKey ? await readyAttachmentsFor(store, conversation, input.uploaderKey, input.attachmentIds) : [];
  const checked = cleanChatBody(input.body);
  if (!checked.ok && !(checked.error === "empty" && files.length)) throw new ChatError(checked.error);
  const body = checked.ok ? checked.body : "";
  // RFQ chung khi người mua chưa chia sẻ liên hệ: không bên nào gửi email, điện thoại hay website.
  if (body && withoutDirectContacts(body) !== body && await rfqChatPrivacy(store, conversation)) throw new ChatError("contact");
  const recent = await store.listChatMessages(conversation.id, 60);
  if (chatRateLimited(recent, sender)) throw new ChatError("rate_limited");
  // Dịch trước khi lưu để bên nhận tải tin lần đầu đã có bản dịch. Lỗi dịch không chặn việc gửi.
  const translated = body ? await translateChatMessage(body, sender).catch(() => null) : null;
  const message = await store.addChatMessage({
    conversation_id: conversation.id, sender, sender_email: input.senderEmail.trim().toLowerCase(), body,
    product_id: input.product?.id ?? null, product_name: input.product?.name ?? null,
    ...(translated ?? {}),
  });
  if (files.length) {
    await store.linkChatAttachments({ ids: files.map((f) => f.id), messageId: message.id, conversationId: conversation.id, uploaderKey: input.uploaderKey!, expiresAt: chatFileExpiresAt(message.created_at) });
  }
  // Tin chỉ có tệp: danh sách cuộc và email báo tin hiện tên tệp kèm biểu tượng kẹp giấy.
  const preview = body ? chatPreview(body) : `📎 ${attachmentsPreview(files.map((f) => f.file_name), 136)}`;
  const patch: Partial<ChatConversation> = {
    last_message_at: message.created_at, last_message_preview: preview, last_sender: sender,
    // Người gửi đương nhiên đã đọc tới tin của mình.
    ...(sender === "buyer" ? { buyer_last_read_at: message.created_at } : { supplier_last_read_at: message.created_at }),
    ...(input.product ? { product_id: input.product.id, product_name: input.product.name } : {}),
  };
  // Email báo tin không gửi ngay: bộ quét lib/chat/notify.ts gửi sau 10 phút nếu người nhận
  // chưa đọc và không online, gộp nhiều cuộc vào một thư.
  await store.updateChatConversation(conversation.id, patch);
  if (sender === "supplier" && conversation.rfq_id) await markRfqMatchReplied(store, conversation).catch((error) => {
    console.error("[chat] could not mark rfq match replied", error);
  });
  // RFQ trực tiếp (gửi từ trang sản phẩm / trang NCC) không có cuộc riêng: hỏi đáp đi qua cuộc chung
  // giữa người mua và NCC, nên cuộc không mang rfq_id. Tin của NCC trong cuộc đó cũng là phản hồi.
  if (sender === "supplier" && !conversation.rfq_id) await markDirectRfqMatchesReplied(store, conversation, message.created_at).catch((error) => {
    console.error("[chat] could not mark direct rfq replied", error);
  });
  // Nhà cung cấp đã nhắn người mua: hồ sơ CRM cùng email rời "Khách mới" (lỗi không chặn tin).
  if (sender === "supplier") await markEmailBuyersContacted(store, conversation.buyer_email);
  return message;
}

/**
 * Nhà cung cấp nhắn người mua trong cuộc chat của một RFQ: lời mời đó coi như đã phản hồi, nên
 * rời mục "Cần phản hồi" ở RFQ của tôi. Chỉ ghi lần đầu; lỗi không chặn việc gửi tin.
 */
async function markRfqMatchReplied(store: DataStore, conversation: ChatConversation): Promise<void> {
  const matches = await store.listRfqMatches(conversation.rfq_id!);
  const match = matches.find((m) => m.supplier_id === conversation.supplier_id);
  if (!match || match.supplier_replied_at) return;
  await store.updateRfqMatch(match.id, { supplier_replied_at: new Date().toISOString() });
}

/**
 * Nhà cung cấp nhắn người mua trong cuộc chung: mọi RFQ trực tiếp của chính người mua đó gửi tới NCC
 * này, còn đang chờ phản hồi và gửi trước tin nhắn, coi như đã phản hồi (rời "RFQ cần bạn phản hồi").
 * Người mua khớp theo email của cuộc chat, cùng nguồn email mà trang RFQ dùng để mở cuộc đó.
 * Chỉ ghi lần đầu; RFQ chung (có cuộc riêng) và RFQ của người mua khác không bị đụng tới.
 */
async function markDirectRfqMatchesReplied(store: DataStore, conversation: ChatConversation, at: string): Promise<void> {
  const sentAt = Date.parse(at);
  const pending = (await store.listSupplierRfqInvitations(conversation.supplier_id)).filter((m) =>
    !m.supplier_replied_at && (m.status === "sent_to_supplier" || m.status === "no_response") &&
    !!m.sent_to_supplier_at && Date.parse(m.sent_to_supplier_at) <= sentAt);
  if (!pending.length) return;
  const buyerEmail = conversation.buyer_email.trim().toLowerCase();
  for (const invite of pending) {
    const rfq = await store.getRfq(invite.rfq_id);
    if (!rfq || rfqChannel(rfq) !== "direct") continue;
    const buyer = rfq.buyer_id ? await store.getBuyer(rfq.buyer_id).catch(() => null) : null;
    const email = (buyer?.email || rfqBuyerContact(rfq, conversation.supplier_id)?.email || "").trim().toLowerCase();
    if (email && email === buyerEmail) await store.updateRfqMatch(invite.id, { supplier_replied_at: at });
  }
}
