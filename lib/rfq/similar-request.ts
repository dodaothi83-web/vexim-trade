import type { RfqBoardPost } from "@/lib/types";

/** Những ô form RFQ điền sẵn khi người mua bấm "Đăng yêu cầu tương tự" trên bảng yêu cầu công khai. */
export interface SimilarRequestPrefill {
  category: string | null;
  product: string;
  quantity: string;
  incoterm: string;
  certifications: string;
}

/**
 * Chỉ lấy phần đã công khai trên thẻ: sản phẩm (tên bài, thường kèm grade), khối lượng, điều kiện
 * giao, chứng nhận. Giá mục tiêu, hạn cần hàng, mô tả và nước nhận để trống cho người mua tự nhập
 * theo nhu cầu của họ. Khối lượng trên thẻ là khoảng ("20–50 MT"), nên điền số đầu khoảng, sửa được.
 */
export function similarRequestPrefill(post: Pick<RfqBoardPost, "category_slug" | "title" | "quantity_label" | "incoterm" | "certifications">): SimilarRequestPrefill {
  const label = (post.quantity_label ?? "").trim();
  const range = /^(\d+(?:[.,]\d+)?)\s*[–-]\s*\d/.exec(label) ?? /^Trên\s+(\d+)/.exec(label);
  return {
    category: post.category_slug,
    // Bỏ nhãn trong ngoặc vuông ở đầu tiêu đề (vd "[DEMO]") để người mua không gửi kèm nhãn nội bộ.
    product: (post.title ?? "").replace(/^\s*(?:\[[^\]]*\]\s*)+/, "").trim().slice(0, 150),
    quantity: range ? range[1].replace(",", ".") : "",
    incoterm: (post.incoterm ?? "").trim().toUpperCase(),
    certifications: (post.certifications ?? "").trim().slice(0, 300),
  };
}
