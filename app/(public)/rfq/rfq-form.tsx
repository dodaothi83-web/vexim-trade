"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, Loader2, MailCheck, Paperclip, X } from "lucide-react";

import { submitRfqAction } from "./actions";
import { FormChallenge } from "@/components/form-challenge";
import { useBuyerEnquiryAuth } from "@/components/buyer-enquiry-auth";
import { GoogleGIcon } from "@/components/google-g-icon";
import { requestBuyerSignInAction, verifyBuyerCodeAction } from "@/app/(public)/buyer/sign-in/actions";
import { buyerAuthMessages, type BuyerAuthErrorKey } from "@/lib/i18n/buyer-auth";
import { usePublicSession, usePublicSessionActions } from "@/lib/buyer/public-session-context";
import { RFQ_FIELD_LIMITS as LIMITS } from "@/lib/rfq/input-limits";
import { categoryHint, detectCategory } from "@/lib/rfq/category-detect";
import type { RfqContactProfile } from "@/lib/rfq/buyer-profile";
import { cx } from "@/components/ui";
import { CountryInput } from "@/components/country-input";
import { canonicalCountryName } from "@/lib/countries";
import type { RfqProductContext } from "@/lib/public/rfq-product-context";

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

// New enquiries use comparable weight units; packaging belongs in the request details.
const UNITS = ["MT", "kg"];
const INCOTERMS = ["FOB", "CIF", "CFR", "EXW", "DAP", "FCA"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Form thư hỏi hàng (12/2026): **một màn hình**, như một lá thư hỏi hàng trên các sàn B2B.
 *
 * Bắt buộc: tên sản phẩm, yêu cầu chi tiết (lời của người mua), số lượng, nơi giao đến, email
 * đã xác minh. Tuỳ chọn: tệp (chỉ RFQ chung), tháng cần hàng, Incoterm. Quy cách, đóng gói,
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
}: Props) {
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
    // Không điền sẵn tiêu đề sản phẩm: người mua tự gõ tên và yêu cầu bằng lời của họ.
    product_name: "",
    product_text: "",
    source_product_id: initialProductId,
    // Grade của sản phẩm đã mở (từ link) vẫn được gửi; form không hỏi lại.
    grade: initialGrade,
    quantity: "",
    unit: "MT",
    incoterm: "",
    shipment_month: "",
    destination_country: "",
    wants_samples: wantsSamples,
    preferred_supplier_ids: initialSupplierIds,
    email: buyerEmail,
    consent: false,
    marketing_opt_in: false,
    // Honeypot
    websiteHp: "",
  }));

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
        if (active && body?.profile) setProfile(body.profile);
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
    if (!contextProduct && !data.product_name.trim()) e.product_name = "Enter the product you are looking for.";
    if (!contextProduct && data.product_text.trim().length < MIN_DETAILS) e.product_text = "Tell suppliers a little more: specification, packaging or how you will use it.";
    if (!data.quantity || Number(data.quantity) <= 0) e.quantity = "Enter a quantity.";
    if (!data.destination_country.trim()) e.destination_country = "Pick a destination.";
    else if (!canonicalCountryName(data.destination_country)) e.destination_country = "Choose a country from the list.";
    if (!EMAIL_RE.test(data.email)) e.email = "Enter a valid work email.";
    if (!data.consent) e.consent = "Please tick the box to agree before sending.";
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
  function applyTemplate() {
    const product = contextProduct?.name ?? data.product_name.trim();
    const hint = categoryHint(data.category_slug);
    const certs = categorySpecs[data.category_slug]?.certs?.slice(0, 3) ?? [];
    const lines = [
      product ? `We are looking for ${product}.` : "We are looking for:",
      `Specification${hint ? ` (${hint})` : ""}: `,
      "Packaging: ",
      `Certificates needed${certs.length ? ` (e.g. ${certs.join(", ")})` : ""}: `,
      "Target price: ",
      "Samples needed: ",
      "How we will use it: ",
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
    if (picked.some((file) => !FILE_TYPES.includes(file.type))) { setFileError("Only PDF, JPG, PNG and WEBP files are supported."); return; }
    if (picked.some((file) => file.size > MAX_FILE_BYTES)) { setFileError("Each file must be 2 MB or smaller."); return; }
    if (attachments.length + picked.length > MAX_FILES) { setFileError("Attach up to 3 files."); return; }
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
      const res = await requestBuyerSignInAction({ email: data.email, challengeToken: signInToken, next: currentPath() }).catch(() => null);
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
      const res = await verifyBuyerCodeAction({ email: data.email, code, next: currentPath() }).catch(() => null);
      if (!res?.ok) { setAuthError(res?.errorKey ?? "generic"); return; }
      const email = data.email.trim().toLowerCase();
      setSignedIn(email);
      setCodeSent(false);
      clearDraft();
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
        destination_country: data.destination_country || null,
        destination_port: null,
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
        phone: profile?.phone ?? null,
        country: profile?.country ?? null,
        website: profile?.website ?? null,
        business_type: profile?.business_type ?? null,
        consent: data.consent,
        inquiry_kind: "quote",
        // Một ô đồng ý duy nhất bật cả hai cờ; server vẫn đòi cả hai là true.
        share_contact_consent: data.consent,
        // RFQ chung lên bảng ẩn danh; người mua đổi sang công khai trên trang yêu cầu.
        board_display: "anonymous",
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
        setServerMsg(res?.message ?? "We could not send your request. Please check your connection and try again.");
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
        router.push(`${res.statusPageUrl}?sent=1`);
      } else {
        setHeldMsg("Your buying request is saved and under review. Check your account for updates.");
      }
    });
  }

  // Hỏi về một sản phẩm cụ thể: danh mục đi theo sản phẩm, không cho chọn lại.
  const productTargeted = Boolean(contextProduct) || Boolean(initialProductId && initialCategory);
  const showCategory = !productTargeted;
  const categoryName = categories.find((c) => c.slug === data.category_slug)?.name;
  const hintText = contextProduct ? null : categoryHint(data.category_slug);

  // Tiến độ các ô bắt buộc, hiển thị ngay để người mua biết còn thiếu gì.
  const requiredChecks = [
    ...(contextProduct
      ? [{ key: "product", label: "Product", done: true }]
      : [
        { key: "product_name", label: "Product name", done: Boolean(data.product_name.trim()) },
        { key: "product_text", label: "Your requirements", done: data.product_text.trim().length >= MIN_DETAILS },
      ]),
    { key: "quantity", label: "Quantity", done: Boolean(data.quantity) && Number(data.quantity) > 0 },
    { key: "destination_country", label: "Destination country", done: Boolean(canonicalCountryName(data.destination_country)) },
    // Chưa đăng nhập: email được xác minh lúc gửi, nên dòng này tick khi email hợp lệ.
    { key: "email", label: "Work email", done: EMAIL_RE.test(data.email) },
  ];
  const completed = requiredChecks.filter((c) => c.done).length;
  const authMessages = buyerAuthMessages.en;
  const sendDisabled = busy || authBusy || !challengeToken || !!heldMsg || !!uploadFailedUrl;

  return (
    <form onSubmit={submit} noValidate className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_290px] lg:items-start">
      <div className="min-w-0 space-y-4">
        {restoredMsg && (
          <div role="status" className="rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-[13.5px] text-ink-800">
            Your request is restored. Check the details and send it.
          </div>
        )}
        {serverMsg && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-800">{serverMsg}</div>
        )}
        {heldMsg && <div role="status" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">{heldMsg}</div>}
        {uploadFailedUrl && (
          <div role="status" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] leading-relaxed text-amber-900">
            Your request is sent, but your files could not be uploaded. Share them when Vexim contacts you.{" "}
            <Link href={uploadFailedUrl} className="font-semibold underline">View your request</Link>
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
                <p className="text-[11.5px] text-ink-500">You are asking about</p>
                <p id="rfq-product-context" className="break-words text-[15px] font-bold leading-snug text-ink-900">{contextProduct.name}</p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-600">
                  from <Link href={contextProduct.supplierHref} className="font-semibold text-brand-700 hover:underline">{contextProduct.supplierName}</Link>
                  {contextProduct.checks.length > 0 && <> · <span className="text-emerald-700">{contextProduct.checks.map((c) => `✓ ${c}`).join(" · ")}</span></>}
                </p>
              </div>
            </div>

            {(contextProduct.grade || contextProduct.moq || contextProduct.referencePrice || contextProduct.exportPort) && (
              <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-ink-700">
                {contextProduct.grade && <div><dt className="inline text-ink-500">Grade </dt><dd className="inline font-semibold text-ink-900">{contextProduct.grade}</dd></div>}
                {contextProduct.moq && <div><dt className="inline text-ink-500">MOQ </dt><dd className="inline font-semibold text-ink-900">{contextProduct.moq}</dd></div>}
                {contextProduct.referencePrice && (
                  <div>
                    <dt className="inline text-ink-500">Reference </dt>
                    <dd className="inline font-semibold text-ink-900">{contextProduct.referencePrice}{contextProduct.incoterm ? ` ${contextProduct.incoterm}` : ""}</dd>
                    {contextProduct.priceUpdatedAt && <span className="text-ink-500"> · updated {contextProduct.priceUpdatedAt}</span>}
                  </div>
                )}
                {contextProduct.exportPort && <div><dt className="inline text-ink-500">Ships from </dt><dd className="inline font-semibold text-ink-900">{contextProduct.exportPort}</dd></div>}
              </dl>
            )}

            {contextProduct.certificates.length > 0 && (
              <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-600">
                <span>Supplier holds:</span>
                {contextProduct.certificates.map((certificate) => (
                  <span key={certificate} className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11.5px] font-semibold text-teal-900">{certificate}</span>
                ))}
                <Link href={`${contextProduct.supplierHref}#certificates`} className="ml-1 font-semibold text-brand-700 underline">See certificates</Link>
              </p>
            )}

            {(contextProduct.packaging || contextProduct.leadTime) && (
              <details className="mt-3 rounded-lg border border-ink-200 px-3 py-2">
                <summary className="cursor-pointer text-[12.5px] font-semibold text-ink-700">Packaging and lead time</summary>
                <dl className="mt-2 space-y-1 text-[12.5px] text-ink-700">
                  {contextProduct.packaging && <div><dt className="inline text-ink-500">Packaging </dt><dd className="inline">{contextProduct.packaging}</dd></div>}
                  {contextProduct.leadTime && <div><dt className="inline text-ink-500">Lead time </dt><dd className="inline">{contextProduct.leadTime}</dd></div>}
                </dl>
              </details>
            )}

            <p className="mt-4 border-t border-ink-100 pt-3 text-[12.5px] leading-relaxed text-ink-600">
              This request goes straight to the selected supplier. Vexim does not review or manage your direct transaction. If it does not work out, post a buying request instead.
            </p>
          </section>
        ) : initialSuppliers.length > 0 ? (
          <p className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-[13.5px] leading-relaxed text-ink-700">
            You are requesting a quote from <strong className="text-ink-900">{initialSuppliers.map((s) => s.name).join(", ")}</strong>.
            This request goes straight to the selected supplier(s). Vexim does not review or manage your direct transaction. If it does not work out, post a buying request instead.
          </p>
        ) : null}

        <section aria-labelledby="rfq-title" className="card space-y-5 p-5 sm:p-6">
          <div>
            <h2 id="rfq-title" className="text-[16px] font-bold text-ink-900">Your inquiry</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-600">
              {directForm
                ? "Tell the supplier what you need in a few lines. Their reply arrives in your Vexim account."
                : "Tell us what you are looking for in a few lines. After Vexim checks your request, suppliers in this product category contact you and chat with you in your Vexim account."}
            </p>
          </div>

          {!contextProduct && (
            <Field label="Product name" required error={errors.product_name} id="rfq-product_name">
              <input id="rfq-product_name" className="input" maxLength={150} autoComplete="off" value={data.product_name}
                onChange={(e) => update("product_name", e.target.value)} placeholder="e.g. Cashew kernels W320" />
            </Field>
          )}
          {/* Danh mục tự đoán từ chữ người mua gõ; đổi được ngay tại chỗ. */}
          {showCategory && (categoryName || categoryOpen) && (
            <div className="-mt-3 text-[12.5px] leading-relaxed text-ink-600" data-testid="rfq-category-line">
              {categoryOpen ? (
                <label className="flex flex-wrap items-center gap-2">
                  <span>Category:</span>
                  <select id="rfq-category_slug" className="input h-9 w-auto min-w-[200px] py-1 text-[13px]" value={data.category_slug}
                    onChange={(e) => { setCategoryTouched(true); update("category_slug", e.target.value); }}>
                    <option value="">Not sure</option>
                    {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </select>
                </label>
              ) : (
                <p>
                  Category: <span className="font-semibold text-ink-900">{categoryName}</span>
                  {!categoryTouched && <span className="text-ink-500"> (suggested)</span>}{" "}
                  <button type="button" onClick={() => { setCategoryOpen(true); requestAnimationFrame(() => document.getElementById("rfq-category_slug")?.focus()); }}
                    className="font-semibold text-brand-700 underline">Change</button>
                </p>
              )}
            </div>
          )}

          <div>
            <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
              <label htmlFor="rfq-product_text" className="block text-[12.5px] font-semibold text-ink-700">
                {contextProduct ? "Your requirements (optional)" : "Your requirements"} {!contextProduct && <span className="text-red-500">*</span>}
              </label>
              <button type="button" onClick={applyTemplate}
                className="inline-flex min-h-8 items-center rounded-full border border-ink-200 px-3 text-[12px] font-semibold text-brand-700 hover:border-brand-300 hover:bg-brand-50">
                Use a template
              </button>
            </div>
            <textarea
              id="rfq-product_text"
              rows={7}
              maxLength={4000}
              aria-invalid={Boolean(errors.product_text) || undefined}
              className="input resize-y"
              value={data.product_text}
              onChange={(e) => update("product_text", e.target.value)}
              placeholder={contextProduct
                ? "Anything specific about this product? e.g. moisture, size, packaging or taste preferences"
                : "Specification, packaging, certificates, target price, samples, how you will use it..."}
            />
            <span className="mt-1 flex items-start justify-between gap-3 text-[11.5px]">
              {errors.product_text
                ? <span className="text-red-600">{errors.product_text}</span>
                : <span className="text-ink-500">{hintText ? `Suppliers usually need: ${hintText}.` : "Suppliers quote faster when they know the specification and packaging."}</span>}
              <span className="shrink-0 tabular-nums text-ink-400">{data.product_text.length}/4000</span>
            </span>
          </div>

          {/* Chỉ RFQ chung nhận tệp (chỉ Vexim xem khi duyệt đăng); RFQ gửi thẳng NCC không có. */}
          {!directForm && (
            <Field label="Spec sheet or photos (optional)" error={fileError ?? undefined} id="rfq-files"
              hint="PDF, JPG, PNG or WEBP. Up to 3 files, 2 MB each. Vexim checks files before sharing them with suppliers.">
              <input ref={fileInputRef} id="rfq-files" type="file" multiple accept={FILE_ACCEPT} className="sr-only" onChange={(e) => addFiles(e.target.files)} />
              {attachments.length > 0 && (
                <ul className="mb-2 space-y-1.5">
                  {attachments.map((file, index) => (
                    <li key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-[12.5px] text-ink-700">
                      <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-500" />
                      <span className="min-w-0 flex-1 truncate">{file.name}</span>
                      <span className="shrink-0 tabular-nums text-ink-500">{formatBytes(file.size)}</span>
                      <button type="button" onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                        aria-label={`Remove ${file.name}`} className="rounded p-1 text-ink-500 hover:bg-ink-100 hover:text-ink-900">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {missingFiles.length > 0 && (
                <p className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-900">
                  Attach your files again: {missingFiles.join(", ")}.
                </p>
              )}
              {attachments.length < MAX_FILES && (
                <button type="button" onClick={() => fileInputRef.current?.click()} className="btn btn-ghost min-h-10 border border-dashed border-ink-300">
                  <Paperclip className="h-4 w-4" /> Add files
                </button>
              )}
            </Field>
          )}

          <div className="@container">
            <div className="grid gap-4 @min-[640px]:grid-cols-2">
              <Field
                label="Quantity"
                required
                error={errors.quantity}
                id="rfq-quantity"
                hint={contextProduct?.moq ? `Supplier MOQ: ${contextProduct.moq}. Your quantity can be different.` : undefined}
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
                    placeholder="e.g. 20"
                  />
                  <select
                    aria-label="Unit"
                    className="input w-[110px] shrink-0 rounded-l-none border-l-0"
                    value={data.unit}
                    onChange={(e) => update("unit", e.target.value)}
                  >
                    {UNITS.map((u) => <option key={u}>{u}</option>)}
                  </select>
                </div>
              </Field>
              <Field label="Destination country" required error={errors.destination_country} id="rfq-destination_country">
                {/* Danh sách nước chung (lib/countries.ts); chỉ nhận tên trong danh sách. */}
                <CountryInput id="rfq-destination_country" value={data.destination_country} maxLength={LIMITS.destination_country}
                  onChange={(value) => update("destination_country", value)} ariaInvalid={Boolean(errors.destination_country)} />
              </Field>
              <Field label="When do you need it? (optional)" id="rfq-shipment_month">
                {/* Ô chọn tháng của trình duyệt; giá trị vẫn là YYYY-MM. */}
                <input type="month" id="rfq-shipment_month" className="input" value={data.shipment_month} onChange={(e) => update("shipment_month", e.target.value)} />
              </Field>
              <Field label="Incoterm (optional)" id="rfq-incoterm"
                hint={contextProduct?.incoterm ? `Supplier's reference price is ${contextProduct.incoterm}.` : "Not sure? Leave it empty."}>
                <select id="rfq-incoterm" className="input" value={data.incoterm} onChange={(e) => update("incoterm", e.target.value)}>
                  <option value="">Not sure yet</option>
                  {INCOTERMS.map((i) => <option key={i}>{i}</option>)}
                </select>
              </Field>
            </div>
          </div>
          {data.wants_samples && (
            <p className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-[12px] font-semibold text-brand-800">
              Samples requested
              <button type="button" onClick={() => update("wants_samples", false)} aria-label="Remove samples request" className="rounded-full p-0.5 hover:bg-brand-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </p>
          )}

          {/* Gửi: email đã xác minh, một ô đồng ý, mã 6 số nếu chưa đăng nhập. */}
          <div className="space-y-3 border-t border-ink-100 pt-4">
            {verifiedEmail ? (
              <p className="text-[13px] text-ink-700">
                Sending as <span className="font-semibold text-ink-900">{verifiedEmail}</span>
                {profile?.company && <> · {profile.company}</>}
              </p>
            ) : (
              <Field label="Work email" required error={errors.email} id="rfq-email"
                hint="We email you a 6-digit code to confirm it. No password needed.">
                {/* Đã gửi mã thì khoá ô: server chỉ nhận RFQ từ đúng email đã xác minh. */}
                <input id="rfq-email" readOnly={codeSent} autoComplete="email" type="email" maxLength={LIMITS.email}
                  className={cx("input", codeSent && "bg-ink-50")} value={data.email} onChange={(e) => update("email", e.target.value)} placeholder="name@company.com" />
              </Field>
            )}
            <label className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-700">
              <input id="rfq-consent" type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                checked={data.consent} onChange={(e) => update("consent", e.target.checked)} />
              <span>
                I agree to the{" "}
                <Link prefetch={false} href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">Terms of Service</Link> and{" "}
                <Link prefetch={false} href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">Privacy Policy</Link>.{" "}
                {directForm
                  ? "Share my verified email and the company details I add with only the supplier(s) I selected."
                  : "My request appears on the buying requests board after Vexim checks it, with my contact details partly hidden. Up to 8 suppliers can open it to see my company, name, email and phone, and message me in my Vexim account."}{" "}
                <span className="text-red-500">*</span>
              </span>
            </label>
            {errors.consent && <p className="pl-6 text-[12px] text-red-600">{errors.consent}</p>}
            <label className="flex items-start gap-2 text-[12.5px] text-ink-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-300 text-brand-600 focus:ring-brand-500" checked={data.marketing_opt_in} onChange={(e) => update("marketing_opt_in", e.target.checked)} />
              <span>Send me occasional sourcing updates from Vexim (optional)</span>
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
                  Enter the 6-digit code we sent to <span className="break-all">{data.email}</span>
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
                <p className="text-[11.5px] leading-relaxed text-ink-500">The code works once and expires in 15 minutes. Check your spam folder if it does not arrive.</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="button" onClick={confirmCode} className="btn btn-primary min-h-12 justify-center px-6 text-base font-bold" disabled={sendDisabled || code.length !== 6}>
                    {authBusy || busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
                    Confirm and send request
                  </button>
                  <button type="button" onClick={requestCode} disabled={authBusy || !signInToken} className="text-[12.5px] font-semibold text-brand-700 hover:underline disabled:opacity-50">Resend code</button>
                  <button type="button" onClick={() => { setCodeSent(false); setCode(""); setAuthError(null); }} className="text-[12.5px] font-semibold text-ink-600 hover:underline">Change email</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button type="submit" className="btn btn-primary min-h-12 w-full justify-center px-8 text-base font-bold sm:w-auto"
                  disabled={sendDisabled || (!verifiedEmail && !signInToken)}>
                  {busy || authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
                  {verifiedEmail ? "Send inquiry" : "Verify email and send"}
                </button>
              </div>
            )}
            {!verifiedEmail && !codeSent && (
              <p className="text-right text-[12px] text-ink-500">We email you a 6-digit code. Your inquiry is sent after you enter it.</p>
            )}
            {!verifiedEmail && !codeSent && (
              <p className="flex flex-wrap items-center justify-end gap-1.5 text-[12.5px] text-ink-600">
                <span>Prefer Google?</span>
                {/* Google chuyển trang: lưu nháp trước, quay lại đúng URL này thì form tự khôi phục. */}
                <a href={`/api/auth/google/buyer/start?next=${encodeURIComponent(googleNext)}`} rel="nofollow" onClick={() => saveDraft(draftData())}
                  className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline">
                  <GoogleGIcon /> Confirm with Google
                </a>
              </p>
            )}
            {/* Chống bot cho bước gửi mã; chỉ cần khi chưa đăng nhập. */}
            {!verifiedEmail && <FormChallenge key={signInRound} purpose="buyer-sign-in" messages={authMessages.challenge} onChange={(token) => setSignInToken(token ?? null)} />}
          </div>
        </section>
        <div aria-hidden className="pointer-events-none absolute left-[-9999px] top-auto h-0 w-0 overflow-hidden">
          <label>Leave empty <input tabIndex={-1} autoComplete="off" value={data.websiteHp} onChange={(e) => update("websiteHp", e.target.value)} /></label>
        </div>
        {/* Widget chống bot chạy ngầm từ lúc mở trang, nên luôn được mount. */}
        <FormChallenge purpose="rfq" onChange={setChallengeToken} refreshKey={challengeRound} />
      </div>

      {/* Cột phải gọn: tiến độ ô bắt buộc, việc sau khi gửi, link tới trang quy trình. */}
      <aside aria-label="Request completeness" className="order-first card p-4 lg:order-none lg:sticky lg:top-24 lg:p-5">
        <p className="text-[14px] font-bold text-ink-900">Your inquiry</p>
        <div className="mt-3 flex items-center gap-2">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-200">
            <span className="block h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${(completed / requiredChecks.length) * 100}%` }} />
          </span>
          <span className="text-[11.5px] font-semibold tabular-nums text-ink-600">{completed}/{requiredChecks.length} required</span>
        </div>
        {/* Điện thoại: chỉ giữ thanh tiến độ cho gọn; danh sách hiện từ màn hình lớn. */}
        <div className="hidden lg:block">
          <ul className="mt-3 space-y-2">
            {requiredChecks.map((check) => (
              <li key={check.key} className="flex items-center gap-2 text-[12.5px] text-ink-700">
                <span aria-hidden="true" className={cx(
                  "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                  check.done ? "border-emerald-600 bg-emerald-600" : "border-ink-300",
                )}>
                  {check.done && <Check className="h-2.5 w-2.5 text-white" />}
                </span>
                <span className={check.done ? "text-ink-500 line-through" : undefined}>{check.label}</span>
                <span className="sr-only">{check.done ? "filled" : "still required"}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-ink-100 pt-3 text-[11.5px] leading-relaxed text-ink-500">
            After you send, add your company and name on the request page so suppliers know who is asking.
          </p>
        </div>
        <Link href="/how-it-works" className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-700 hover:underline lg:mt-4">
          How it works <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      </aside>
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
