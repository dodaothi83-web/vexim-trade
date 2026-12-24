import { withoutDirectContacts } from "@/lib/public/product-selection";
import type { EvidenceItem, SourceState } from "@/lib/content-opportunities/brief-rules";
import { PUBLIC_SITE_ORIGIN } from "@/lib/content-opportunities/normalize";

/**
 * Gói bằng chứng cho lập đề cương. Chỉ nhận dữ liệu công khai đã được lọc ở tầng trên.
 * Đầu vào KHÔNG bao gồm RFQ, chat, email, số điện thoại, tài liệu xác minh riêng hay giá chưa công khai.
 * Mọi chuỗi tự do đều qua withoutDirectContacts trước khi vào prompt.
 */

export const MAX_PACKET_PRODUCTS = 8;

export interface PacketProduct {
  id: string;
  name: string;
  grade: string | null;
  moq: string | null;
  pack: string | null;
  /** Đoạn quy cách nhà cung cấp tự khai, ngày giao và cảng, nếu có. */
  detail?: string | null;
  leadTimeDays?: number | null;
  port?: string | null;
  supplierName: string;
  /** Đường dẫn công khai đã kiểm tra (/products/<danh mục>/<id>). */
  path: string;
  /** Có đủ trường để đọc quy cách (tên + ít nhất một trường kỹ thuật). */
  complete: boolean;
  /** Ngày nội dung công khai được cập nhật lần cuối (ISO), nếu có. */
  updatedAt?: string | null;
}

export interface PacketExistingContent {
  id: string;
  title: string;
  path: string;
  state: "published" | "draft";
  keyKey: string;
  intent: string | null;
}

export interface PacketInput {
  category: { slug: string; name: string; path: string };
  checkedOn: string;
  products: PacketProduct[];
  supplierCount: number;
  existingContent: PacketExistingContent[];
}

export interface BuiltPacket {
  evidence: EvidenceItem[];
  allowedCtaUrls: Set<string>;
  publishedUrls: Set<string>;
  categoryUrl: string;
  /** Mục nội dung hiện có (không chứa nội dung bài). */
  existingContent: PacketExistingContent[];
  productCount: number;
  supplierCount: number;
}

function absolute(path: string): string {
  return `${PUBLIC_SITE_ORIGIN}${path}`;
}

function clean(value: string, max = 240): string {
  return withoutDirectContacts(value).replace(/\s+/g, " ").trim().slice(0, max);
}

export function buildPacket(input: PacketInput): BuiltPacket {
  const categoryUrl = absolute(input.category.path);
  const evidence: EvidenceItem[] = [];
  const allowed = new Set<string>([categoryUrl]);
  const published = new Set<string>();

  evidence.push({
    id: "E1",
    url: categoryUrl,
    locator: `Trang danh mục: ${clean(input.category.name)}`,
    accessed: input.checkedOn,
    kind: "product_spec",
    state: "checked",
    summary: `Ngành hàng ${clean(input.category.name)} có trang danh mục công khai.`,
  });

  const products = input.products.slice(0, MAX_PACKET_PRODUCTS);
  products.forEach((product, index) => {
    const url = absolute(product.path);
    allowed.add(url);
    const state: SourceState = product.complete ? "checked" : "pending";
    const parts = [
      `sản phẩm "${clean(product.name)}"`,
      product.grade ? `quy cách ${clean(product.grade)}` : null,
      product.moq ? `MOQ ghi là ${clean(product.moq)}` : "MOQ chưa có dữ liệu",
      product.pack ? `đóng gói ${clean(product.pack)}` : null,
      product.leadTimeDays ? `thời gian giao ${product.leadTimeDays} ngày` : null,
      product.port ? `cảng xuất ${clean(product.port)}` : null,
      product.detail ? `quy cách nhà cung cấp ghi: ${clean(product.detail, 600)}` : null,
      `nhà cung cấp ${clean(product.supplierName)}`,
    ].filter(Boolean);
    evidence.push({
      id: `P${index + 1}`,
      url,
      locator: `Trang sản phẩm: ${clean(product.name)}`,
      accessed: input.checkedOn,
      // MOQ là thông tin biến động: có MOQ thì theo chính sách 30 ngày, không thì theo thông số sản phẩm 60 ngày.
      kind: product.moq ? "moq" : "product_spec",
      sourceUpdatedAt: product.updatedAt ?? null,
      state,
      summary: `Trang công khai ghi: ${parts.join("; ")}. Đây là thông tin nhà cung cấp tự khai, không phải giá thị trường.`,
    });
  });

  input.existingContent.forEach((content, index) => {
    const url = absolute(content.path);
    if (content.state === "published") {
      allowed.add(url);
      published.add(url);
    }
    evidence.push({
      id: `X${index + 1}`,
      url,
      locator: `Nội dung hiện có: ${clean(content.title)}`,
      accessed: input.checkedOn,
      kind: "technical_knowledge",
      state: content.state === "published" ? "checked" : "pending",
      summary: `${content.state === "published" ? "Đã đăng" : "Bản nháp"}: ${clean(content.title)}.`,
    });
  });

  return {
    evidence,
    allowedCtaUrls: allowed,
    publishedUrls: published,
    categoryUrl,
    existingContent: input.existingContent,
    productCount: input.products.length,
    supplierCount: input.supplierCount,
  };
}
