/** Thư chào giá mẫu bằng tiếng Anh (người mua là doanh nghiệp nước ngoài). Chỉ dùng số liệu nhà
 * cung cấp vừa nhập trên form; ô nào trống thì bỏ dòng đó, không tự thêm cam kết hay con số. */
export type OfferLetterInput = {
  product?: string | null;
  price?: string | null;
  currency?: string | null;
  unit?: string | null;
  incoterm?: string | null;
  deliveryPlace?: string | null;
  leadTimeDays?: string | null;
  validUntil?: string | null;
  quantity?: string | null;
  priceOptions?: Array<{ label: string; price: string }>;
};

const clean = (value: string | null | undefined) => String(value ?? "").replace(/\s+/g, " ").trim();

function longDate(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number.isFinite(t)
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(t)
    : iso;
}

/** Tên hàng ngắn cho câu mở đầu: lấy câu đầu tiên người mua viết; dài quá thì bỏ để câu vẫn tự nhiên. */
function productPhrase(value: string | null | undefined): string {
  const first = clean(value).split(/(?<=[.!?])\s/)[0]?.replace(/[.!?,;:\s]+$/, "") ?? "";
  return first.length <= 80 ? first : "";
}
/** Giá viết kiểu tiếng Anh: dấu thập phân là dấu chấm. */
const englishNumber = (value: string | null | undefined) => clean(value).replace(",", ".");

export function offerLetterTemplate(input: OfferLetterInput): string {
  const product = productPhrase(input.product);
  const per = [clean(input.currency), clean(input.unit)].filter(Boolean).join(" / ");
  const price = englishNumber(input.price);
  const terms = [clean(input.incoterm), clean(input.deliveryPlace)].filter(Boolean).join(" ");
  const lines = [
    price ? `Price: ${price}${per ? ` ${per}` : ""}${terms ? `, ${terms}` : ""}` : null,
    ...(input.priceOptions ?? []).filter((o) => clean(o.label) && clean(o.price))
      .map((o) => `${clean(o.label)}: ${englishNumber(o.price)}${per ? ` ${per}` : ""}`),
    clean(input.quantity) ? `Quantity: ${clean(input.quantity)}` : null,
    clean(input.leadTimeDays) ? `Lead time: ${clean(input.leadTimeDays)} days` : null,
    clean(input.validUntil) ? `Price valid until: ${longDate(clean(input.validUntil))}` : null,
  ].filter((line): line is string => !!line);
  return [
    "Dear Sir or Madam,",
    "",
    product ? `Thank you for your request for ${product}. Please find our offer below.` : "Thank you for your request. Please find our offer below.",
    "",
    ...lines,
    "",
    "Please let us know if you have any questions.",
    "",
    "Best regards",
  ].join("\n").slice(0, 1000);
}
