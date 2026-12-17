"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Loader2, MailCheck, Paperclip, Pencil, X } from "lucide-react";

import { submitRfqAction } from "./actions";
import { FormChallenge } from "@/components/form-challenge";
import { useBuyerEnquiryAuth } from "@/components/buyer-enquiry-auth";
import { GoogleGIcon } from "@/components/google-g-icon";
import { requestBuyerSignInAction, verifyBuyerCodeAction } from "@/app/(public)/buyer/sign-in/actions";
import { buyerAuthMessages, type BuyerAuthErrorKey } from "@/lib/i18n/buyer-auth";
import { usePublicSession, usePublicSessionActions } from "@/lib/buyer/public-session-context";
import { RFQ_FIELD_LIMITS as LIMITS } from "@/lib/rfq/input-limits";
import { relevantGradeTags } from "@/lib/rfq/grade-tags";
import { categoryHint, detectCategory } from "@/lib/rfq/category-detect";
import type { RfqContactProfile } from "@/lib/rfq/buyer-profile";
import { cx } from "@/components/ui";
import { CountryInput } from "@/components/country-input";
import { canonicalCountryName } from "@/lib/countries";
import { SHIPPING_METHODS, SHIPPING_METHOD_LABELS, TARGET_PRICE_BASES } from "@/lib/rfq/shipping";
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
   * Sản phẩm buyer mở từ trang sản phẩm, đã qua cổng công bố. Có thẻ này thì ô mô tả
   * chuyển thành "Your requirements" (tuỳ chọn) vì tên sản phẩm do server dựng.
   */
  contextProduct?: RfqProductContext | null;
  /** Bước mở đầu. Trang thật luôn bắt đầu ở bước 1; tham số chỉ dành cho bài kiểm tra render. */
  initialStep?: Step;
}

type Step = 1 | 2 | 3;
const STEPS: Array<{ step: Step; label: string }> = [
  { step: 1, label: "Your request" },
  { step: 2, label: "Contact" },
  { step: 3, label: "Review" },
];
/**
 * Ô bắt buộc nằm ở bước nào. Một nguồn duy nhất cho cả validate từng bước lẫn nhảy tới ô lỗi:
 * bấm Continue chỉ kiểm các ô của ĐÚNG bước đang hiện (lỗi cũ của wizard trước đây là bước 2
 * đòi company/email trong khi các ô đó chỉ có ở bước 3).
 */
const FIELD_STEP: Record<string, Step> = {
  product_text: 1,
  quantity: 1,
  target_price: 1,
  destination_country: 1,
  company: 2,
  contact_name: 2,
  email: 2,
  country: 2,
  consent: 3,
};
/** Ô nằm trong mục "Add details": có lỗi thì mở mục đó ra để người mua thấy ô. */
const DETAIL_FIELDS = new Set(["target_price"]);
/** Bản nháp giữ qua bước đăng nhập (kể cả khi Google chuyển trang); hết hạn sau 1 ngày. */
const DRAFT_KEY = "vexim:rfq-draft";
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
/** Tệp đính kèm RFQ chung: khớp giới hạn của /api/buyer/rfq/[id]/files (lib/rfq/buyer-files.ts). */
const MAX_FILES = 3;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

// New enquiries use comparable weight units; packaging belongs in the request details.
const UNITS = ["MT", "kg"];
const INCOTERMS = ["FOB", "CIF", "CFR", "EXW", "DAP", "FCA"];
const FREQUENCIES = ["One-time", "Monthly", "Quarterly", "Spot", "Contract"];
const COUNTRIES = ["US", "EU", "UK", "Japan", "Korea", "China", "Middle East", "Australia", "Canada", "Other"];
const BUSINESS_TYPES = ["Importer / Distributor", "Brand / Manufacturer", "Wholesaler", "Retailer", "Trading company", "Other"];
/** Tên quốc gia cho ô tìm kiếm; giữ danh sách ngắn, người mua vẫn gõ được tên khác. */
/** Chứng chỉ gợi ý khi danh mục chưa có danh sách riêng. */
const DEFAULT_CERTS = ["HACCP", "BRCGS", "ISO 22000", "FSSC 22000", "Halal", "Kosher", "Organic"];

/**
 * Form RFQ: **3 bước**, hiện ngay cho cả khách chưa đăng nhập.
 *
 * (1) Yêu cầu: chỉ hiện mô tả, số lượng, nơi giao đến (và tệp với RFQ chung); quy cách, giá
 * mục tiêu, Incoterm, chứng nhận, cảng... nằm trong mục "Add details", (2) Liên hệ,
 * (3) Xem lại: tóm tắt có nút sửa từng phần, một ô đồng ý, xác thực email và gửi.
 * Mục "Add details" LUÔN đóng khi vào bước, chỉ mở khi người mua bấm (hoặc khi cần tới một ô lỗi).
 * Người mua đã đăng nhập và đã có liên hệ từ RFQ trước thì bỏ qua bước 2: liên hệ hiện ở bước
 * Xem lại, có nút sửa. Danh mục tự đoán từ chữ người mua gõ (đổi được), kèm gợi ý nên ghi gì.
 *
 * Gửi yêu cầu vẫn cần phiên người mua đã xác minh email (server kiểm, không đổi). Khách chưa
 * đăng nhập nhập email công việc ở bước 3, tới bước 4 bấm "Verify email and send" thì nhận mã
 * 6 số; nhập mã ngay trong form là đăng nhập và gửi luôn, không mở hộp đăng nhập. Google
 * (chuyển trang) vẫn có: lưu nháp, quay lại đúng URL thì khôi phục ở bước 4 để người mua bấm gửi.
 * Tệp đính kèm không lưu được trong nháp: chỉ giữ tên tệp để nhắc người mua đính kèm lại.
 *
 * Hỏi về một sản phẩm cụ thể thì danh mục suy ra từ sản phẩm nên ô Category bị ẩn; sản phẩm đã
 * có grade thì ô Grade / spec cũng ẩn (grade vẫn được gửi). Chip grade gợi ý chỉ thuộc đúng
 * ngành hàng đang hỏi (xem lib/rfq/grade-tags.ts).
 */
export function RfqForm({
  buyerEmail = "",
  categories,
  categorySpecs,
  initialCategory,
  initialProduct,
  initialProductId,
  initialGrade = "",
  initialSupplierIds,
  initialSuppliers = [],
  wantsSamples,
  contextProduct = null,
  initialStep = 1,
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
  const [step, setStep] = useState<Step>(initialStep);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverMsg, setServerMsg] = useState<string | null>(null);
  // Yêu cầu đã lưu nhưng bị giữ lại để kiểm tra (không có trang theo dõi): phải báo rõ, không để form đứng yên.
  const [heldMsg, setHeldMsg] = useState<string | null>(null);
  const [restoredMsg, setRestoredMsg] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  // +1 sau mỗi lần gửi không thành công → widget lấy challenge mới (token cũ có thể đã hết hạn).
  const [challengeRound, setChallengeRound] = useState(0);
  // Mục chi tiết của bước đang hiện: luôn đóng khi vào bước; dữ liệu điền sẵn (grade, mẫu) vẫn được gửi.
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Người mua đã đăng nhập, có liên hệ từ RFQ trước: bỏ qua bước Liên hệ, trừ khi bấm sửa.
  const [contactKnown, setContactKnown] = useState(false);
  const [editContact, setEditContact] = useState(false);
  const skipContact = contactKnown && !editContact;
  // Danh mục người mua tự chọn (hoặc có sẵn từ link) thì không tự đoán đè lên nữa.
  const [categoryTouched, setCategoryTouched] = useState(Boolean(initialCategory));
  // Xác minh email ngay trong bước 3 (khách chưa đăng nhập): gửi mã 6 số, nhập mã, gửi RFQ.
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
  const topRef = useRef<HTMLDivElement>(null);
  // URL quay lại sau Google; đọc sau khi mount để HTML server và client khớp nhau.
  const [googleNext, setGoogleNext] = useState("/rfq");
  useEffect(() => setGoogleNext(window.location.pathname + window.location.search), []);
  const [data, setData] = useState(() => ({
    // Product
    category_slug: initialCategory ?? "",
    // Không điền sẵn tiêu đề sản phẩm: người mua tự mô tả nhu cầu bằng lời của họ.
    // `initialProduct` chỉ còn dùng cho banner của chế độ câu hỏi trực tiếp.
    product_text: "",
    source_product_id: initialProductId,
    grade: initialGrade,
    quantity: "",
    unit: "MT",
    frequency: "One-time",
    incoterm: "",
    // Giá mục tiêu: ô số + "tiền tệ/đơn vị" (mặc định theo giá tham khảo của sản phẩm nếu có).
    target_price: "",
    target_price_basis: defaultTargetPriceBasis(contextProduct?.referencePrice ?? null),
    shipping_method: "",
    destination_country: "",
    destination_port: "",
    needed_by: "",
    shipment_month: "",
    wants_samples: wantsSamples,
    wants_inspection: false,
    wants_video_call: false,
    packaging: "",
    certifications: [] as string[],
    certOther: "",
    message: "",
    preferred_supplier_ids: initialSupplierIds,
    // Company
    company: "",
    contact_name: "",
    email: buyerEmail,
    phone: "",
    country: "",
    website: "",
    business_type: "",
    consent: false,
    share_contact_consent: false,
    marketing_opt_in: false,
    // Cách hiện trên bảng: ẩn danh mặc định; hiện tên chỉ cho NCC đã đăng nhập, sau khi Vexim kiểm tra công ty.
    board_display: "anonymous",
    buyer_volume_note: "",
    // Honeypot
    websiteHp: "",
  }));

  const update = (k: keyof typeof data, v: string | boolean | string[]) => {
    // Sửa ô nào thì bỏ lỗi cũ của ô đó; lỗi được kiểm lại khi bấm Continue.
    setErrors((e) => (k in e ? Object.fromEntries(Object.entries(e).filter(([key]) => key !== k)) : e));
    setData((d) => ({
      ...d,
      [k]: v,
      // Đổi danh mục thì bỏ liên kết sản phẩm nguồn, tránh gán sai sản phẩm.
      // Riêng mô tả sản phẩm: ô bắt đầu trống nên mọi lần gõ đều khác tiêu đề gốc; giữ
      // `source_product_id` làm dấu vết "người mua đến từ trang sản phẩm nào".
      ...(k === "category_slug" && v !== initialCategory ? { source_product_id: null } : {}),
    }));
  };

  // Đã đăng nhập: điền sẵn liên hệ từ RFQ trước (chỉ ô còn trống). Đủ công ty, tên và nước
  // thì bỏ qua bước Liên hệ. Lỗi mạng thì form vẫn như cũ.
  useEffect(() => {
    if (!verifiedEmail) return;
    let active = true;
    fetch("/api/buyer/rfq/profile", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { profile?: RfqContactProfile | null } | null) => {
        const profile = body?.profile;
        if (!active || !profile) return;
        setData((d) => ({
          ...d,
          company: d.company || profile.company,
          contact_name: d.contact_name || profile.contact_name || "",
          country: d.country || profile.country || "",
          phone: d.phone || profile.phone || "",
          website: d.website || profile.website || "",
          business_type: d.business_type || profile.business_type || "",
        }));
        if (profile.company && profile.contact_name && canonicalCountryName(profile.country ?? "")) setContactKnown(true);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [verifiedEmail]);

  // Đoán danh mục theo chữ người mua gõ, chỉ khi họ chưa tự chọn và không hỏi về một sản phẩm cụ thể.
  useEffect(() => {
    if (categoryTouched || contextProduct || initialProductId) return;
    setData((d) => {
      const slug = detectCategory(d.product_text, categories) ?? "";
      return d.category_slug === slug ? d : { ...d, category_slug: slug };
    });
  }, [data.product_text, categoryTouched, contextProduct, initialProductId, categories]);

  // Ô email luôn là email của phiên (server đòi trùng khớp), không cho gõ tay.
  useEffect(() => {
    if (verifiedEmail) setData((d) => (d.email === verifiedEmail ? d : { ...d, email: verifiedEmail }));
  }, [verifiedEmail]);

  // Quay lại sau đăng nhập Google: khôi phục bản nháp đúng URL này, mở ở bước 3 để người mua bấm gửi.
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
    setStep(3);
    setRestoredMsg(true);
  }, []);

  /** Chỉ kiểm đúng những ô đang hiển thị. Không có trường ẩn nào bị đòi. */
  function validateQuote(): Record<string, string> {
    const e: Record<string, string> = {};
    // Có thẻ sản phẩm thì server tự dựng tên sản phẩm; ô này chỉ là yêu cầu thêm.
    if (!contextProduct && !data.product_text.trim()) e.product_text = "Describe the product and grade you need.";
    if (!data.quantity || Number(data.quantity) <= 0) e.quantity = "Enter a quantity.";
    if (data.target_price && !(Number(data.target_price) > 0)) e.target_price = "Enter a price above 0, or leave it empty.";
    if (!data.destination_country.trim()) e.destination_country = "Pick a destination.";
    else if (!canonicalCountryName(data.destination_country)) e.destination_country = "Choose a country from the list.";
    if (!data.company.trim()) e.company = "Enter your company name.";
    if (!data.contact_name.trim()) e.contact_name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) e.email = "Enter a valid work email.";
    if (!data.country.trim()) e.country = "Choose your company's country.";
    else if (!canonicalCountryName(data.country)) e.country = "Choose a country from the list.";
    // Một ô đồng ý duy nhất bật cả hai cờ; server vẫn đòi cả hai là true.
    if (!data.consent || !data.share_contact_consent) e.consent = "Please tick the box to agree before sending.";
    return e;
  }

  /** Lỗi của riêng một bước, lấy từ cùng hàm validate để không bao giờ lệch. */
  function errorsForStep(target: Step, all = validateQuote()) {
    return Object.fromEntries(Object.entries(all).filter(([key]) => FIELD_STEP[key] === target));
  }

  const scrollToTop = useCallback(() => {
    requestAnimationFrame(() => {
      const top = topRef.current;
      if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }, []);

  function goTo(target: Step) {
    if (target === 2) setEditContact(true);
    setStep(target);
    setDetailsOpen(false);
    scrollToTop();
  }

  function focusFirstError(found: Record<string, string>) {
    const first = Object.keys(found)[0];
    if (!first) return;
    const target = FIELD_STEP[first];
    if (target === 2) setEditContact(true);
    if (target && target !== step) {
      setStep(target);
      setDetailsOpen(false);
    }
    if (DETAIL_FIELDS.has(first)) setDetailsOpen(true);
    requestAnimationFrame(() => {
      const el = document.getElementById(`rfq-${first}`);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      (el as HTMLInputElement | null)?.focus?.({ preventScroll: true });
    });
  }

  function next() {
    const found = errorsForStep(step);
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirstError(found);
      return;
    }
    if (step < 3) goTo(skipContact && step === 1 ? 3 : (step + 1) as Step);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // Enter ở bước 1–3 nghĩa là "Continue", không gửi.
    if (step < 3) { next(); return; }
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
        product_text: data.product_text,
        source_product_id: data.source_product_id,
        category_slug: data.category_slug || null,
        grade: data.grade || null,
        quantity: data.quantity ? Number(data.quantity) : null,
        unit: data.unit,
        frequency: data.frequency,
        incoterm: data.incoterm,
        ...targetPricePayload(data.target_price, data.target_price_basis),
        shipping_method: data.shipping_method || null,
        destination_country: data.destination_country || null,
        destination_port: data.destination_port || null,
        needed_by: data.needed_by || null,
        shipment_month: data.shipment_month || null,
        marketing_opt_in: data.marketing_opt_in,
        wants_samples: data.wants_samples,
        wants_inspection: data.wants_inspection,
        wants_video_call: data.wants_video_call,
        preferred_supplier_ids: data.preferred_supplier_ids,
        packaging: data.packaging || null,
        certifications: [
          ...(data.certifications as string[]),
          ...((data.certOther as string) ? String(data.certOther).split(/[,;]/).map((s) => s.trim()).filter(Boolean) : []),
        ].join(", ") || null,
        message: directForm ? null : data.message || null,
        company: data.company,
        contact_name: data.contact_name,
        email,
        phone: data.phone || null,
        country: data.country || null,
        website: data.website || null,
        business_type: data.business_type || null,
        consent: data.consent,
        inquiry_kind: "quote",
        share_contact_consent: data.share_contact_consent,
        board_display: !directForm && data.board_display === "named" ? "named" : "anonymous",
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
        router.push(res.statusPageUrl);
      } else {
        setHeldMsg("Your buying request is saved and under review. Check your account for updates.");
      }
    });
  }

  // Hỏi về một sản phẩm cụ thể: danh mục đi theo sản phẩm, không cho chọn lại.
  const productTargeted = Boolean(contextProduct) || Boolean(initialProductId && initialCategory);
  const showCategory = !productTargeted;
  // Sản phẩm đã có grade → không hỏi lại; grade đó vẫn nằm trong `data.grade` và được gửi đi.
  const productGrade = (contextProduct?.grade ?? (productTargeted ? initialGrade : "")).trim();
  const showGrade = !productGrade;
  // Chip grade chỉ thuộc đúng ngành đang hỏi: theo tên sản phẩm nếu có, không thì theo mô tả đã gõ.
  const gradeTags = relevantGradeTags(categorySpecs[data.category_slug]?.grades ?? [], {
    categorySlug: data.category_slug,
    context: productTargeted ? contextProduct?.name ?? initialProduct : data.product_text,
    strict: productTargeted,
  });
  const capitalize = (text: string) => text.replace(/^./, (c) => c.toUpperCase());
  const listText = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0] ?? "";
  const optionalTopics = [showCategory && "category", showGrade && "grade", "packaging", "target price", "incoterm", "certificates", "port", "samples"].filter(Boolean) as string[];
  const optionalSummary = capitalize(listText(optionalTopics));

  // Tiến độ các ô bắt buộc — hiển thị ngay để người mua biết còn thiếu gì.
  const requiredChecks = [
    contextProduct
      ? { key: "product", label: "Product", step: 1, done: true }
      : { key: "product_text", label: "What you need", step: 1, done: Boolean(data.product_text.trim()) },
    { key: "quantity", label: "Quantity", step: 1, done: Boolean(data.quantity) && Number(data.quantity) > 0 },
    { key: "destination_country", label: "Destination country", step: 1, done: Boolean(canonicalCountryName(data.destination_country)) },
    { key: "company", label: "Company", step: 2, done: Boolean(data.company.trim()) },
    { key: "contact_name", label: "Your name", step: 2, done: Boolean(data.contact_name.trim()) },
    // Chưa đăng nhập: email được xác minh lúc gửi, nên dòng này chỉ tick khi đã có phiên.
    { key: "email", label: "Work email", step: 2, done: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) },
    { key: "country", label: "Company country", step: 2, done: Boolean(canonicalCountryName(data.country)) },
  ];
  const completed = requiredChecks.filter((c) => c.done).length;
  // Cột phải chỉ liệt kê ô bắt buộc của bước đang làm; bước Xem lại liệt kê những ô còn thiếu.
  const visibleChecks = step === 3 ? requiredChecks.filter((c) => !c.done) : requiredChecks.filter((c) => c.step === step);

  // Bước 4: tóm tắt đúng những gì sẽ gửi. Ô bắt buộc luôn có dòng; ô tuỳ chọn chỉ hiện khi đã điền.
  const certificateList = [
    ...data.certifications,
    ...data.certOther.split(/[,;]/).map((c) => c.trim()).filter(Boolean),
  ];
  const extrasList = [data.wants_samples && "Samples", data.wants_inspection && "Pre-shipment inspection", data.wants_video_call && "Video factory call"].filter(Boolean) as string[];
  const categoryName = categories.find((c) => c.slug === data.category_slug)?.name;
  const hintText = contextProduct ? null : categoryHint(data.category_slug);
  const row = (label: string, value: string | null | undefined | false): Array<[string, string]> => (value ? [[label, value]] : []);
  const reviewSections: Array<{ step: Step; title: string; rows: Array<[string, string]> }> = [
    {
      step: 1,
      title: "Your request",
      rows: [
        ...row("Product", contextProduct?.name),
        ...(contextProduct ? row("Requirements", data.product_text.trim()) : [["What you need", data.product_text.trim() || "Not filled in"] as [string, string]]),
        ...row("Category", showCategory && categoryName),
        ...row("Grade / spec", showGrade && data.grade !== "__custom__" && data.grade),
        ...row("Packaging", data.packaging),
        ...(directForm ? [] : [["Files", attachments.length ? attachments.map((file) => file.name).join(", ") : "None"] as [string, string]]),
        ["Quantity", data.quantity ? `${data.quantity} ${data.unit}` : "Not filled in"],
        ...row("Target price", data.target_price && `${data.target_price} ${data.target_price_basis}`),
        ...row("Incoterm", data.incoterm),
        ["Destination", [data.destination_country || "Not filled in", data.destination_port].filter(Boolean).join(", ")],
        ...row("Shipping method", data.shipping_method && SHIPPING_METHOD_LABELS.en[data.shipping_method as keyof typeof SHIPPING_METHOD_LABELS.en]),
        ...row("When needed", data.shipment_month && formatMonth(data.shipment_month)),
        ...row("Certificates", certificateList.join(", ")),
        ...row("Purchase frequency", data.frequency !== "One-time" && data.frequency),
        ...row("Also needed", extrasList.join(", ")),
      ],
    },
    {
      step: 2,
      title: "Contact",
      rows: [
        ["Company", data.company.trim() || "Not filled in"],
        ["Name", data.contact_name.trim() || "Not filled in"],
        ["Work email", data.email || "Not filled in"],
        ["Company country", data.country.trim() || "Not filled in"],
        ...row("Phone / WhatsApp", data.phone),
        ...row("Website", data.website),
        ...row("Business type", data.business_type),
        ...row("Notes for Vexim", !directForm && data.message.trim()),
        ...row("Board post", !directForm && (data.board_display === "named" ? "Public, after Vexim checks your company" : "Anonymous")),
      ],
    },
  ];
  const authMessages = buyerAuthMessages.en;
  const honeypotControl = (
    <div aria-hidden className="pointer-events-none absolute left-[-9999px] top-auto h-0 w-0 overflow-hidden">
      <label>Leave empty <input tabIndex={-1} autoComplete="off" value={data.websiteHp} onChange={(e) => update("websiteHp", e.target.value)} /></label>
    </div>
  );
  // Widget chống bot chạy ngầm từ lúc mở trang (không đợi tới bước 3), nên luôn được mount.
  const challengeControl = (
    <FormChallenge purpose="rfq" onChange={setChallengeToken} refreshKey={challengeRound} />
  );

  /** Mục "Add details" của bước đang hiện; nội dung chỉ render khi mở. */
  function detailsSection(summary: string, badge: React.ReactNode, children: React.ReactNode) {
    return (
      <div className="rounded-xl border border-ink-200">
        <button
          type="button"
          onClick={() => setDetailsOpen((open) => !open)}
          aria-expanded={detailsOpen}
          aria-controls="rfq-details"
          className="flex w-full items-start justify-between gap-3 p-4 text-left"
        >
          <span>
            <span className="text-[13.5px] font-bold text-ink-900">Add details <span className="font-normal text-ink-500">(optional)</span></span>
            <span className="mt-1 block text-[12.5px] leading-relaxed text-ink-600">{summary}. Helps suppliers quote accurately.</span>
            {!detailsOpen && badge}
          </span>
          <span aria-hidden="true" className="mt-0.5 text-lg leading-none text-ink-400">{detailsOpen ? "–" : "+"}</span>
        </button>
        {detailsOpen && (
          <div id="rfq-details" className="space-y-4 border-t border-ink-100 p-4">
            {children}
          </div>
        )}
      </div>
    );
  }

  // Bước Liên hệ ẩn khi đã có liên hệ từ RFQ trước; số bước hiện theo danh sách này.
  const visibleSteps = skipContact ? STEPS.filter((item) => item.step !== 2) : STEPS;
  const stepNav = (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-4">
      {step > 1 ? (
        <button type="button" onClick={() => goTo(skipContact && step === 3 ? 1 : (step - 1) as Step)} className="btn btn-ghost min-h-11">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
      ) : <span />}
      {step < 3 && (
        <button type="button" onClick={next} className="btn btn-primary min-h-11 px-6">
          Continue <ArrowRight className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_290px] lg:items-start">
      <div ref={topRef} className="min-w-0 scroll-mt-24 space-y-4">
        {/* Thanh bước: bước đã qua bấm được để quay lại, bước sau chỉ tới bằng Continue. */}
        <ol aria-label="Request steps" className={cx("grid justify-between gap-2", skipContact ? "grid-cols-[auto_auto] sm:grid-cols-2" : "grid-cols-[auto_auto_auto] sm:grid-cols-3")}>
          {visibleSteps.map((item, index) => {
            const state = item.step === step ? "current" : item.step < step ? "done" : "todo";
            const content = (
              <>
                <span aria-hidden="true" className={cx(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold",
                  state === "current" ? "bg-brand-700 text-white" : state === "done" ? "bg-brand-100 text-brand-800" : "bg-ink-100 text-ink-500",
                )}>
                  {state === "done" ? <Check className="h-3.5 w-3.5" /> : index + 1}
                </span>
                {/* Điện thoại: chỉ bước đang làm có nhãn, các bước khác chỉ còn số để thanh bước không xuống dòng. */}
                <span className={cx("min-w-0 text-[12.5px] leading-tight sm:text-[13px]", state === "current" ? "font-semibold text-ink-900" : "sr-only text-ink-600 sm:not-sr-only")}>
                  {item.label}
                </span>
              </>
            );
            return (
              <li key={item.step} aria-current={state === "current" ? "step" : undefined}
                className={cx("border-t-2 pt-2", state === "todo" ? "border-ink-200" : "border-brand-700")}>
                {state === "done" ? (
                  <button type="button" onClick={() => goTo(item.step)} className="flex items-center gap-2 text-left hover:underline">
                    {content}
                  </button>
                ) : (
                  <span className="flex items-center gap-2">{content}</span>
                )}
              </li>
            );
          })}
        </ol>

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

        {/* Bước 1: yêu cầu (sản phẩm, số lượng, nơi giao; phần còn lại trong Add details) */}
        {step === 1 && (
          <>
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
            ) : (
              <div className="rounded-xl border border-ink-200 bg-ink-50 px-4 py-3 text-[13.5px] leading-relaxed text-ink-700">
                <p>Describe what you need. Vexim reviews your request, then suppliers in your product category quote you directly. Your company and contact details remain private until you choose to share them.</p>
              </div>
            )}

            <section aria-labelledby="rfq-step-title" className="card space-y-5 p-5 sm:p-6">
              <h2 id="rfq-step-title" className="text-[16px] font-bold text-ink-900">Your request</h2>
              <Field
                label={contextProduct ? "Your requirements" : "What do you need?"}
                required={!contextProduct}
                error={errors.product_text}
                id="rfq-product_text"
                hint={contextProduct ? undefined : "Include grade, size, moisture and any certificates you need."}
              >
                <textarea
                  id="rfq-product_text"
                  rows={5}
                  maxLength={4000}
                  className="input resize-y"
                  value={data.product_text}
                  onChange={(e) => update("product_text", e.target.value)}
                  placeholder={contextProduct
                    ? "Anything specific about this product? e.g. moisture, size or taste preferences"
                    : "Describe the product you are looking for, e.g. Cashew kernels W320 for snack brands"}
                />
                <span className="mt-1 flex justify-end text-[11px] tabular-nums text-ink-400">{data.product_text.length}/4000</span>
              </Field>

              {/* Danh mục tự đoán từ chữ người mua gõ (đổi được trong Add details) và gợi ý nên ghi gì. */}
              {showCategory && categoryName && (
                <p className="-mt-3 text-[12.5px] leading-relaxed text-ink-600" data-testid="rfq-category-line">
                  Category: <span className="font-semibold text-ink-900">{categoryName}</span>
                  {!categoryTouched && <span className="text-ink-500"> (suggested)</span>}{" "}
                  <button type="button" onClick={() => { setDetailsOpen(true); requestAnimationFrame(() => document.getElementById("rfq-category_slug")?.focus()); }}
                    className="font-semibold text-brand-700 underline">Change</button>
                </p>
              )}
              {hintText && <p className="-mt-2 rounded-lg bg-brand-50/70 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700" data-testid="rfq-category-hint">
                Suppliers usually need: {hintText}.</p>}
              <div className="@container">
                <div className="grid gap-4 @min-[640px]:grid-cols-2">
                <div>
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
                        min={0}
                        className="input min-w-[120px] flex-1 rounded-r-none"
                        value={data.quantity}
                        onChange={(e) => update("quantity", e.target.value)}
                        placeholder="e.g. 20"
                      />
                      <select
                        aria-label="Unit"
                        className="input w-[130px] shrink-0 rounded-l-none border-l-0"
                        value={data.unit}
                        onChange={(e) => update("unit", e.target.value)}
                      >
                        {UNITS.map((u) => <option key={u}>{u}</option>)}
                      </select>
                    </div>
                  </Field>
                </div>
                <Field label="Destination" required error={errors.destination_country} id="rfq-destination_country">
                  {/* Danh sách nước chung (lib/countries.ts); chỉ nhận tên trong danh sách. Trần độ dài: maxLength={LIMITS.destination_country} */}
                  <CountryInput id="rfq-destination_country" value={data.destination_country} maxLength={LIMITS.destination_country}
                    onChange={(value) => update("destination_country", value)} ariaInvalid={Boolean(errors.destination_country)} />
                </Field>
                </div>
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

              {detailsSection(optionalSummary, data.wants_samples ? <span className="mt-2 inline-block rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11.5px] font-semibold text-brand-700">Samples requested</span> : null, (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {/* Chỉ RFQ chung mới chọn danh mục; RFQ theo sản phẩm giữ danh mục của sản phẩm. */}
                    {showCategory && (
                      <Field label="Category">
                        <select id="rfq-category_slug" className="input" value={data.category_slug} onChange={(e) => { setCategoryTouched(true); update("category_slug", e.target.value); }}>
                          <option value="">Select...</option>
                          {categories.map((c) => (
                            <option key={c.slug} value={c.slug}>{c.name}</option>
                          ))}
                        </select>
                      </Field>
                    )}
                    <div className={showCategory ? undefined : "sm:col-span-2"}>
                      <Field label="Packaging / labelling">
                        <input className="input" maxLength={LIMITS.packaging} value={data.packaging} onChange={(e) => update("packaging", e.target.value)} placeholder="e.g. vacuum tins, private label" />
                      </Field>
                    </div>
                  </div>

                  {showGrade && (
                    <Field
                      label="Grade / spec"
                      hint={gradeTags.length ? `Tap a common grade for this ${productTargeted ? "product" : "category"}, or type your own.` : undefined}
                      id="rfq-grade"
                    >
                      {gradeTags.length ? (
                        <div className="flex flex-wrap gap-2">
                          {gradeTags.map((g) => (
                            <button key={g} type="button" onClick={() => update("grade", data.grade === g ? "" : g)}
                              className={cx(
                                "rounded-full border px-3 py-1 text-[12.5px] font-medium transition",
                                data.grade === g ? "border-brand-600 bg-brand-50 text-brand-700" : "border-ink-200 text-ink-600 hover:border-ink-400",
                              )}>{g}</button>
                          ))}
                          <button type="button" onClick={() => update("grade", "__custom__")}
                            className={cx(
                              "rounded-full border px-3 py-1 text-[12.5px] font-medium transition",
                              data.grade && !gradeTags.includes(data.grade)
                                ? "border-brand-600 bg-brand-50 text-brand-700"
                                : "border-dashed border-ink-300 text-ink-500 hover:border-ink-500",
                            )}>Other…</button>
                        </div>
                      ) : null}
                      {(!gradeTags.length || data.grade === "__custom__" || (data.grade && !gradeTags.includes(data.grade))) && (
                        <input
                          id="rfq-grade"
                          className={cx("input", gradeTags.length ? "mt-2" : "")}
                          value={data.grade === "__custom__" ? "" : data.grade}
                          maxLength={LIMITS.grade}
                          onChange={(e) => update("grade", e.target.value)}
                          placeholder={gradeTags.length ? "Type another grade or spec" : "e.g. Grade A, size, moisture, purity"}
                        />
                      )}
                    </Field>
                  )}
                  <div className="@container">
                    <div className="grid gap-4 @min-[640px]:grid-cols-2">
                <Field label="When do you need it? (optional)" id="rfq-shipment_month" hint="The month you want the goods shipped.">
                  {/* Ô chọn tháng của trình duyệt. Placeholder ("---- month ----" / "---- năm ----")
                      do ngôn ngữ máy người dùng quyết định, không do trang; giá trị vẫn là YYYY-MM. */}
                  <input type="month" id="rfq-shipment_month" className="input" value={data.shipment_month} onChange={(e) => update("shipment_month", e.target.value)} />
                </Field>
                {/* Giá mục tiêu và Incoterm cùng một hàng: giá chỉ có nghĩa khi biết điều kiện giao. */}
                <Field
                  label="Target price (optional)"
                  error={errors.target_price}
                  id="rfq-target_price"
                  hint={contextProduct?.referencePrice
                    ? `Supplier's reference: ${contextProduct.referencePrice}${contextProduct.incoterm ? ` ${contextProduct.incoterm}` : ""}.`
                    : undefined}
                >
                  <div className="flex">
                    <input
                      id="rfq-target_price"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      className="input min-w-0 flex-1 rounded-r-none"
                      value={data.target_price}
                      onChange={(e) => update("target_price", e.target.value)}
                      placeholder="e.g. 6.8"
                    />
                    <select
                      aria-label="Target price currency and unit"
                      className="input w-[112px] shrink-0 rounded-l-none border-l-0"
                      value={data.target_price_basis}
                      onChange={(e) => update("target_price_basis", e.target.value)}
                    >
                      {TARGET_PRICE_BASES.map((basis) => <option key={basis}>{basis}</option>)}
                    </select>
                  </div>
                </Field>
                <Field
                  label="Incoterm (optional)"
                  id="rfq-incoterm"
                  hint={contextProduct?.incoterm
                    ? `Supplier's reference price is ${contextProduct.incoterm}. Choose CIF/CFR if you need freight included.`
                    : "FOB: you arrange freight. CIF/CFR: supplier ships to your port."}
                >
                  <select id="rfq-incoterm" className="input" value={data.incoterm} onChange={(e) => update("incoterm", e.target.value)}>
                    <option value="">Not sure yet</option>
                    {INCOTERMS.map((i) => <option key={i}>{i}</option>)}
                  </select>
                </Field>
                <Field label="Shipping method (optional)" id="rfq-shipping_method">
                  <select id="rfq-shipping_method" className="input" value={data.shipping_method} onChange={(e) => update("shipping_method", e.target.value)}>
                    <option value="">Not sure yet</option>
                    {SHIPPING_METHODS.map((method) => <option key={method} value={method}>{SHIPPING_METHOD_LABELS.en[method]}</option>)}
                  </select>
                </Field>
                    </div>
                  </div>
            <Field label="Required certificates (optional)">
              <div className="flex flex-wrap gap-2">
                {(categorySpecs[data.category_slug]?.certs?.length ? categorySpecs[data.category_slug].certs : DEFAULT_CERTS).map((c) => {
                  const active = (data.certifications as string[]).includes(c);
                  return (
                    <button key={c} type="button"
                      aria-pressed={active}
                      onClick={() => update("certifications", active ? (data.certifications as string[]).filter((x) => x !== c) : [...(data.certifications as string[]), c])}
                      className={cx(
                        "rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition",
                        active ? "border-brand-600 bg-brand-50 text-brand-700" : "border-ink-200 text-ink-600 hover:border-ink-400",
                      )}>{c}</button>
                  );
                })}
              </div>
              <input
                className="input mt-2"
                value={data.certOther as string}
                maxLength={LIMITS.certifications}
                onChange={(e) => update("certOther", e.target.value)}
                placeholder="Other certificate: BRC, organic, ISO..."
              />
            </Field>


                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Destination port"
                      hint={contextProduct?.exportPort
                        ? `Your destination port. Supplier ships from ${contextProduct.exportPort}.`
                        : undefined}
                    >
                      <input
                        className="input"
                        value={data.destination_port}
                        maxLength={LIMITS.destination_port}
                        onChange={(e) => update("destination_port", e.target.value)}
                        placeholder="e.g. Rotterdam"
                      />
                    </Field>
                    <Field label="Purchase frequency">
                      <select className="input" value={data.frequency} onChange={(e) => update("frequency", e.target.value)}>
                        {FREQUENCIES.map((f) => <option key={f}>{f}</option>)}
                      </select>
                    </Field>
                  </div>
                  <div>
                    <p className="mb-2 text-[12.5px] font-semibold text-ink-700">Also needed</p>
                    <div className="flex flex-wrap gap-2">
                      <ToggleChip active={data.wants_samples} onToggle={() => update("wants_samples", !data.wants_samples)}>Samples</ToggleChip>
                      <ToggleChip active={data.wants_inspection} onToggle={() => update("wants_inspection", !data.wants_inspection)}>Pre-shipment inspection</ToggleChip>
                      <ToggleChip active={data.wants_video_call} onToggle={() => update("wants_video_call", !data.wants_video_call)}>Video factory call</ToggleChip>
                    </div>
                  </div>
                </>
              ))}
              {stepNav}
            </section>
          </>
        )}

        {/* Bước 2: liên hệ (bỏ qua khi đã có liên hệ từ RFQ trước) */}
        {step === 2 && (
          <section aria-labelledby="rfq-step-title" className="card space-y-5 p-5 sm:p-6">
            <h2 id="rfq-step-title" className="text-[16px] font-bold text-ink-900">Your contact details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company" required error={errors.company} id="rfq-company">
                <input id="rfq-company" autoComplete="organization" maxLength={LIMITS.company} className="input" value={data.company} onChange={(e) => update("company", e.target.value)} />
              </Field>
              <Field label="Your name" required error={errors.contact_name} id="rfq-contact_name">
                <input id="rfq-contact_name" autoComplete="name" maxLength={LIMITS.contact_name} className="input" value={data.contact_name} onChange={(e) => update("contact_name", e.target.value)} />
              </Field>
              <Field label="Work email" required error={errors.email} id="rfq-email"
                hint={verifiedEmail ? "Signed in with this email." : "At the last step we email you a 6-digit code to confirm it. No password needed."}>
                {/* Có phiên hoặc đã gửi mã thì khoá ô: server chỉ nhận RFQ từ đúng email đã xác minh. */}
                <input id="rfq-email" readOnly={Boolean(verifiedEmail) || codeSent} autoComplete="email" type="email" maxLength={LIMITS.email}
                  className={cx("input", (verifiedEmail || codeSent) && "bg-ink-50")} value={data.email} onChange={(e) => update("email", e.target.value)} placeholder="name@company.com" />
              </Field>
              <Field label="Phone / WhatsApp (optional)" id="rfq-phone">
                <input id="rfq-phone" type="tel" autoComplete="tel" maxLength={LIMITS.phone} className="input" value={data.phone} onChange={(e) => update("phone", e.target.value)} placeholder="+1 555 ..." />
              </Field>
              <Field label="Company country" required error={errors.country} id="rfq-country" hint="Where your company is based.">
                <CountryInput id="rfq-country" value={data.country} maxLength={LIMITS.country}
                  onChange={(value) => update("country", value)} ariaInvalid={Boolean(errors.country)} />
              </Field>
            </div>

            {detailsSection("Website, business type" + (directForm ? "" : ", notes for Vexim"), null, (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Website">
                    <input id="rfq-website" maxLength={LIMITS.website} className="input" value={data.website} onChange={(e) => update("website", e.target.value)} placeholder="company.com" />
                  </Field>
                  <Field label="Business type">
                    <select className="input" value={data.business_type} onChange={(e) => update("business_type", e.target.value)}>
                      <option value="">Select...</option>
                      {BUSINESS_TYPES.map((b) => <option key={b}>{b}</option>)}
                    </select>
                  </Field>
                </div>
                {/* RFQ gửi thẳng NCC không qua Vexim, nên không có ô ghi chú chỉ Vexim đọc:
                    mọi yêu cầu nằm ở ô mô tả chính. Chỉ RFQ chung mới có ghi chú riêng. */}
                {!directForm && (
                  <Field label="Additional notes" hint="Not sent to invited suppliers.">
                    <textarea rows={3} maxLength={4000} className="input resize-y" value={data.message} onChange={(e) => update("message", e.target.value)} placeholder="Timeline, current suppliers, or anything else we should know." />
                  </Field>
                )}
              </>
            ))}

            {stepNav}
          </section>
        )}

        {/* Bước 3: xem lại, đồng ý, xác thực email và gửi */}
        {step === 3 && (
          <section aria-labelledby="rfq-step-title" className="card space-y-5 p-5 sm:p-6">
            <div>
              <h2 id="rfq-step-title" className="text-[16px] font-bold text-ink-900">Review and send</h2>
              <p className="mt-1 text-[13px] text-ink-600">Check your request. Suppliers quote from these details.</p>
            </div>
            {reviewSections.map((section) => (
              <section key={section.step} aria-labelledby={`rfq-review-${section.step}`} className="rounded-xl border border-ink-200 p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 id={`rfq-review-${section.step}`} className="text-[13.5px] font-bold text-ink-900">{section.title}</h3>
                  <button type="button" onClick={() => goTo(section.step)} aria-label={`Edit ${section.title.toLowerCase()}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-[12.5px] font-semibold text-brand-700 hover:bg-brand-50">
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                </div>
                <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-[150px_minmax(0,1fr)]">
                  {section.rows.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-ink-500">{label}</dt>
                      <dd className="whitespace-pre-line break-words text-ink-900">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
            {missingFiles.length > 0 && attachments.length === 0 && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-900">
                Your files were not kept when you left the page: {missingFiles.join(", ")}.{" "}
                <button type="button" onClick={() => goTo(1)} className="font-semibold underline">Attach them again</button>
              </p>
            )}

            <div className="space-y-3 border-t border-ink-100 pt-4">
              {/* RFQ chung luôn lên bảng sau khi Vexim duyệt; người mua chỉ chọn cách hiện. */}
              {!directForm && (
                <fieldset className="space-y-2 rounded-lg border border-ink-200 bg-ink-50/60 p-3">
                  {/* legend để trong khung (sr-only) cho trình đọc màn hình; tiêu đề hiển thị là đoạn văn thường để không đè viền. */}
                  <legend className="sr-only">How suppliers see your request</legend>
                  <div className="text-[12.5px] leading-relaxed text-ink-700">
                    <p className="font-semibold text-ink-900">How suppliers see your request</p>
                    <p>Vexim checks your post before it goes on the buying requests board. Your email and phone are never shown.</p>
                  </div>
                  {([
                    ["anonymous", "Anonymous (recommended)", "Business type and country only."],
                    ["named", "Public", "Company name, country, website and business type, after Vexim checks your company."],
                  ] as const).map(([value, title, hint]) => (
                    <label key={value} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-700">
                      <input type="radio" name="rfq-board_display" value={value} className="mt-0.5 h-4 w-4 shrink-0 border-ink-300 text-brand-600 focus:ring-brand-500"
                        checked={data.board_display === value} onChange={() => update("board_display", value)} />
                      <span><strong className="font-semibold text-ink-900">{title}.</strong> {hint}</span>
                    </label>
                  ))}
                  {data.board_display === "named" && (
                    <p className="pl-6 text-[12px] leading-relaxed text-amber-800">
                      Suppliers may find your website and contact you directly. You can switch back to anonymous in your account.
                    </p>
                  )}
                </fieldset>
              )}
              {/* Một ô đồng ý: nêu rõ cả xử lý dữ liệu lẫn phạm vi chia sẻ liên hệ, bật cả hai cờ server đòi. */}
              <label className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-700">
                <input id="rfq-consent" type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                  checked={data.consent && data.share_contact_consent}
                  onChange={(e) => setData((d) => ({ ...d, consent: e.target.checked, share_contact_consent: e.target.checked }))} />
                <span>
                  I agree to the{" "}
                  <Link prefetch={false} href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">Terms of Service</Link> and{" "}
                  <Link prefetch={false} href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">Privacy Policy</Link>.{" "}
                  {directForm
                    ? "Share my company, name, verified email, phone, country, website and business type with only the supplier(s) I selected."
                    : "Suppliers can quote and message me in my Vexim account. They see my contact details only if I share them or choose their quote."}{" "}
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
                    <button type="button" onClick={confirmCode} className="btn btn-primary min-h-12 justify-center px-6 text-base font-bold" disabled={authBusy || busy || code.length !== 6 || !challengeToken || !!heldMsg || !!uploadFailedUrl}>
                      {authBusy || busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
                      Confirm and send request
                    </button>
                    <button type="button" onClick={requestCode} disabled={authBusy || !signInToken} className="text-[12.5px] font-semibold text-brand-700 hover:underline disabled:opacity-50">Resend code</button>
                    <button type="button" onClick={() => { setCodeSent(false); setCode(""); setAuthError(null); }} className="text-[12.5px] font-semibold text-ink-600 hover:underline">Change email</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={() => goTo(skipContact ? 1 : 2)} className="btn btn-ghost min-h-11">
                    <ArrowLeft className="h-4 w-4" /> Back
                  </button>
                  <button type="submit" className="btn btn-primary min-h-12 justify-center px-8 text-base font-bold"
                    disabled={busy || authBusy || !challengeToken || !!heldMsg || !!uploadFailedUrl || (!verifiedEmail && !signInToken)}>
                    {busy || authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
                    {verifiedEmail ? "Send request" : "Verify email and send"}
                  </button>
                </div>
              )}
              {!verifiedEmail && !codeSent && (
                <p className="text-right text-[12px] text-ink-500">We email you a 6-digit code. Your request is sent after you enter it.</p>
              )}
              {!verifiedEmail && !codeSent && (
                <p className="flex flex-wrap items-center justify-end gap-1.5 text-[12.5px] text-ink-600">
                  <span>Prefer Google?</span>
                  {/* Google chuyển trang: lưu nháp trước, quay lại đúng URL này thì form tự khôi phục ở bước Xem lại. */}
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
        )}
        {honeypotControl}
        {challengeControl}
      </div>

      {/* Cột phải gọn: tiến độ ô bắt buộc của bước đang làm và link tới trang quy trình.
          Miễn phí, mốc xem xét và bảo mật liên hệ đã nằm ở các nhãn dưới tiêu đề trang. */}
      <aside aria-label="Request completeness" className="order-first card p-4 lg:order-none lg:sticky lg:top-24 lg:p-5">
        <p className="text-[14px] font-bold text-ink-900">Your request</p>
        <div className="mt-3 flex items-center gap-2">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-200">
            <span className="block h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${(completed / requiredChecks.length) * 100}%` }} />
          </span>
          <span className="text-[11.5px] font-semibold tabular-nums text-ink-600">{completed}/{requiredChecks.length} required</span>
        </div>
        {/* Điện thoại: chỉ giữ thanh "x/6 required" cho gọn; danh sách hiện từ màn hình lớn. */}
        <div className="hidden lg:block">
          {visibleChecks.length ? (
            <ul className="mt-3 space-y-2">
              {visibleChecks.map((check) => (
                <li key={check.key} className="flex items-center gap-2 text-[12.5px] text-ink-700">
                  <span aria-hidden="true" className={cx(
                    "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                    check.done ? "border-emerald-600 bg-emerald-600" : "border-ink-300",
                  )}>
                    {check.done && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </span>
                  <span className={check.done ? "text-ink-500 line-through" : undefined}>{check.label}</span>
                  <span className="sr-only">{check.done ? "filled" : "still required"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-700">
              <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" /> All required details are filled in.
            </p>
          )}
          <p className="mt-4 border-t border-ink-100 pt-3 text-[11.5px] leading-relaxed text-ink-500">
            {optionalSummary} are optional but lead to more accurate quotes.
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

/** "2027-03" → "March 2027"; múi giờ UTC để HTML server và client giống nhau. */
function formatMonth(value: string) {
  const date = new Date(`${value}-01T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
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

function ToggleChip({
  active,
  onToggle,
  children,
}: {
  active: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition",
        active
          ? "border-brand-600 bg-brand-50 text-brand-800"
          : "border-ink-200 bg-white text-ink-600 hover:border-ink-400",
      )}
    >
      {children}
    </button>
  );
}

/** Đơn vị giá mục tiêu mặc định theo giá tham khảo của sản phẩm ("€6.5/MT" → EUR/MT); không có thì USD/kg. */
function defaultTargetPriceBasis(referencePrice: string | null): string {
  const ref = (referencePrice ?? "").toLowerCase();
  const currency = ref.includes("€") || ref.includes("eur") ? "EUR" : "USD";
  const unit = /\/\s*(mt|ton|tonne|tấn)\b/.test(ref) ? "MT" : "kg";
  return `${currency}/${unit}`;
}

/** Form luôn chia sẻ giá mục tiêu cho NCC báo giá (chủ dự án quyết định 24/11/2026). */
function targetPricePayload(price: string, basis: string) {
  const amount = Number(price);
  if (!price || !(amount > 0)) return { target_price: null, target_price_currency: null, target_price_unit: null, share_target_price: false };
  const [currency, unit] = basis.split("/");
  return { target_price: amount, target_price_currency: currency || "USD", target_price_unit: unit || null, share_target_price: true };
}
