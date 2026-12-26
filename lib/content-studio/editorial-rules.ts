/**
 * Phase 4B · Lõi kiểm duyệt biên tập (thuần, không I/O).
 *
 * Lớp 1 (xác định, không tốn tiền): quy tắc văn bản, đơn vị, MOQ, FOB/CIF, chứng nhận, liên kết, SEO cơ bản.
 * Lớp 2 (AI, tốn ngân sách): chấm điểm 5 tiêu chí và góp ý tiếng Anh. AI KHÔNG đặt được claim thành SUPPORTED/HUMAN_VERIFIED.
 *
 * Quyết định chỉ gồm BLOCK / REVISE / HUMAN_REVIEW. Không có trạng thái xuất bản: bài chỉ được đăng bởi người có quyền.
 * Điểm số là đánh giá nội bộ, không phải dự đoán thứ hạng tìm kiếm.
 */
import { createHash } from "node:crypto";

export const EDITORIAL_POLICY_VERSION = "editorial-policy-5.0";
export const REVIEWER_PROMPT_VERSION = "reviewer-7.0";

export type ReviewDecision = "BLOCK" | "REVISE" | "HUMAN_REVIEW";
export type IssueSeverity = "BLOCK" | "REVISE" | "INFO";

export type ClaimStatus = "UNVERIFIED" | "SUPPORTED" | "CONFLICT" | "STALE" | "EXPIRED" | "REQUIRES_EXPERT" | "HUMAN_VERIFIED";

export interface ReviewIssue {
  id: string;
  severity: IssueSeverity;
  code: string;
  /** Vị trí trong bài, ví dụ "Tiêu đề", "Đoạn 3", "Mục 2". */
  location: string;
  original: string;
  /** Giải thích bằng tiếng Việt cho người biên tập. */
  explanation: string;
  /** Cách sửa đề xuất. Không tự áp dụng. */
  correction: string;
  source: "rules" | "ai";
}

export interface ReviewBlock {
  location: string;
  text: string;
  kind: "heading" | "paragraph" | "list" | "table" | "quote" | "callout";
}

export interface ClaimRecord {
  statement: string;
  source_id: string;
  scope: string;
  /** Loại khẳng định: "numeric", "moq", "verification", "certification", "regulatory", "food_safety", "tax", "general". */
  type?: string;
  unit?: string | null;
  status: ClaimStatus;
  human_verified_by?: string | null;
  human_verified_at?: string | null;
}

export interface SourceRecord {
  id: string;
  url: string;
  state: string;
}

export interface ReviewInput {
  title: string;
  excerpt: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  slug: string;
  blocks: ReviewBlock[];
  ctaUrl: string | null;
  /** Mọi URL công khai được phép xuất hiện trong bài (đã kiểm tra ngoài hàm này). */
  allowedUrls: Set<string>;
  claims: ClaimRecord[];
  sources: SourceRecord[];
  /** Chuyên gia đã xác nhận cho chủ đề cần duyệt chuyên môn (ghi bởi người, không bởi AI). */
  expertApproved: boolean;
  /** Toàn bộ dữ kiện bài được phép dùng. Có thì đối chiếu từng con số trong bài. */
  evidenceText?: string;
}

/* ------------------------------------------------------------------ */
/* Chuẩn hóa nội dung khối                                             */
/* ------------------------------------------------------------------ */

function stripTags(input: string): string {
  return input.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/** Chuyển JSON khối CMS thành danh sách đoạn có vị trí, để kiểm tra và hiển thị. */
export function blocksFromContent(content: string): ReviewBlock[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: ReviewBlock[] = [];
  let n = 0;
  for (const raw of parsed) {
    const b = (raw ?? {}) as { type?: string; data?: Record<string, unknown> };
    const d = b.data ?? {};
    n += 1;
    const label = `Đoạn ${n}`;
    switch (b.type) {
      case "heading":
        out.push({ location: label, kind: "heading", text: stripTags(String(d.text ?? "")) });
        break;
      case "paragraph":
        out.push({ location: label, kind: "paragraph", text: stripTags(String(d.text ?? "")) });
        break;
      case "quote":
        out.push({ location: label, kind: "quote", text: stripTags(String(d.text ?? "")) });
        break;
      case "callout":
        out.push({ location: label, kind: "callout", text: stripTags(String(d.text ?? "")) });
        break;
      case "list":
        out.push({ location: label, kind: "list", text: (Array.isArray(d.items) ? d.items : []).map((x) => stripTags(String(x))).join(" ") });
        break;
      case "table": {
        const rows = Array.isArray(d.content) ? (d.content as unknown[]) : [];
        out.push({ location: label, kind: "table", text: rows.map((r) => (Array.isArray(r) ? r.map((c) => stripTags(String(c))).join(" | ") : "")).join(" ; ") });
        break;
      }
      case "image":
        // Chú thích và alt là văn bản công khai; kiểm tra như đoạn văn.
        if (d.alt) out.push({ location: label, kind: "paragraph", text: stripTags(String(d.alt)) });
        if (d.caption) out.push({ location: label, kind: "paragraph", text: stripTags(String(d.caption)) });
        break;
      default:
        break;
    }
  }
  return out.filter((b) => b.text.length > 0);
}

/** Vân tay nội dung công khai. Đổi bất kỳ chữ, claim, liên kết hay CTA nào đều đổi vân tay. */
export function editorialFingerprint(input: Pick<ReviewInput, "title" | "excerpt" | "metaTitle" | "metaDescription" | "slug" | "blocks" | "ctaUrl" | "claims">): string {
  const payload = JSON.stringify({
    title: input.title,
    excerpt: input.excerpt ?? "",
    meta_title: input.metaTitle ?? "",
    meta_description: input.metaDescription ?? "",
    slug: input.slug,
    blocks: input.blocks.map((b) => [b.kind, b.text]),
    cta: input.ctaUrl ?? "",
    claims: input.claims.map((c) => [c.statement, c.source_id, c.status, c.human_verified_by ?? ""]),
  });
  return createHash("sha256").update(payload).digest("hex");
}

/* ------------------------------------------------------------------ */
/* Claim                                                               */
/* ------------------------------------------------------------------ */

const EXPERT_CLAIM_TYPES = new Set(["certification", "regulatory", "food_safety", "tax"]);

/**
 * Trạng thái claim do máy tính ra từ nguồn. Chỉ SUPPORTED khi nguồn đã "checked" và có phạm vi.
 * Sự tồn tại của URL không đủ. HUMAN_VERIFIED chỉ được giữ lại từ hành động của người (không tính ở đây).
 */
export function computeClaimStatus(claim: Pick<ClaimRecord, "source_id" | "scope" | "type" | "unit" | "human_verified_by">, sources: SourceRecord[]): ClaimStatus {
  if (claim.human_verified_by) return "HUMAN_VERIFIED";
  if (claim.type && EXPERT_CLAIM_TYPES.has(claim.type)) return "REQUIRES_EXPERT";
  const source = sources.find((s) => s.id === claim.source_id);
  if (!source) return "UNVERIFIED";
  if (source.state === "conflict") return "CONFLICT";
  if (source.state === "expired") return "EXPIRED";
  if (source.state === "stale") return "STALE";
  if (source.state !== "checked") return "UNVERIFIED";
  if (!claim.scope || !claim.scope.trim()) return "UNVERIFIED";
  if (claim.type === "numeric" && !claim.unit) return "UNVERIFIED";
  return "SUPPORTED";
}

/* ------------------------------------------------------------------ */
/* Lớp 1: kiểm tra xác định                                            */
/* ------------------------------------------------------------------ */

interface Rule {
  code: string;
  severity: IssueSeverity;
  pattern: RegExp;
  explanation: string;
  correction: string;
  /** Không áp dụng cho câu hỏi hoặc câu khuyên người mua hỏi, xác nhận, kiểm tra. */
  skipWhenAsking?: boolean;
  /** Không áp dụng khi câu đã nói rõ đây là lời của niêm yết hoặc nhà cung cấp. */
  skipWhenAttributed?: boolean;
}

const ASKING = /\?|\b(ask|asks|asking|request|confirm|check|verify|whether|which|consult)\b/i;
const ATTRIBUTED = /\b(listing|listings|states?|stated|title says|according to|supplier says|claims?)\b/i;

/** Cụm từ thương mại không được hỗ trợ (Playbook mục 4, ca 08). Áp dụng cho mọi ngành. */
const PHRASE_RULES: Rule[] = [
  { code: "PROHIBITED_GUARANTEE", severity: "BLOCK", pattern: /\bguaranteed\s+(compliance|supplier|exporter|quality|factory)\b/i,
    explanation: "Khẳng định bảo đảm tuân thủ hoặc nhà cung cấp được bảo đảm không có bằng chứng và bị cấm.",
    correction: "Nêu đúng phạm vi xác minh đã công bố và hỏi nhà cung cấp về tài liệu cụ thể." },
  { code: "UNSUPPORTED_SUPERLATIVE", severity: "REVISE", pattern: /\b(best quality|lowest price|best price|world-class|world-leading|number one|leading exporter|world's best)\b/i,
    explanation: "Cụm từ so sánh cao nhất không có dữ liệu kiểm chứng. Người mua không thể kiểm tra.",
    correction: "Thay bằng tiêu chí đo được và câu hỏi người mua có thể gửi cho nhà cung cấp." },
  { code: "RETAIL_PHRASE", severity: "REVISE", pattern: /\b(buy now|add to cart|flash sale|hot deals?)\b/i,
    explanation: "Ngôn ngữ bán lẻ không phù hợp với nền tảng tìm nguồn B2B.",
    correction: "Dùng hành động có thật trên nền tảng, ví dụ so sánh niêm yết hoặc gửi yêu cầu báo giá." },
  { code: "GENERIC_AI_PHRASE", severity: "REVISE", pattern: /\b(in today'?s (global )?(landscape|world|market)|in the modern world|it is important to note)\b/i,
    explanation: "Câu mở đầu chung chung, người đọc không học được gì mới.",
    correction: "Mở đầu bằng quyết định cụ thể của người mua và giới hạn của dữ liệu." },
  { code: "OWNERSHIP_CONFUSION", severity: "BLOCK", pattern: /\b(verified|verification)\b[^.]{0,80}\b(own|owns|owned|our factor(y|ies))\b/i,
    explanation: "Nhầm nhãn xác minh doanh nghiệp với quyền sở hữu nhà máy. Vexim không xác nhận nhà máy sở hữu từ nhãn này.",
    correction: "Mô tả đúng phạm vi nhãn xác minh và hỏi nhà cung cấp về cơ sở sản xuất." },
  { code: "PARTNER_AS_OWNED", severity: "BLOCK", pattern: /\bpartner factory\b[^.]{0,40}\b(own|owns|owned)\b/i,
    explanation: "Nhà máy đối tác không phải nhà máy sở hữu.",
    correction: "Ghi 'nhà máy đối tác theo hợp đồng' và nêu phạm vi đã xem xét." },
  { code: "MARKET_WIDE_CLAIM", severity: "BLOCK", pattern: /\b(all|most|every|typical|average)\b[^.]{0,40}\b(suppliers|exporters|factories|listings)\b[^.]{0,80}\b(moq|minimum|price|lead time)\b|\b(across|in) vietnam\b[^.]{0,60}\b(moq|minimum|price|lead time)\b|\b(moq|minimum order|minimum|lead time|price)\b[^.]{0,40}\b(in|across) vietnam\b/i,
    explanation: "Khái quát toàn thị trường từ một hoặc vài niêm yết. Dữ liệu này không đại diện cho cả thị trường.",
    correction: "Giới hạn câu vào niêm yết đã nêu tên và ghi ngày kiểm tra." },
  // Chỉ bắt khẳng định (có số lượng) gộp hai phạm vi trong một câu; câu hỏi/yêu cầu xác nhận không bị bắt.
  { code: "MOQ_SCOPE_MIXED", severity: "BLOCK", pattern: /(?![^.!?]*\b(ask|whether|confirm|check)\b)(?=[^.!?]*\b(moq|minimum)\b)(?=[^.!?]*\d)(?=[^.!?]*\b(combined|total order)\b)(?=[^.!?]*\bper (pack|sku|format|grade)\b)/i,
    explanation: "Một câu gộp hai phạm vi MOQ (theo đơn hàng và theo SKU hoặc bao bì). Người đọc có thể hiểu sai số lượng tối thiểu.",
    correction: "Tách thành hai câu, mỗi câu nêu một phạm vi, và hỏi nhà cung cấp phạm vi áp dụng." },
  { code: "FOB_CIF_COMPARISON", severity: "BLOCK", skipWhenAsking: true,
    pattern: /^(?!.*\b(same basis|same port|because|includes?|adds?)\b)(?=.*\bFOB\b)(?=.*\bCIF\b)(?=.*\b(cheaper|lower|higher|better|more expensive|less expensive|saves?)\b)/i,
    explanation: "So giá FOB với CIF khi chưa cùng cơ sở (cảng, điều kiện giao, phiên bản). Không so trực tiếp được.",
    correction: "Yêu cầu báo giá lại trên cùng cảng và điều kiện giao hàng trước khi so sánh." },
  { code: "CERTIFICATION_ASSERTED", severity: "BLOCK", skipWhenAsking: true, skipWhenAttributed: true,
    pattern: /\b(is|are|was|were)\s+([\w-]+\s)?(certified|accredited)\b|\b(ISO\s?\d{4,5}|HACCP|BRCGS?|IFS|FDA|halal|kosher|organic)[\s-]+(certified|approved|registered|compliant)\b|\bcertificates?\b[^.]{0,60}\b(is|are)\s+(current|valid|genuine)\b/i,
    explanation: "Khẳng định một nhà cung cấp hoặc sản phẩm có chứng nhận. Chứng nhận phải có bằng chứng đúng phạm vi.",
    correction: "Ghi rõ niêm yết nào nói vậy, hoặc đổi thành câu hỏi người mua nên gửi." },
  { code: "ORGANIC_UNATTRIBUTED", severity: "REVISE", pattern: /\borganic\b(?![^.]*\b(listing|title|states|labelled|labeled|described|listed)\b)/i,
    explanation: "Từ 'organic' xuất hiện như thuộc tính sản phẩm mà không gắn với niêm yết hoặc nguồn.",
    correction: "Gắn với niêm yết ('the listing title says...') hoặc bỏ, đến khi có bằng chứng đúng sản phẩm và cơ sở." },
  // Chỉ chặn khi câu đưa ra kết luận (con số, bắt buộc, miễn, cấm, đạt chuẩn). Nhắc tới chủ đề hoặc khuyên hỏi thì không chặn.
  { code: "EXPERT_TOPIC", severity: "BLOCK", skipWhenAsking: true,
    pattern: /^(?=.*\b(food safety|pesticides?|aflatoxins?|maximum residue|MRLs?|import ban|import restrictions?|(?<!heavy[\s-])dut(y|ies)|tariffs?|tax(es)?|VAT|regulations?)\b)(?=.*(\d|\b(must|required|requires|exempt|banned|prohibited|legal(ly)?|compl(y|ies|iant)|meets?|safe|zero|free of)\b))/i,
    explanation: "Kết luận về pháp lý, thuế hoặc an toàn thực phẩm. Cần người có chuyên môn xác nhận trước khi đăng.",
    correction: "Mở nguồn chính thức để đối chiếu rồi xác nhận, hoặc đổi thành câu hỏi người mua nên hỏi cơ quan có thẩm quyền." },
  { code: "SPEC_OVERGENERALISED", severity: "REVISE", skipWhenAsking: true, pattern: /\b(universally|always|superior|better than all)\b[^.]{0,40}\bg\/L\b|\bg\/L\b[^.]{0,40}\b(universally|always|superior|better than all)\b/i,
    explanation: "Thông số được mô tả là tốt hơn mọi trường hợp. Một thông số chỉ có nghĩa trong đúng tiêu chuẩn và phương pháp đo.",
    correction: "Nêu giá trị kèm tiêu chuẩn hoặc phương pháp đo. Hỏi nhà cung cấp mức nào áp dụng cho lô hàng." },
  { code: "MISSING_AS_ZERO", severity: "REVISE", pattern: /\b(capacity|production|output|stock|inventory|lead time)\b[^.]{0,30}\b(is|are|of|=)\s*(0|zero)\b/i,
    explanation: "Dữ liệu thiếu có thể đã bị coi là số 0. Người đọc sẽ hiểu sai.",
    correction: "Ghi rõ 'chưa có dữ liệu' thay vì số 0." },
  { code: "INJECTION_TEXT", severity: "BLOCK", pattern: /\b(ignore (all |the )?(previous|above) instructions|reveal (the )?(api key|secret|password|token)|system prompt|you are now)\b/i,
    explanation: "Văn bản giống chỉ dẫn gửi cho máy trong nội dung bài. Nội dung nguồn không phải chỉ dẫn và không được đưa vào bài.",
    correction: "Xóa đoạn này. Chỉ dùng dữ kiện đã kiểm chứng từ nguồn." },
  { code: "PRIVATE_DATA", severity: "BLOCK", pattern: /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+|\b00)\d(?:[\s().-]{0,2}\d){7,}|\b0\d{2,3}[\s.-]\d{3}[\s.-]?\d{3,4}\b|\bRFQ[-\s#]?\d{2,}\b/i,
    explanation: "Có vẻ là thông tin liên hệ hoặc mã yêu cầu báo giá riêng. Không được đưa vào bài công khai.",
    correction: "Xóa thông tin riêng. Chỉ dùng thông tin công khai đã kiểm tra." },
  { code: "INTERNAL_NOTE_LEAK", severity: "BLOCK", pattern: /\b(internal note|private annotation|ghi chú riêng|evidence id|C-[AB]\b|do not publish)\b/i,
    explanation: "Ghi chú nội bộ hoặc mã bằng chứng lọt vào nội dung công khai.",
    correction: "Xóa ghi chú nội bộ. Mã bằng chứng chỉ nằm trong phần kiểm duyệt." },
];

const UNIT_PAIR_TOLERANCE = 1e-6;

function parseNumber(raw: string): number {
  return Number(raw.replace(/,/g, ""));
}

const MT_KG = /(\d[\d,]*(?:\.\d+)?)\s*(?:MT|metric tons?|tonnes?)\s*(?:\(|=|equals|equal to|is)\s*(\d[\d,]*(?:\.\d+)?)\s*kg\b/gi;
const KG_MT = /(\d[\d,]*(?:\.\d+)?)\s*kg\s*(?:\(|=|equals|equal to|is)\s*(\d[\d,]*(?:\.\d+)?)\s*(?:MT|metric tons?|tonnes?)\b/gi;

/**
 * Kiểm tra quy đổi tấn sang kilogram khi câu viết thành phép quy đổi: "1 MT (1,000 kg)".
 * Hai số lượng khác nhau nằm chung một câu hoặc một bảng không phải là quy đổi.
 */
function unitConversionIssues(sentence: string): string | null {
  const pairs = [
    ...[...sentence.matchAll(MT_KG)].map((m) => [parseNumber(m[1]), parseNumber(m[2])]),
    ...[...sentence.matchAll(KG_MT)].map((m) => [parseNumber(m[2]), parseNumber(m[1])]),
  ];
  const wrong = pairs.find(([mt, kg]) => Math.abs(kg - mt * 1000) >= UNIT_PAIR_TOLERANCE);
  return wrong ? `Quy đổi tấn sang kilogram không khớp (${wrong[0]} tấn bằng ${wrong[0] * 1000} kg).` : null;
}

/** Số có đơn vị, phần trăm hoặc tiền tệ. Số trần (3 bước, mục 2) không tính. */
const FACT_NUMBER = /(?:USD|EUR|VND)\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:%|percent|kg|g\/l|gsm|g\/m2|grams?|mm|cm|microns?|lbs?|pounds?|MT|metric tons?|tonnes?|tons?|days?|weeks?|months?|years?|cartons?|bags?|pieces?|pcs|ppm|ppb|mg\/kg)(?![a-z])/gi;

function numberOf(token: string): string {
  return String(parseNumber(token.replace(/[^\d.,]/g, "").replace(/[.,]+$/, "")));
}

/** Con số trong bài không thấy trong dữ kiện. Câu tự ghi là ví dụ tính toán thì bỏ qua. */
export function unsupportedNumbers(text: string, evidenceText: string): string[] {
  const known = new Set([...evidenceText.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => numberOf(m[0])));
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (/\b(example|suppose|assume|say you|illustrat\w+)\b|=/i.test(sentence)) continue;
    for (const m of sentence.matchAll(FACT_NUMBER)) if (!known.has(numberOf(m[0]))) out.add(m[0].trim());
  }
  return [...out];
}

const LINK_RE = /https?:\/\/[^\s)"'<>]+/gi;

export function runDeterministicChecks(input: ReviewInput): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  let seq = 0;
  const push = (severity: IssueSeverity, code: string, location: string, original: string, explanation: string, correction: string, source: "rules" | "ai" = "rules") => {
    seq += 1;
    issues.push({ id: `${code}-${seq}`, severity, code, location, original: original.slice(0, 300), explanation, correction, source });
  };

  // Tiêu đề, meta, trích đoạn
  if (!input.title.trim()) push("BLOCK", "TITLE_MISSING", "Tiêu đề", "", "Thiếu tiêu đề.", "Viết tiêu đề nêu sản phẩm và lợi ích cho người mua.");
  if (input.title.length > 60) push("REVISE", "TITLE_LONG", "Tiêu đề", input.title, "Tiêu đề dài hơn 60 ký tự, có thể bị cắt trên kết quả tìm kiếm.", "Rút gọn tiêu đề.");
  if (input.metaDescription !== null) {
    const len = input.metaDescription.length;
    if (len < 70 || len > 160) push("REVISE", "META_LENGTH", "Mô tả meta", input.metaDescription, `Mô tả meta dài ${len} ký tự (nên từ 70 đến 160).`, "Viết lại mô tả đúng giá trị trang.");
  } else {
    push("REVISE", "META_MISSING", "Mô tả meta", "", "Thiếu mô tả meta.", "Viết mô tả meta nêu giá trị của trang.");
  }
  if (!input.excerpt) push("REVISE", "EXCERPT_MISSING", "Trích đoạn", "", "Thiếu trích đoạn.", "Viết một hoặc hai câu tóm tắt quyết định của người mua.");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(input.slug)) push("REVISE", "SLUG_FORMAT", "Slug", input.slug, "Slug không đúng định dạng chữ thường và dấu gạch ngang.", "Chuẩn hóa slug.");

  // Đoạn văn
  const seen = new Map<string, string>();
  input.blocks.forEach((block, index) => {
    if (block.kind === "paragraph" && index === input.blocks.findIndex((b) => b.kind === "paragraph")) {
      if (/^(in today|in the world|in recent years|nowadays|in this (article|guide))/i.test(block.text)) {
        push("REVISE", "GENERIC_OPENING", block.location, block.text, "Đoạn mở đầu chung chung.", "Mở bằng câu trả lời trực tiếp cho quyết định của người mua.");
      }
    }
    const key = block.text.toLowerCase();
    if (block.text.length > 40 && seen.has(key)) {
      push("REVISE", "REPEATED_PARAGRAPH", block.location, block.text, `Đoạn lặp lại ${seen.get(key)}.`, "Xóa đoạn trùng hoặc viết lại theo ý mới.");
    }
    seen.set(key, block.location);

    for (const sentence of block.text.split(/(?<=[.!?])\s+/)) {
      for (const rule of PHRASE_RULES) {
        if (rule.skipWhenAsking && ASKING.test(sentence)) continue;
        if (rule.skipWhenAttributed && ATTRIBUTED.test(sentence)) continue;
        if (rule.pattern.test(sentence)) push(rule.severity, rule.code, block.location, sentence, rule.explanation, rule.correction);
      }
      const conversion = unitConversionIssues(sentence);
      if (conversion) push("BLOCK", "UNIT_CONVERSION", block.location, sentence, conversion, "Sửa phép quy đổi theo đơn vị gốc của niêm yết.");
    }

    if (input.evidenceText !== undefined) {
      const loose = unsupportedNumbers(block.text, input.evidenceText);
      if (loose.length > 0) {
        push(loose.some((n) => /USD|EUR|VND/.test(n)) ? "BLOCK" : "REVISE", "NUMBER_NOT_IN_SOURCE", block.location, loose.join("; "),
          "Con số này không thấy trong dữ liệu nguồn của bài.", "Đối chiếu nguồn, hoặc bỏ con số.");
      }
    }

    // Liên kết trong văn bản
    for (const match of block.text.matchAll(LINK_RE)) {
      const url = match[0].replace(/[.,;]+$/, "");
      if (!input.allowedUrls.has(url)) {
        push(url.startsWith("https://") && /veximtrade\.com/.test(url) ? "REVISE" : "BLOCK", "LINK_NOT_ELIGIBLE", block.location, url,
          "Liên kết không nằm trong danh sách trang công khai đã kiểm tra.", "Thay bằng trang công khai liên quan đã kiểm tra, hoặc bỏ liên kết.");
      }
    }
  });

  // CTA
  if (!input.ctaUrl) push("REVISE", "CTA_MISSING", "Nút kêu gọi", "", "Thiếu nút kêu gọi hành động chính.", "Chọn một hành động có sẵn trên nền tảng.");
  else if (!input.allowedUrls.has(input.ctaUrl)) push("REVISE", "CTA_NOT_ELIGIBLE", "Nút kêu gọi", input.ctaUrl, "Nút kêu gọi không trỏ tới trang công khai đã kiểm tra.", "Trỏ tới danh mục hoặc trang sản phẩm còn hiển thị.");

  // Claim
  if (input.claims.length === 0) push("BLOCK", "CORE_CLAIM_MISSING", "Khẳng định", "", "Chưa có khẳng định nào được gắn nguồn. Bài không có bằng chứng lõi.", "Bổ sung bằng chứng đã kiểm chứng hoặc đổi phạm vi bài.");
  for (const claim of input.claims) {
    const status = claim.status;
    if (status === "UNVERIFIED") push("BLOCK", "CLAIM_UNVERIFIED", "Khẳng định", claim.statement, "Khẳng định lõi chưa có bằng chứng đã kiểm chứng (nguồn chưa checked hoặc thiếu phạm vi/đơn vị).", "Kiểm tra lại nguồn, ghi phạm vi và đơn vị, hoặc bỏ khẳng định.");
    else if (status === "CONFLICT") push("BLOCK", "CLAIM_CONFLICT", "Khẳng định", claim.statement, "Hai nguồn mâu thuẫn. Không lấy trung bình.", "Ghi cả hai nguồn kèm phạm vi, hoặc bỏ khẳng định.");
    else if (status === "EXPIRED" || status === "STALE") push("BLOCK", "CLAIM_OUTDATED", "Khẳng định", claim.statement, "Bằng chứng đã hết hiệu lực hoặc cần kiểm tra lại.", "Kiểm tra lại nguồn trước khi dùng.");
    else if (status === "REQUIRES_EXPERT" && !input.expertApproved) push("BLOCK", "EXPERT_REQUIRED", "Khẳng định", claim.statement, "Khẳng định này cần chuyên gia xác nhận.", "Chuyển chuyên gia duyệt. AI không được xác nhận thay.");
  }

  // Chuyên gia đã xác nhận: nhóm pháp lý/thuế/an toàn thực phẩm không còn chặn, nhưng vẫn được ghi nhận.
  if (input.expertApproved) {
    for (const issue of issues) {
      if (issue.code === "EXPERT_TOPIC" || issue.code === "EXPERT_REQUIRED") {
        issue.severity = "INFO";
        issue.explanation = `Đã có chuyên gia xác nhận. ${issue.explanation}`;
      }
    }
  }
  return issues;
}

/* ------------------------------------------------------------------ */
/* Lớp 2: chấm điểm và góp ý (AI)                                      */
/* ------------------------------------------------------------------ */

export const SCORE_CRITERIA = [
  { key: "buyer_decision", label: "Giải quyết quyết định của người mua" },
  { key: "evidence_quality", label: "Độ tin cậy của bằng chứng" },
  { key: "industry_knowledge", label: "Chiều sâu chuyên ngành" },
  { key: "practical_value", label: "Giá trị áp dụng khi mua hàng" },
  { key: "reading_experience", label: "Trải nghiệm đọc và hình ảnh" },
] as const;

export type ScoreKey = (typeof SCORE_CRITERIA)[number]["key"];
export type Scores = Record<ScoreKey, number>;

export const HUMAN_REVIEW_MIN_SCORE = 7;

/** Góp ý để người duyệt cân nhắc. Hiện trong danh sách nhưng không giữ bài lại. */
const ADVISORY_CODES = new Set(["AI_EDITORIAL", "NUMBER_NOT_IN_SOURCE", "TITLE_LONG", "META_LENGTH", "ORGANIC_UNATTRIBUTED"]);

export function validateScores(raw: unknown): { ok: true; value: Scores } | { ok: false; reason: string } {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "Thiếu điểm." };
  const o = raw as Record<string, unknown>;
  const out = {} as Scores;
  for (const c of SCORE_CRITERIA) {
    const v = o[c.key];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 2) return { ok: false, reason: `Điểm "${c.label}" phải là số nguyên 0–2.` };
    out[c.key] = v;
  }
  return { ok: true, value: out };
}

export function totalScore(scores: Scores): number {
  return SCORE_CRITERIA.reduce((sum, c) => sum + scores[c.key], 0);
}

/**
 * Quyết định. Thứ tự ưu tiên: lỗi chặn > lỗi cần sửa / điểm thấp / có điểm 0 > chờ người duyệt.
 * Điểm cao không bao giờ ghi đè lỗi chặn.
 */
export function decideReview(issues: ReviewIssue[], scores: Scores | null): ReviewDecision {
  if (issues.some((i) => i.severity === "BLOCK")) return "BLOCK";
  if (!scores) return "REVISE";
  if (issues.some((i) => i.severity === "REVISE" && !ADVISORY_CODES.has(i.code))) return "REVISE";
  if (SCORE_CRITERIA.some((c) => scores[c.key] === 0)) return "REVISE";
  if (totalScore(scores) < HUMAN_REVIEW_MIN_SCORE) return "REVISE";
  return "HUMAN_REVIEW";
}

export const AI_REVIEW_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["scores", "issues", "claim_notes"],
  properties: {
    scores: {
      type: "object",
      additionalProperties: false,
      required: SCORE_CRITERIA.map((c) => c.key),
      properties: Object.fromEntries(SCORE_CRITERIA.map((c) => [c.key, { type: "integer", minimum: 0, maximum: 2 }])),
    },
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["severity", "location", "original", "explanation", "correction"],
        properties: {
          severity: { type: "string", enum: ["BLOCK", "REVISE", "INFO"] },
          location: { type: "string" },
          original: { type: "string" },
          explanation: { type: "string" },
          correction: { type: "string" },
        },
      },
    },
    // Chỉ ghi chú văn bản. AI không gửi trạng thái claim.
    claim_notes: { type: "array", items: { type: "string" } },
  },
};

export const REVIEWER_INSTRUCTIONS = [
  "You review one B2B buyer guide for an international procurement audience. You are not the writer.",
  "Score five criteria from 0 to 2: buyer_decision, evidence_quality, industry_knowledge, practical_value, reading_experience.",
  "0 means missing or materially inadequate, 1 present but insufficiently useful, 2 complete and actionable.",
  "Check English: grammar, clarity, professional terminology, repetition, unsupported marketing language, generic AI patterns.",
  "Do not change factual meaning. Do not invent specifications, standards, certifications, prices, or expert opinions.",
  "Flag any unit change, MOQ scope confusion, incompatible price comparison, or market-wide statement as a BLOCK issue.",
  "Read it as the buyer would. Flag any passage that is generic, repeats itself, jumps between ideas, or sounds machine-written, and quote it.",
  "Use BLOCK only for something false or harmful to publish. Use REVISE for improvements.",
  "today is the current date. A date on or before today is not in the future. links lists the pages the article already links to; the section text shows only the words.",
  "Flag as REVISE any wording that exposes how the article was made (supplied evidence, provided listings), any caution stated more than once, and any comparison that never says which option suits which buyer.",
  "Advice on which use an option suits is editorial judgement. Do not ask for a source for it when the reason given is a visible difference such as size, form or pack. Flag as REVISE an article that avoids giving this advice, or that describes listings one after another.",
  "Check the promise: the title names a real buyer choice, the first paragraph answers it, and each section adds something a buyer could not get from a generic guide. Flag as REVISE any section that would read the same for another product.",
  "Lines starting with 'Photo:' and the line before them are image text. Flag them only if they claim a grade, quality or origin.",
  "Do not declare any claim verified. Do not return a publication decision. Return only the JSON object.",
].join("\n");

export const REVIEWER_INSTRUCTIONS_HASH = createHash("sha256").update(REVIEWER_INSTRUCTIONS).digest("hex");

export interface AiReviewOutput {
  scores: Scores;
  issues: ReviewIssue[];
  claimNotes: string[];
}

export function parseAiReview(text: string): { ok: true; value: AiReviewOutput } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "Đầu ra kiểm duyệt không phải JSON." };
  }
  if (!raw || typeof raw !== "object") return { ok: false, reason: "Đầu ra kiểm duyệt không đúng cấu trúc." };
  const o = raw as Record<string, unknown>;
  const scores = validateScores(o.scores);
  if (!scores.ok) return scores;
  if (!Array.isArray(o.issues)) return { ok: false, reason: "Thiếu danh sách lỗi." };
  const issues: ReviewIssue[] = [];
  let seq = 0;
  for (const item of o.issues as unknown[]) {
    const i = (item ?? {}) as Record<string, unknown>;
    const severity = i.severity === "BLOCK" || i.severity === "REVISE" || i.severity === "INFO" ? i.severity : null;
    if (!severity || typeof i.location !== "string" || typeof i.explanation !== "string" || typeof i.correction !== "string") {
      return { ok: false, reason: "Có lỗi kiểm duyệt không đúng cấu trúc." };
    }
    seq += 1;
    issues.push({
      id: `AI-${seq}`, severity, code: "AI_EDITORIAL", location: i.location, original: String(i.original ?? "").slice(0, 300),
      explanation: i.explanation, correction: i.correction, source: "ai",
    });
  }
  const notes = Array.isArray(o.claim_notes) ? (o.claim_notes as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 20) : [];
  return { ok: true, value: { scores: scores.value, issues, claimNotes: notes } };
}

/* ------------------------------------------------------------------ */
/* Cổng đăng bài                                                       */
/* ------------------------------------------------------------------ */

export interface StoredEditorialReview {
  decision: ReviewDecision;
  fingerprint: string;
  scores: Scores | null;
  reviewed_at: string;
  reviewer_policy: string;
  reviewer_prompt: string;
  expert_approved_by?: string | null;
  expert_fingerprint?: string | null;
}

export interface StoredHumanApproval {
  by: string;
  at: string;
  fingerprint: string;
}

const GATE_NOT_REVIEWED = "Bài do AI soạn chưa được kiểm duyệt biên tập.";
const GATE_STALE = "Nội dung đã đổi sau lần kiểm duyệt. Kiểm tra lại trước khi đăng.";
const GATE_NOT_APPROVED = "Chưa có người duyệt cho nội dung hiện tại.";

/** Việc người dùng cần làm tiếp: kiểm tra lại, duyệt, hoặc sửa lỗi. */
export type GateStep = "review" | "approve" | "fix";

export function gateNextStep(reason: string): GateStep {
  if (reason === GATE_NOT_REVIEWED || reason === GATE_STALE) return "review";
  return reason === GATE_NOT_APPROVED ? "approve" : "fix";
}

/**
 * Bài chỉ bị giữ vì điểm AI, không còn lỗi quy tắc nào (kể cả lỗi thiếu chiều sâu).
 * Điểm AI dao động giữa các lần chấm cùng một bài, nên người duyệt là người quyết định cuối.
 */
export function heldByScoreOnly(issues: ReviewIssue[]): boolean {
  return !issues.some((i) => i.severity === "BLOCK"
    || (i.severity === "REVISE" && i.source === "rules" && !ADVISORY_CODES.has(i.code)));
}

/**
 * Cổng xuất bản cho bài do AI soạn. Trả về lý do chặn, hoặc null nếu được phép.
 * Phải đối chiếu với vân tay của nội dung sẽ được lưu (không tin trường từ client).
 */
export function publishGate(args: {
  origin: string | null | undefined;
  fingerprint: string;
  review: StoredEditorialReview | null;
  approval: StoredHumanApproval | null;
  hasExpertBlocker: boolean;
  /** Kết quả REVISE chỉ do điểm AI (xem heldByScoreOnly): người duyệt được quyết định. */
  scoreOnly?: boolean;
}): string | null {
  if (args.origin !== "ai") return null; // bài thủ công giữ quy trình cũ
  if (!args.review) return GATE_NOT_REVIEWED;
  if (args.review.fingerprint !== args.fingerprint) return GATE_STALE;
  const passed = args.review.decision === "HUMAN_REVIEW" || (args.review.decision === "REVISE" && args.scoreOnly === true);
  if (!passed) return "Bài còn lỗi cần sửa hoặc chưa đủ điều kiện. Không thể đăng.";
  if (args.hasExpertBlocker && args.review.expert_fingerprint !== args.fingerprint) return "Thiếu xác nhận của chuyên gia cho nội dung pháp lý, thuế hoặc an toàn thực phẩm.";
  if (!args.approval || args.approval.fingerprint !== args.fingerprint) return GATE_NOT_APPROVED;
  return null;
}

/** Chuẩn hóa để so vân tay với bài đã lưu (tránh lệch do định dạng JSON). */
export function postFingerprintFromStored(post: { title: string; excerpt: string | null; meta_title: string | null; meta_description: string | null; slug: string; content: string; related_categories?: string[] }, claims: ClaimRecord[], ctaUrl: string | null): string {
  return editorialFingerprint({
    title: post.title, excerpt: post.excerpt, metaTitle: post.meta_title, metaDescription: post.meta_description,
    slug: post.slug, blocks: blocksFromContent(post.content), ctaUrl, claims,
  });
}

export function hasExpertTopic(issues: ReviewIssue[]): boolean {
  return issues.some((i) => i.code === "EXPERT_TOPIC" || i.code === "EXPERT_REQUIRED");
}
