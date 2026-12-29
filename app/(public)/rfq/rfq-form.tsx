"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, MailCheck, Paperclip, X } from "lucide-react";

import { submitRfqAction } from "./actions";
import { FormChallenge } from "@/components/form-challenge";
import { useBuyerEnquiryAuth } from "@/components/buyer-enquiry-auth";
import { GoogleGIcon } from "@/components/google-g-icon";
import { requestBuyerSignInAction } from "@/app/(public)/buyer/sign-in/actions";
import { RequirementCheck, RfqExamplePanel } from "@/components/rfq-requirement-check";
import { REQUIREMENT_COPY } from "@/lib/i18n/rfq-examples";
import { RFQ_INCOTERMS } from "@/lib/rfq/incoterms";
import { PAYMENT_TERMS, PAYMENT_TERM_LABELS, paymentTermNote } from "@/lib/rfq/payment-terms";
import { addRequirementLine, coveredRequirements } from "@/lib/rfq/requirement-check";
import { managedFeesHref } from "@/lib/guides/buyer-pages";
import { buyerAuthMessages, type BuyerAuthErrorKey } from "@/lib/i18n/buyer-auth";
import { usePublicSession, usePublicSessionActions } from "@/lib/buyer/public-session-context";
import { RFQ_FIELD_LIMITS as LIMITS } from "@/lib/rfq/input-limits";
import { categoryHint, detectCategory, productFamily } from "@/lib/rfq/category-detect";
import type { RfqContactProfile } from "@/lib/rfq/buyer-profile";
import type { SimilarRequestPrefill } from "@/lib/rfq/similar-request";
import { cx } from "@/components/ui";
import { CountryInput } from "@/components/country-input";
import { canonicalCountryName } from "@/lib/countries";
import { whatsappLink } from "@/lib/whatsapp";
import type { RfqProductContext } from "@/lib/public/rfq-product-context";
import { fill, localizedCategoryHint, localizedServerMessage, rfqFormCopy, rfqHref, type RfqLang } from "@/lib/i18n/rfq-form";

interface Option {
  slug: string;
  name: string;
}

interface CategorySpec {
  grades: string[];
  certs: string[];
}

interface Props {
  buyerEmail?: string;
  categories: Option[];
  /** Grade và chứng nhận theo danh mục; form thư hỏi hàng chỉ dùng để gợi ý trong mẫu thư. */
  categorySpecs: Record<string, CategorySpec>;
  initialProductId: string | null;
  initialCategory: string | null;
  initialProduct: string;
  initialGrade?: string;
  initialSupplierIds: string[];
  /** Nhà cung cấp buyer đã chỉ định từ trang sản phẩm hoặc trang NCC, để hiển thị rõ trong form. */
  initialSuppliers?: Array<{ id: string; name: string }>;
  wantsSamples: boolean;
  mode?: "quote";
  /**
   * Sản phẩm buyer mở từ trang sản phẩm, đã qua cổng công bố. Có thẻ này thì không hỏi tên sản
   * phẩm và ô yêu cầu là tuỳ chọn, vì tên sản phẩm do server dựng.
   */
  contextProduct?: RfqProductContext | null;
  /** Ngôn ngữ của form, theo ?lang=vi (lib/i18n/rfq-form.ts). */
  lang?: RfqLang;
  /** Điền sẵn từ một bài trên bảng yêu cầu công khai (?similar=<id>); mọi ô vẫn sửa được. */
  similar?: SimilarRequestPrefill | null;
  /** Hiện ô tick "Nhờ Vexim tìm" (lib/rfq/managed.ts). Chỉ áp dụng khi không chọn nhà cung cấp. */
  managedOption?: boolean;
}

/** Bản nháp giữ qua bước đăng nhập (kể cả khi Google chuyển trang); hết hạn sau 1 ngày. */
const DRAFT_KEY = "vexim:rfq-draft";
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
/** Tệp đính kèm RFQ chung: khớp giới hạn của /api/buyer/rfq/[id]/files (lib/rfq/buyer-files.ts). */
const MAX_FILES = 3;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";
/** Thư quá ngắn không đủ để báo giá (và là dấu hiệu spam ở lib/rfq/index.ts scoreSpam). */
const MIN_DETAILS = 20;

/** Từ mức này (khoảng 4 container 20 feet) form nhắc kiểm tra lại đơn vị; không chặn gửi. */
const LARGE_MT = 100;
// New enquiries use comparable weight units; packaging belongs in the request details.
const UNITS = ["MT", "kg"];
const INCOTERMS: readonly string[] = RFQ_INCOTERMS;
/**
 * Kiểm mã qua API, không qua Server Action: action đặt cookie thì Next.js tải lại cây trang, mà /rfq là bản
 * dựng sẵn được viết lại nên form bị dựng mới, mất nội dung, tệp và mọi thông báo sau đó.
 */
async function verifyCode(email: string, code: string): Promise<{ ok: boolean; errorKey?: BuyerAuthErrorKey } | null> {
  const res = await fetch("/api/buyer/sign-in/verify", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code }),
  }).catch(() => null);
  return res ? await res.json().catch(() => null) : null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Form thư hỏi hàng (12/2026): **một màn hình**, như một lá thư hỏi hàng trên các sàn B2B.
 *
 * Bắt buộc: tên sản phẩm, yêu cầu chi tiết (lời của người mua), số lượng, nơi giao đến, email
 * đã xác minh. Tuỳ chọn: tệp (chỉ RFQ chung), cảng đích, tháng cần hàng, Incoterm, thanh toán. Quy cách, đóng gói,
 * chứng nhận, giá mục tiêu, cảng, tần suất... người mua viết trong thư; sau khi gửi, hệ thống
 * tách chúng vào đúng ô cho nhà cung cấp (lib/rfq/enrich.ts, không chặn việc gửi).
 * Nút "Use a template" chỉ điền một khung thư khi người mua bấm, không bao giờ tự điền.
 *
 * Công ty, tên, nước, điện thoại không hỏi trước khi gửi: người mua đã có RFQ trước thì form gửi
 * lại đúng bản liên hệ họ đã tự nhập; chưa có thì họ bổ sung trên trang yêu cầu sau khi gửi
 * (BuyerContactPrompt). RFQ chung luôn lên bảng ẩn danh; đổi cách hiện trên trang yêu cầu.
 *
 * Gửi yêu cầu vẫn cần phiên người mua đã xác minh email (server kiểm, không đổi). Khách chưa
 * đăng nhập nhập email, bấm "Verify email and send" thì nhận mã 6 số; nhập mã ngay trong form là
 * đăng nhập và gửi luôn. Google (chuyển trang) vẫn có: lưu nháp, quay lại đúng URL thì khôi phục.
 * Tệp đính kèm không lưu được trong nháp: chỉ giữ tên tệp để nhắc người mua đính kèm lại.
 */
export function RfqForm({
  buyerEmail = "",
  categories,
  categorySpecs,
  initialCategory,
  initialProductId,
  initialGrade = "",
  initialSupplierIds,
  initialSuppliers = [],
  wantsSamples,
  contextProduct = null,
  lang = "en",
  similar = null,
  managedOption = false,
}: Props) {
  const t = rfqFormCopy[lang];
  const directForm = initialSupplierIds.length > 0 || !!contextProduct;
  const router = useRouter();
  const { email: sessionEmail } = useBuyerEnquiryAuth();
  const { setSignedIn } = usePublicSessionActions();
  // Bản dựng sẵn (lib/public/rfq-route.ts) không đọc phiên ở máy chủ: lấy thêm phiên phía trình duyệt.
  const { buyerEmail: clientSessionEmail } = usePublicSession();
  // Email đã xác minh: server truyền khi trang render có phiên, phiên phía trình duyệt, hoặc hộp đăng nhập vừa báo về.
  const verifiedEmail = buyerEmail || sessionEmail || clientSessionEmail || "";
  const [busy, startSubmit] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverMsg, setServerMsg] = useState<string | null>(null);
  // Yêu cầu đã lưu nhưng bị giữ lại để kiểm tra (không có trang theo dõi): phải báo rõ, không để form đứng yên.
  const [heldMsg, setHeldMsg] = useState<string | null>(null);
  const [restoredMsg, setRestoredMsg] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  // +1 sau mỗi lần gửi không thành công → widget lấy challenge mới (token cũ có thể đã hết hạn).
  const [challengeRound, setChallengeRound] = useState(0);
  // Danh mục người mua tự chọn (hoặc có sẵn từ link) thì không tự đoán đè lên nữa.
  const [categoryTouched, setCategoryTouched] = useState(Boolean(initialCategory));
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [exampleOpen, setExampleOpen] = useState(false);
  // Liên hệ người mua đã tự nhập ở RFQ trước (chỉ khi đã đăng nhập), gửi kèm để nhà cung cấp biết ai hỏi.
  const [profile, setProfile] = useState<RfqContactProfile | null>(null);
  // Xác minh email ngay trong form (khách chưa đăng nhập): gửi mã 6 số, nhập mã, gửi RFQ.
  const [authBusy, startAuth] = useTransition();
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [authError, setAuthError] = useState<BuyerAuthErrorKey | null>(null);
  const [signInToken, setSignInToken] = useState<string | null>(null);
  // Challenge đăng nhập chỉ dùng một lần: đổi khoá sau mỗi lần xin mã để widget phát cái mới.
  const [signInRound, setSignInRound] = useState(0);
  // Tệp quy cách (chỉ RFQ chung; chỉ Vexim xem khi duyệt đăng): tải lên ngay sau khi RFQ được tạo.
  const [attachments, setAttachments] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  // Tên tệp trong bản nháp: tệp không qua được trang Google, nên nhắc đính kèm lại.
  const [missingFiles, setMissingFiles] = useState<string[]>([]);
  // RFQ đã gửi nhưng tệp không tải lên được: không chuyển trang, báo rõ và đưa link theo dõi.
  const [uploadFailedUrl, setUploadFailedUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // URL quay lại sau Google; đọc sau khi mount để HTML server và client khớp nhau.
  const [googleNext, setGoogleNext] = useState("/rfq");
  useEffect(() => setGoogleNext(window.location.pathname + window.location.search), []);
  const [data, setData] = useState(() => ({
    category_slug: initialCategory ?? "",
    // Không điền sẵn tiêu đề sản phẩm: người mua tự gõ tên và yêu cầu bằng lời của họ. Ngoại lệ là
    // "Đăng yêu cầu tương tự": điền sản phẩm và chứng nhận từ thẻ, phần mô tả còn lại người mua tự viết.
    product_name: similar?.product ?? "",
    product_text: "",
    source_product_id: initialProductId,
    // Grade của sản phẩm đã mở (từ link) vẫn được gửi; form không hỏi lại.
    grade: initialGrade,
    quantity: similar?.quantity ?? "",
    unit: "MT",
    incoterm: similar && INCOTERMS.includes(similar.incoterm) ? similar.incoterm : "",
    shipment_month: "",
    destination_country: "",
    destination_port: "",
    payment_terms: "",
    wants_samples: wantsSamples,
    preferred_supplier_ids: initialSupplierIds,
    email: buyerEmail,
    consent: false,
    marketing_opt_in: false,
    // Mặc định đăng công khai; "vexim" là nhờ Vexim tìm, không lên bảng.
    route: "public",
    // Chỉ hỏi khi nhờ Vexim tìm: nhân viên nhắn người mua qua WhatsApp.
    phone: "",
    // Honeypot
    websiteHp: "",
  }));

  const managed = managedOption && !directForm && data.route === "vexim";

  const update = (k: keyof typeof data, v: string | boolean | string[]) => {
    // Sửa ô nào thì bỏ lỗi cũ của ô đó; lỗi được kiểm lại khi bấm gửi.
    setErrors((e) => (k in e ? Object.fromEntries(Object.entries(e).filter(([key]) => key !== k)) : e));
    setData((d) => ({
      ...d,
      [k]: v,
      // Đổi danh mục thì bỏ liên kết sản phẩm nguồn, tránh gán sai sản phẩm.
      ...(k === "category_slug" && v !== initialCategory ? { source_product_id: null } : {}),
    }));
  };

  // Đã đăng nhập: lấy liên hệ người mua tự nhập ở RFQ trước. Lỗi mạng thì gửi không kèm,
  // người mua bổ sung trên trang yêu cầu.
  useEffect(() => {
    if (!verifiedEmail) return;
    let active = true;
    fetch("/api/buyer/rfq/profile", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { profile?: RfqContactProfile | null } | null) => {
        if (!active || !body?.profile) return;
        const saved = body.profile;
        setProfile(saved);
        setData((d) => (d.phone || !saved.phone ? d : { ...d, phone: saved.phone }));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [verifiedEmail]);

  // Đoán danh mục theo chữ người mua gõ, chỉ khi họ chưa tự chọn và không hỏi về một sản phẩm cụ thể.
  useEffect(() => {
    if (categoryTouched || contextProduct || initialProductId) return;
    setData((d) => {
      const slug = detectCategory(`${d.product_name}\n${d.product_text}`, categories) ?? "";
      return d.category_slug === slug ? d : { ...d, category_slug: slug };
    });
  }, [data.product_name, data.product_text, categoryTouched, contextProduct, initialProductId, categories]);

  // Ô email luôn là email của phiên (server đòi trùng khớp), không cho gõ tay.
  useEffect(() => {
    if (verifiedEmail) setData((d) => (d.email === verifiedEmail ? d : { ...d, email: verifiedEmail }));
  }, [verifiedEmail]);

  // Vào từ trang lợi ích (?route=vexim): tick sẵn ô "Nhờ Vexim tìm". Đọc từ URL trình duyệt vì /rfq là bản dựng sẵn;
  // chạy trước bước khôi phục nháp bên dưới để lựa chọn người mua đã lưu được giữ.
  useEffect(() => {
    if (managedOption && new URLSearchParams(window.location.search).get("route") === "vexim") setData((d) => ({ ...d, route: "vexim" }));
  }, [managedOption]);

  // Quay lại sau đăng nhập Google: khôi phục bản nháp đúng URL này để người mua bấm gửi.
  // Chỉ ghép các khoá form đang có; không bao giờ khôi phục honeypot hay email.
  useEffect(() => {
    const draft = readDraft();
    if (!draft) return;
    clearDraft();
    setData((d) => {
      const next = { ...d };
      for (const key of Object.keys(d) as Array<keyof typeof d>) {
        // Email trong nháp chỉ là email khách đã gõ; có phiên thì effect ở trên ghi đè bằng email đã xác minh.
        if (key === "websiteHp" || !(key in draft.data)) continue;
        const value = draft.data[key];
        if (typeof value === typeof d[key] || (key === "source_product_id" && (value === null || typeof value === "string"))) {
          (next as Record<string, unknown>)[key] = value;
        }
      }
      return next;
    });
    const names = draft.data.attachment_names;
    if (Array.isArray(names)) setMissingFiles(names.filter((name): name is string => typeof name === "string").slice(0, MAX_FILES));
    setRestoredMsg(true);
  }, []);

  /** Chỉ kiểm đúng những ô đang hiển thị. Không có trường ẩn nào bị đòi. */
  function validateQuote(): Record<string, string> {
    const e: Record<string, string> = {};
    // Có thẻ sản phẩm thì server tự dựng tên sản phẩm; ô yêu cầu chỉ là phần thêm.
    if (!contextProduct && !data.product_name.trim()) e.product_name = t.errors.productName;
    if (!contextProduct && data.product_text.trim().length < MIN_DETAILS) e.product_text = t.errors.productText;
    if (!data.quantity || Number(data.quantity) <= 0) e.quantity = t.errors.quantity;
    if (!data.destination_country.trim()) e.destination_country = t.errors.destination;
    else if (!canonicalCountryName(data.destination_country)) e.destination_country = t.errors.destinationList;
    if (!EMAIL_RE.test(data.email)) e.email = t.errors.email;
    // Số có mã nước thì nhà cung cấp mới nhắn được. Số đã lưu từ RFQ trước không làm kẹt form.
    const phone = data.phone.trim();
    if (!whatsappLink(phone, profile?.country, "")) {
      if (managed) e.phone = t.errors.phoneRequired;
      else if (phone && phone !== profile?.phone) e.phone = t.errors.phone;
    }
    if (!data.consent) e.consent = t.errors.consent;
    return e;
  }

  function focusFirstError(found: Record<string, string>) {
    const first = Object.keys(found)[0];
    if (!first) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(`rfq-${first}`);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      (el as HTMLInputElement | null)?.focus?.({ preventScroll: true });
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateQuote();
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirstError(found);
      return;
    }
    if (!verifiedEmail) {
      // Chưa đăng nhập: gửi mã 6 số tới email vừa nhập, bản nháp được giữ phòng khi tải lại trang.
      requestCode();
      return;
    }
    send(data.email);
  }

  /** Khung thư theo danh mục, chỉ khi người mua bấm. Ô đã có chữ thì nối thêm bên dưới, không xoá. */
  /** Bấm "+ Quy cách": thêm dòng đó vào yêu cầu và đặt con trỏ ngay sau dấu hai chấm. */
  function addRequirement(label: string) {
    const next = addRequirementLine(data.product_text, label);
    if (next.text.length > 4000) return;
    update("product_text", next.text);
    requestAnimationFrame(() => {
      const box = document.getElementById("rfq-product_text") as HTMLTextAreaElement | null;
      box?.focus();
      box?.setSelectionRange(next.caret, next.caret);
    });
  }

  function applyTemplate() {
    const product = contextProduct?.name ?? data.product_name.trim();
    const hint = localizedCategoryHint(categoryHint(data.category_slug), lang);
    const certs = categorySpecs[data.category_slug]?.certs?.slice(0, 3) ?? [];
    const lines = [
      product ? fill(t.template.lookingFor, { product }) : t.template.lookingForEmpty,
      `${t.template.specification}${hint ? ` (${hint})` : ""}: `,
      t.template.packaging,
      `${t.template.certificates}${certs.length ? ` (${fill(t.template.example, { list: certs.join(", ") })})` : ""}: `,
      t.template.targetPrice,
      t.template.samples,
      t.template.use,
    ];
    const template = lines.join("\n");
    const current = data.product_text.trimEnd();
    update("product_text", (current ? `${current}\n\n${template}` : template).slice(0, 4000));
    requestAnimationFrame(() => document.getElementById("rfq-product_text")?.focus());
  }

  const currentPath = () => window.location.pathname + window.location.search;
  // Nháp mang theo tên tệp (không mang tệp) để sau khi quay lại nhắc người mua đính kèm lại.
  const draftData = () => ({ ...data, attachment_names: attachments.map((file) => file.name) });

  function addFiles(list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!picked.length) return;
    if (picked.some((file) => !FILE_TYPES.includes(file.type))) { setFileError(t.errors.fileType); return; }
    if (picked.some((file) => file.size > MAX_FILE_BYTES)) { setFileError(t.errors.fileSize); return; }
    if (attachments.length + picked.length > MAX_FILES) { setFileError(t.errors.fileCount); return; }
    setFileError(null);
    setMissingFiles([]);
    setAttachments((current) => [...current, ...picked]);
  }

  /** Tải tệp lên RFQ vừa tạo; route kiểm chủ RFQ, loại tệp và hạn 1 giờ. */
  async function uploadFiles(rfqId: string) {
    const body = new FormData();
    for (const file of attachments) body.append("files", file);
    const res = await fetch(`/api/buyer/rfq/${encodeURIComponent(rfqId)}/files`, { method: "POST", body }).catch(() => null);
    return Boolean(res?.ok);
  }

  function requestCode() {
    saveDraft(draftData());
    setAuthError(null);
    startAuth(async () => {
      const res = await requestBuyerSignInAction({ email: data.email, challengeToken: signInToken, next: currentPath(), purpose: "request" }).catch(() => null);
      setSignInRound((round) => round + 1);
      if (!res?.ok) { setAuthError(res?.errorKey ?? "generic"); return; }
      setCode("");
      setCodeSent(true);
    });
  }

  /** Mã đúng thì server đặt phiên người mua, rồi gửi RFQ bằng đúng email vừa xác minh. */
  function confirmCode() {
    setAuthError(null);
    startAuth(async () => {
      const res = await verifyCode(data.email, code);
      if (!res?.ok) { setAuthError(res?.errorKey ?? "generic"); return; }
      const email = data.email.trim().toLowerCase();
      setSignedIn(email);
      setCodeSent(false);
      // Bản nháp chỉ xoá khi yêu cầu đã gửi được (trong send).
      send(email);
    });
  }

  function send(email: string) {
    setServerMsg(null);
    setRestoredMsg(false);
    const utm = new URLSearchParams(window.location.search);
    startSubmit(async () => {
      const res = await submitRfqAction({
        product_name: contextProduct ? null : data.product_name.trim() || null,
        product_text: data.product_text,
        source_product_id: data.source_product_id,
        category_slug: data.category_slug || null,
        grade: data.grade || null,
        quantity: data.quantity ? Number(data.quantity) : null,
        unit: data.unit,
        // Không hỏi trên form: để trống để hệ thống tách từ thư (lib/rfq/enrich.ts chỉ điền ô trống).
        frequency: null,
        incoterm: data.incoterm || null,
        target_price: null,
        target_price_currency: null,
        target_price_unit: null,
        share_target_price: false,
        shipping_method: null,
        payment_terms: data.payment_terms || null,
        destination_country: data.destination_country || null,
        destination_port: data.destination_port.trim() || null,
        needed_by: null,
        shipment_month: data.shipment_month || null,
        marketing_opt_in: data.marketing_opt_in,
        wants_samples: data.wants_samples,
        wants_inspection: false,
        wants_video_call: false,
        preferred_supplier_ids: data.preferred_supplier_ids,
        packaging: null,
        certifications: null,
        message: null,
        // Chỉ bản liên hệ chính người mua đã nhập ở RFQ trước; không có thì bổ sung sau khi gửi.
        company: profile?.company ?? "",
        contact_name: profile?.contact_name ?? "",
        email,
        phone: data.phone.trim() || null,
        country: profile?.country ?? null,
        website: profile?.website ?? null,
        business_type: profile?.business_type ?? null,
        consent: data.consent,
        inquiry_kind: "quote",
        // Một ô đồng ý duy nhất bật cả hai cờ; server vẫn đòi cả hai là true.
        share_contact_consent: data.consent,
        // RFQ chung lên bảng ẩn danh; người mua đổi sang công khai trên trang yêu cầu.
        board_display: "anonymous",
        route: managed ? "vexim" : "public",
        source_page: "/rfq",
        referrer: typeof document !== "undefined" ? document.referrer : null,
        // Đọc từ URL trên trình duyệt: bản dựng sẵn không có searchParams (useSearchParams buộc render phía client).
        utm_source: utm.get("utm_source"),
        utm_medium: utm.get("utm_medium"),
        utm_campaign: utm.get("utm_campaign"),
        honeypot: data.websiteHp,
        challenge_token: challengeToken,
      }).catch(() => null);
      if (!res?.ok) {
        setServerMsg(res?.message ? localizedServerMessage(res.message, lang) : t.form.sendFailed);
        setChallengeRound((round) => round + 1);
        return;
      }
      clearDraft();
      if (res.statusPageUrl && res.rfqId && attachments.length && !directForm) {
        const uploaded = await uploadFiles(res.rfqId);
        if (!uploaded) { setUploadFailedUrl(res.statusPageUrl); return; }
      }
      if (res.statusPageUrl) {
        // ?sent=1: trang yêu cầu mở ô bổ sung công ty và tên ngay đầu trang.
        router.push(rfqHref(`${res.statusPageUrl}?sent=1`, lang));
      } else {
        setHeldMsg(t.form.held);
      }
    });
  }

  // Hỏi về một sản phẩm cụ thể: danh mục đi theo sản phẩm, không cho chọn lại.
  const productTargeted = Boolean(contextProduct) || Boolean(initialProductId && initialCategory);
  const showCategory = !productTargeted;
  const categoryName = categories.find((c) => c.slug === data.category_slug)?.name;
  const guide = REQUIREMENT_COPY[lang === "vi" ? "vi" : "en"];
  const hintText = contextProduct ? null : localizedCategoryHint(categoryHint(data.category_slug), lang);

  // Tiến độ các ô bắt buộc, hiển thị ngay để người mua biết còn thiếu gì.
  const authMessages = buyerAuthMessages[lang];
  const sendDisabled = busy || authBusy || !challengeToken || !!heldMsg || !!uploadFailedUrl;

  return (
    <form onSubmit={submit} noValidate className="mt-8">
      <div className="min-w-0 space-y-4">
        {similar && !restoredMsg && (
          <div role="status" className="rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-[13.5px] text-ink-800">
            {t.form.similarPrefilled}
          </div>
        )}
        {restoredMsg && (
          <div role="status" className="rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-[13.5px] text-ink-800">
            {t.form.restored}
          </div>
        )}
        {serverMsg && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-800">{serverMsg}</div>
        )}
        {heldMsg && <div role="status" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">{heldMsg}</div>}
        {uploadFailedUrl && (
          <div role="status" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] leading-relaxed text-amber-900">
            {t.form.uploadFailed}{" "}
            <Link href={rfqHref(uploadFailedUrl, lang)} className="font-semibold underline">{t.form.viewRequest}</Link>
          </div>
        )}

        {contextProduct ? (
          <section aria-labelledby="rfq-product-context" className="card p-5 sm:p-6">
            <div className="flex items-start gap-4">
              {contextProduct.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={contextProduct.imageUrl} alt={contextProduct.name} className="h-16 w-16 shrink-0 rounded-lg border border-ink-200 object-cover" />
              ) : (
                <span aria-hidden="true" className="h-16 w-16 shrink-0 rounded-lg border border-ink-200 bg-ink-50" />
              )}
              <div className="min-w-0">
                <p className="text-[11.5px] text-ink-500">{t.form.askingAbout}</p>
                <p id="rfq-product-context" className="break-words text-[15px] font-bold leading-snug text-ink-900">{contextProduct.name}</p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-600">
                  {t.form.from} <Link href={contextProduct.supplierHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">{contextProduct.supplierName}</Link>
                  {contextProduct.checks.length > 0 && <> · <span className="text-emerald-700">{contextProduct.checks.map((c) => `✓ ${c}`).join(" · ")}</span></>}
                </p>
              </div>
            </div>

            {(contextProduct.grade || contextProduct.moq || contextProduct.referencePrice || contextProduct.exportPort) && (
              <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-ink-700">
                {contextProduct.grade && <div><dt className="inline text-ink-500">{t.form.grade} </dt><dd className="inline font-semibold text-ink-900">{contextProduct.grade}</dd></div>}
                {contextProduct.moq && <div><dt className="inline text-ink-500">{t.form.moq} </dt><dd className="inline font-semibold text-ink-900">{contextProduct.moq}</dd></div>}
                {contextProduct.referencePrice && (
                  <div>
                    <dt className="inline text-ink-500">{t.form.reference} </dt>
                    <dd className="inline font-semibold text-ink-900">{contextProduct.referencePrice}{contextProduct.incoterm ? ` ${contextProduct.incoterm}` : ""}</dd>
                    {contextProduct.priceUpdatedAt && <span className="text-ink-500"> · {fill(t.form.updated, { date: contextProduct.priceUpdatedAt })}</span>}
                  </div>
                )}
                {contextProduct.exportPort && <div><dt className="inline text-ink-500">{t.form.shipsFrom} </dt><dd className="inline font-semibold text-ink-900">{contextProduct.exportPort}</dd></div>}
              </dl>
            )}

            {contextProduct.certificates.length > 0 && (
              <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-600">
                <span>{t.form.supplierHolds}</span>
                {contextProduct.certificates.map((certificate) => (
                  <span key={certificate} className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11.5px] font-semibold text-teal-900">{certificate}</span>
                ))}
                <Link href={`${contextProduct.supplierHref}#certificates`} target="_blank" rel="noopener noreferrer" className="ml-1 font-semibold text-brand-700 underline">{t.form.seeCertificates}</Link>
              </p>
            )}

            {(contextProduct.packaging || contextProduct.leadTime) && (
              <details className="mt-3 rounded-lg border border-ink-200 px-3 py-2">
                <summary className="cursor-pointer text-[12.5px] font-semibold text-ink-700">{t.form.packagingLeadTime}</summary>
                <dl className="mt-2 space-y-1 text-[12.5px] text-ink-700">
                  {contextProduct.packaging && <div><dt className="inline text-ink-500">{t.form.packaging} </dt><dd className="inline">{contextProduct.packaging}</dd></div>}
                  {contextProduct.leadTime && <div><dt className="inline text-ink-500">{t.form.leadTime} </dt><dd className="inline">{contextProduct.leadTime}</dd></div>}
                </dl>
              </details>
            )}

            <p className="mt-4 border-t border-ink-100 pt-3 text-[12.5px] leading-relaxed text-ink-600">
              {t.form.directNote.join(" ")}
            </p>
          </section>
        ) : initialSuppliers.length > 0 ? (
          <p className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-[13.5px] leading-relaxed text-ink-700">
            {t.form.requestingFrom} <strong className="text-ink-900">{initialSuppliers.map((s) => s.name).join(", ")}</strong>.
            {" "}{t.form.directNoteMany.join(" ")}
          </p>
        ) : null}

        <section aria-labelledby="rfq-title" className="card space-y-5 p-5 sm:p-6">
          <div>
            <h2 id="rfq-title" className="text-[16px] font-bold text-ink-900">{t.form.inquiryTitle}</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-600">
              {directForm
                ? t.form.inquiryDirect
                : managed ? t.form.inquiryManaged
                : t.form.inquiryGeneral.join(" ")}
            </p>
          </div>

          {!contextProduct && (
            <Field label={t.form.productName} required error={errors.product_name} id="rfq-product_name">
              <input id="rfq-product_name" className="input" maxLength={150} autoComplete="off" value={data.product_name}
                onChange={(e) => update("product_name", e.target.value)} placeholder={t.form.productPlaceholder} />
            </Field>
          )}
          {/* Danh mục tự đoán từ chữ người mua gõ; đổi được ngay tại chỗ. */}
          {showCategory && (categoryName || categoryOpen) && (
            <div className="-mt-3 text-[12.5px] leading-relaxed text-ink-600" data-testid="rfq-category-line">
              {categoryOpen ? (
                <label className="flex flex-wrap items-center gap-2">
                  <span>{t.form.category}</span>
                  <select id="rfq-category_slug" className="input h-9 w-auto min-w-[200px] py-1 text-[13px]" value={data.category_slug}
                    onChange={(e) => { setCategoryTouched(true); update("category_slug", e.target.value); }}>
                    <option value="">{t.form.notSure}</option>
                    {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </select>
                </label>
              ) : (
                <p>
                  {t.form.category} <span className="font-semibold text-ink-900">{categoryName}</span>
                  {!categoryTouched && <span className="text-ink-500"> {t.form.suggested}</span>}{" "}
                  <button type="button" onClick={() => { setCategoryOpen(true); requestAnimationFrame(() => document.getElementById("rfq-category_slug")?.focus()); }}
                    className="font-semibold text-brand-700 underline">{t.form.change}</button>
                </p>
              )}
            </div>
          )}

          <div>
            <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
              <label htmlFor="rfq-product_text" className="block text-[12.5px] font-semibold text-ink-700">
                {contextProduct ? t.form.requirementsOptional : t.form.requirements} {!contextProduct && <span className="text-red-500">*</span>}
              </label>
              <div className="flex flex-wrap gap-2">
                {!contextProduct && <button type="button" onClick={() => setExampleOpen((open) => !open)} aria-expanded={exampleOpen} aria-controls="rfq-example"
                  className="inline-flex min-h-8 items-center rounded-full border border-ink-200 px-3 text-[12px] font-semibold text-brand-700 hover:border-brand-300 hover:bg-brand-50">
                  {exampleOpen ? guide.hide : guide.show}
                </button>}
                <button type="button" onClick={applyTemplate}
                  className="inline-flex min-h-8 items-center rounded-full border border-ink-200 px-3 text-[12px] font-semibold text-brand-700 hover:border-brand-300 hover:bg-brand-50">
                  {t.form.useTemplate}
                </button>
              </div>
            </div>
            {exampleOpen && !contextProduct && <RfqExamplePanel id="rfq-example" family={productFamily(data.category_slug, data.product_name)} locale={lang} />}
            <textarea
              id="rfq-product_text"
              rows={7}
              maxLength={4000}
              aria-invalid={Boolean(errors.product_text) || undefined}
              className="input resize-y"
              value={data.product_text}
              onChange={(e) => update("product_text", e.target.value)}
              placeholder={contextProduct
                ? t.form.requirementsPlaceholderProduct
                : t.form.requirementsPlaceholder}
            />
            <span className="mt-1 flex items-start justify-between gap-3 text-[11.5px]">
              {errors.product_text
                ? <span className="text-red-600">{errors.product_text}</span>
                : <span className="text-ink-500">{hintText ? fill(t.form.suppliersNeed, { hint: hintText }) : contextProduct ? t.form.suppliersQuoteFaster : null}</span>}
              <span className="shrink-0 tabular-nums text-ink-400">{data.product_text.length}/4000</span>
            </span>
            {!contextProduct && <RequirementCheck covered={coveredRequirements(`${data.product_name}\n${data.product_text}`)} locale={lang} onAdd={addRequirement} />}
          </div>

          {/* Chỉ RFQ chung nhận tệp (chỉ Vexim xem khi duyệt đăng); RFQ gửi thẳng NCC không có. */}
          {!directForm && (
            <Field label={t.form.files} error={fileError ?? undefined} id="rfq-files"
              hint={t.form.filesHint}>
              <input ref={fileInputRef} id="rfq-files" type="file" multiple accept={FILE_ACCEPT} className="sr-only" onChange={(e) => addFiles(e.target.files)} />
              {attachments.length > 0 && (
                <ul className="mb-2 space-y-1.5">
                  {attachments.map((file, index) => (
                    <li key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-[12.5px] text-ink-700">
                      <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-500" />
                      <span className="min-w-0 flex-1 truncate">{file.name}</span>
                      <span className="shrink-0 tabular-nums text-ink-500">{formatBytes(file.size)}</span>
                      <button type="button" onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                        aria-label={fill(t.form.removeFile, { name: file.name })} className="rounded p-1 text-ink-500 hover:bg-ink-100 hover:text-ink-900">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {missingFiles.length > 0 && (
                <p className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-900">
                  {fill(t.form.attachAgain, { names: missingFiles.join(", ") })}
                </p>
              )}
              {attachments.length < MAX_FILES && (
                <button type="button" onClick={() => fileInputRef.current?.click()} className="btn btn-ghost min-h-10 border border-dashed border-ink-300">
                  <Paperclip className="h-4 w-4" /> {t.form.addFiles}
                </button>
              )}
            </Field>
          )}

          <div className="@container">
            <div className="grid gap-4 @min-[640px]:grid-cols-2">
              <Field
                label={t.form.quantity}
                required
                error={errors.quantity}
                id="rfq-quantity"
                hint={contextProduct?.moq ? fill(t.form.moqHint, { moq: contextProduct.moq }) : undefined}
              >
                <div className="flex">
                  <input
                    id="rfq-quantity"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    className="input min-w-[120px] flex-1 rounded-r-none"
                    value={data.quantity}
                    onChange={(e) => update("quantity", e.target.value)}
                    placeholder={t.form.quantityPlaceholder}
                  />
                  <select
                    aria-label={t.form.unit}
                    className="input w-[110px] shrink-0 rounded-l-none border-l-0"
                    value={data.unit}
                    onChange={(e) => update("unit", e.target.value)}
                  >
                    {UNITS.map((u) => <option key={u}>{u}</option>)}
                  </select>
                </div>
                {data.unit === "MT" && Number(data.quantity) >= LARGE_MT && (
                  <p role="status" data-testid="unit-check" className="mt-1.5 rounded-md bg-amber-50 px-2.5 py-1.5 text-[12.5px] leading-5 text-amber-900">
                    {fill(t.form.unitCheck, { quantity: data.quantity, kg: (Number(data.quantity) * 1000).toLocaleString("en-US") })}{" "}
                    <button type="button" onClick={() => update("unit", "kg")} className="font-semibold underline">{fill(t.form.unitUseKg, { quantity: data.quantity })}</button>
                  </p>
                )}
              </Field>
              <Field label={t.form.destination} required error={errors.destination_country} id="rfq-destination_country">
                {/* Danh sách nước chung (lib/countries.ts); chỉ nhận tên trong danh sách. */}
                <CountryInput id="rfq-destination_country" value={data.destination_country} maxLength={LIMITS.destination_country} placeholder={t.form.destinationPlaceholder}
                  onChange={(value) => update("destination_country", value)} ariaInvalid={Boolean(errors.destination_country)} />
              </Field>
              <Field label={t.form.destinationPort} id="rfq-destination_port" hint={t.form.destinationPortHint}>
                <input id="rfq-destination_port" className="input" value={data.destination_port} maxLength={LIMITS.destination_port}
                  onChange={(e) => update("destination_port", e.target.value)} placeholder={t.form.destinationPortPlaceholder} />
              </Field>
              <Field label={t.form.whenNeeded} id="rfq-shipment_month">
                {/* Ô chọn tháng của trình duyệt; giá trị vẫn là YYYY-MM. */}
                <input type="month" id="rfq-shipment_month" className="input" value={data.shipment_month} onChange={(e) => update("shipment_month", e.target.value)} />
              </Field>
              <Field label={t.form.incoterm} id="rfq-incoterm"
                hint={contextProduct?.incoterm ? fill(t.form.incotermHintProduct, { incoterm: contextProduct.incoterm }) : undefined}>
                <select id="rfq-incoterm" className="input" value={data.incoterm} onChange={(e) => update("incoterm", e.target.value)}>
                  <option value="">{t.form.incotermNotSure}</option>
                  {INCOTERMS.map((i) => <option key={i}>{i}</option>)}
                </select>
              </Field>
              <Field label={t.form.payment} id="rfq-payment_terms" hint={data.payment_terms === "other" ? t.form.paymentOtherHint : paymentTermNote(data.payment_terms, lang) ?? undefined}>
                <select id="rfq-payment_terms" className="input" value={data.payment_terms} onChange={(e) => update("payment_terms", e.target.value)}>
                  <option value="">{t.form.paymentNotSure}</option>
                  {PAYMENT_TERMS.map((p) => <option key={p} value={p}>{PAYMENT_TERM_LABELS[lang][p]}</option>)}
                </select>
              </Field>
            </div>
          </div>
          {data.wants_samples && (
            <p className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-[12px] font-semibold text-brand-800">
              {t.form.samplesRequested}
              <button type="button" onClick={() => update("wants_samples", false)} aria-label={t.form.removeSamples} className="rounded-full p-0.5 hover:bg-brand-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </p>
          )}

          {/* Gửi: email đã xác minh, một ô đồng ý, mã 6 số nếu chưa đăng nhập. */}
          <div className="@container space-y-3 border-t border-ink-100 pt-4">
            <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 @min-[640px]:grid-cols-2">
              {verifiedEmail ? (
                <div className="min-w-0">
                  <p className="mb-1 text-[12.5px] font-semibold text-ink-700">{t.form.sendingAs}</p>
                  <p className="input truncate bg-ink-50 font-semibold text-ink-900" title={verifiedEmail}>{verifiedEmail}</p>
                  {profile?.company && <p className="mt-0.5 truncate text-[11.5px] text-ink-500">{profile.company}</p>}
                </div>
              ) : (
                <Field label={t.form.workEmail} required error={errors.email} id="rfq-email"
                  hint={t.form.emailHint}>
                  {/* Đã gửi mã thì khoá ô: server chỉ nhận RFQ từ đúng email đã xác minh. */}
                  <input id="rfq-email" readOnly={codeSent} autoComplete="email" type="email" maxLength={LIMITS.email}
                    className={cx("input", codeSent && "bg-ink-50")} value={data.email} onChange={(e) => update("email", e.target.value)} placeholder={t.form.emailPlaceholder} />
                </Field>
              )}
              {/* Chỉ bắt buộc khi nhờ Vexim tìm. Dòng dưới ô nói rõ ai thấy số này. */}
              <Field label={t.form.phone} required={managed} error={errors.phone} id="rfq-phone"
                hint={directForm ? t.form.phoneHintDirect : managed ? t.form.phoneHintManaged : t.form.phoneHint}>
                <input id="rfq-phone" type="tel" autoComplete="tel" maxLength={LIMITS.phone} className="input"
                  value={data.phone} onChange={(e) => update("phone", e.target.value)} placeholder={t.form.phonePlaceholder} />
              </Field>
            </div>
            {/* Không tick thì yêu cầu lên bảng công khai như mặc định. Đặt ngay trên ô đồng ý vì ô đó đổi nội dung theo lựa chọn này. */}
            {managedOption && !directForm && (
              <div className={cx("rounded-xl border p-4", managed ? "border-brand-600 bg-brand-50" : "border-brand-200 bg-brand-50/50")}>
                <label className="flex cursor-pointer items-start gap-3">
                  <input id="rfq-managed" type="checkbox" checked={managed} aria-describedby="rfq-managed-info"
                    onChange={(e) => {
                      // Mỗi lựa chọn chia sẻ thông tin khác nhau: đổi lựa chọn thì phải đồng ý lại.
                      update("route", e.target.checked ? "vexim" : "public");
                      update("consent", false);
                    }} className="mt-0.5 h-5 w-5 shrink-0 rounded border-ink-300 text-brand-600 focus:ring-brand-500" />
                  <span className="text-[15px] font-bold leading-snug text-ink-900">{t.form.managed.label}</span>
                </label>
                <div id="rfq-managed-info" className="ml-8 mt-1 text-[13px] leading-relaxed text-ink-700">
                  <p>{t.form.managed.pitch}</p>
                  {/* Mở tab mới để không mất nội dung đang nhập. */}
                  <Link href={managedFeesHref(lang)} prefetch={false} target="_blank" rel="noopener noreferrer"
                    className="mt-1 inline-block font-semibold text-brand-700 underline">{t.form.managed.more}</Link>
                </div>
              </div>
            )}
            <label className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-700">
              <input id="rfq-consent" type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                checked={data.consent} onChange={(e) => update("consent", e.target.checked)} />
              <span>
                {t.form.agreeTo}{" "}
                <Link prefetch={false} href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">{t.form.terms}</Link> {t.form.and}{" "}
                <Link prefetch={false} href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">{t.form.privacy}</Link>.{" "}
                {directForm
                  ? t.form.consentDirect.join(" ")
                  : managed ? t.form.consentManaged.join(" ")
                  : t.form.consentGeneral.join(" ")}{" "}
                <span className="text-red-500">*</span>
              </span>
            </label>
            {errors.consent && <p className="pl-6 text-[12px] text-red-600">{errors.consent}</p>}
            <label className="flex items-start gap-2 text-[12.5px] text-ink-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-300 text-brand-600 focus:ring-brand-500" checked={data.marketing_opt_in} onChange={(e) => update("marketing_opt_in", e.target.checked)} />
              <span>{t.form.marketing}</span>
            </label>
            {authError && (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-red-800">
                {authMessages.errors[authError]}
              </p>
            )}
            {!verifiedEmail && codeSent ? (
              /* Bước xác minh email ngay trong form: không mở hộp đăng nhập, không mất dữ liệu đã điền. */
              <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/60 p-4">
                <label htmlFor="rfq-code" className="block text-[13px] font-semibold text-ink-900">
                  {t.form.enterCode} <span className="break-all">{data.email}</span>
                </label>
                <input
                  id="rfq-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={6}
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (code.length === 6) confirmCode(); } }}
                  className="input max-w-[220px] text-center text-xl font-bold tracking-[0.4em]"
                  placeholder="000000"
                />
                <p className="text-[11.5px] leading-relaxed text-ink-500">{t.form.codeNote}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="button" onClick={confirmCode} className="btn btn-primary min-h-12 justify-center px-6 text-base font-bold" disabled={sendDisabled || code.length !== 6}>
                    {authBusy || busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
                    {t.form.confirmSend}
                  </button>
                  <button type="button" onClick={requestCode} disabled={authBusy || !signInToken} className="text-[12.5px] font-semibold text-brand-700 hover:underline disabled:opacity-50">{t.form.resendCode}</button>
                  <button type="button" onClick={() => { setCodeSent(false); setCode(""); setAuthError(null); }} className="text-[12.5px] font-semibold text-ink-600 hover:underline">{t.form.changeEmail}</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button type="submit" className="btn btn-primary min-h-12 w-full justify-center px-8 text-base font-bold sm:w-auto"
                  disabled={sendDisabled || (!verifiedEmail && !signInToken)}>
                  {busy || authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
                  {verifiedEmail ? t.form.send : t.form.verifySend}
                </button>
              </div>
            )}
            {!verifiedEmail && !codeSent && (
              <p className="text-right text-[12px] text-ink-500">{t.form.codeExplain}</p>
            )}
            {!verifiedEmail && !codeSent && (
              <p className="flex flex-wrap items-center justify-end gap-1.5 text-[12.5px] text-ink-600">
                <span>{t.form.preferGoogle}</span>
                {/* Google chuyển trang: lưu nháp trước, quay lại đúng URL này thì form tự khôi phục. */}
                <a href={`/api/auth/google/buyer/start?next=${encodeURIComponent(googleNext)}`} rel="nofollow" onClick={() => saveDraft(draftData())}
                  className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline">
                  <GoogleGIcon /> {t.form.confirmGoogle}
                </a>
              </p>
            )}
            {/* Chống bot cho bước gửi mã; chỉ cần khi chưa đăng nhập. */}
            {!verifiedEmail && <FormChallenge key={signInRound} purpose="buyer-sign-in" messages={authMessages.challenge} onChange={(token) => setSignInToken(token ?? null)} />}
          </div>
        </section>
        <div aria-hidden className="pointer-events-none absolute left-[-9999px] top-auto h-0 w-0 overflow-hidden">
          <label>{t.form.honeypot} <input tabIndex={-1} autoComplete="off" value={data.websiteHp} onChange={(e) => update("websiteHp", e.target.value)} /></label>
        </div>
        {/* Widget chống bot chạy ngầm từ lúc mở trang, nên luôn được mount. */}
        <FormChallenge purpose="rfq" messages={authMessages.challenge} onChange={setChallengeToken} refreshKey={challengeRound} />
      </div>

    </form>
  );
}

type DraftData = Record<string, unknown>;

/** Bản nháp chỉ khớp đúng URL (cùng sản phẩm, cùng NCC chỉ định) và còn hạn. */
function readDraft(): { data: DraftData } | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as { path?: string; savedAt?: number; data?: DraftData };
    const here = window.location.pathname + window.location.search;
    if (!draft?.data || draft.path !== here || typeof draft.savedAt !== "number" || Date.now() - draft.savedAt > DRAFT_TTL_MS) return null;
    return { data: draft.data };
  } catch {
    return null;
  }
}

function saveDraft(data: DraftData) {
  try {
    // Không lưu honeypot.
    const { websiteHp: _hp, ...rest } = data;
    void _hp;
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ path: window.location.pathname + window.location.search, savedAt: Date.now(), data: rest }));
  } catch {
    // Trình duyệt chặn lưu trữ: đăng nhập bằng mã vẫn gửi tiếp tại chỗ, chỉ mất bản nháp khi đi qua Google.
  }
}

function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function clearDraft() {
  try { window.sessionStorage.removeItem(DRAFT_KEY); } catch { /* bỏ qua */ }
}

function Field({
  label,
  hint,
  required,
  error,
  id,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  error?: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block" htmlFor={id} data-invalid={error ? "true" : undefined}>
      <span className="mb-1 block text-[12.5px] font-semibold text-ink-700">
        {label} {required && <span className="text-red-500">*</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-0.5 block text-[11.5px] text-ink-400">{hint}</span>}
      {error && <span className="mt-0.5 block text-[11.5px] text-red-600">{error}</span>}
    </label>
  );
}
