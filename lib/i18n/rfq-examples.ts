import type { Locale } from "@/lib/i18n/config";
import type { RequirementKey } from "@/lib/rfq/requirement-check";

/** Yêu cầu mẫu theo ngành hàng, chỉ để xem: không có nút sao chép hay tự điền, để các RFQ không giống hệt nhau. */
export type RfqExample = { product: string } & Record<RequirementKey, string>;

const EXAMPLES: Record<"en" | "vi", Record<string, RfqExample>> = {
  en: {
    "rice-paper": { product: "Rice paper 22 cm", spec: "Round, 22 cm, tapioca and rice, moisture max 12%", packing: "400 g bags, 30 bags per carton",
      certs: "HACCP, ISO 22000", use: "Sold in our Asian grocery stores" },
    "star-anise": { product: "Star anise", spec: "Autumn crop, whole flowers min 85%, moisture max 13%", packing: "10 kg cartons with inner bag",
      certs: "Phytosanitary certificate", use: "Repacking for retail spice jars" },
    "dragon-fruit": { product: "Fresh red flesh dragon fruit", spec: "Red flesh, 400 to 500 g per fruit, no visible damage", packing: "5 kg cartons, 10 to 12 fruits each",
      certs: "GlobalGAP, phytosanitary certificate", use: "Supermarket fresh fruit section" },
    "dried-fruit": { product: "Soft dried mango", spec: "No added sugar, slices 5 to 8 cm, moisture max 18%", packing: "1 kg bags, 10 bags per carton",
      certs: "HACCP, Halal", use: "Sold loose in our snack shops" },
    "cashew": { product: "Cashew kernels W320", spec: "W320 white whole, moisture max 5%, broken max 5%", packing: "Vacuum bags, 2 x 11.34 kg per carton",
      certs: "HACCP, BRC", use: "Roasting and retail packing for supermarkets" },
    "macadamia": { product: "Macadamia kernels", spec: "Style 1 whole kernels, moisture max 1.8%", packing: "Vacuum bags, 11.34 kg per carton",
      certs: "HACCP, Kosher", use: "Ingredient for chocolate" },
    "pepper": { product: "Black pepper 500 g/l", spec: "500 g/l, machine cleaned, moisture max 13%", packing: "25 kg PP bags",
      certs: "Phytosanitary certificate, ISO 22000", use: "Grinding and repacking for wholesale" },
    "cinnamon": { product: "Split cinnamon", spec: "Length 30 to 40 cm, oil content min 3%, moisture max 13.5%", packing: "10 kg cartons",
      certs: "Organic EU, phytosanitary certificate", use: "Ingredient for spice blends" },
    "coffee": { product: "Robusta green coffee, screen 18", spec: "Screen 18, wet polished, moisture max 12.5%, black and broken max 2%", packing: "60 kg jute bags",
      certs: "Rainforest Alliance", use: "Roasting for espresso blends" },
    "shrimp": { product: "Vannamei shrimp, peeled", spec: "Size 31/40, raw, peeled and deveined, glazing 10%", packing: "IQF, 1 kg bags, 10 bags per carton",
      certs: "ASC, BAP, HACCP", use: "Restaurants and food service" },
    "pangasius": { product: "Pangasius fillet, well trimmed", spec: "Size 170 to 220 g, white meat, glazing 10%, untreated", packing: "IQF, 10 kg cartons",
      certs: "ASC, HACCP", use: "Food service and school kitchens" },
    "coconut": { product: "Desiccated coconut, fine", spec: "Fine grade, fat content min 62%, moisture max 3%", packing: "25 kg kraft bags",
      certs: "HACCP, Halal, Kosher", use: "Bakery ingredient" },
    "honey": { product: "Acacia honey", spec: "Moisture max 20%, HMF max 40 mg/kg", packing: "290 kg steel drums",
      certs: "HACCP, residue test certificate", use: "Bottling under private label" },
    "tea": { product: "Green tea OP", spec: "Whole leaf, OP grade, moisture max 7%", packing: "30 kg paper sacks",
      certs: "HACCP, Organic EU", use: "Blending and retail tea bags" },
    "rice": { product: "Jasmine rice 5% broken", spec: "Broken max 5%, moisture max 14%, new crop", packing: "25 kg PP bags with our logo",
      certs: "Phytosanitary certificate, HACCP", use: "Wholesale to supermarkets" },
    "other": { product: "Your product, with type or grade", spec: "Size 5 to 8 cm, moisture max 12%", packing: "25 kg bags or 10 kg cartons",
      certs: "HACCP, ISO 22000", use: "Retail packing for supermarkets" },
  },
  vi: {
    "rice-paper": { product: "Bánh tráng 22 cm", spec: "Tròn, 22 cm, bột gạo và bột năng, độ ẩm tối đa 12%", packing: "Túi 400 g, 30 túi mỗi thùng",
      certs: "HACCP, ISO 22000", use: "Bán trong chuỗi cửa hàng thực phẩm châu Á" },
    "star-anise": { product: "Hoa hồi", spec: "Vụ thu, hoa nguyên tối thiểu 85%, độ ẩm tối đa 13%", packing: "Thùng 10 kg có túi lót",
      certs: "Chứng thư kiểm dịch", use: "Đóng lọ gia vị bán lẻ" },
    "dragon-fruit": { product: "Thanh long ruột đỏ tươi", spec: "Ruột đỏ, cỡ 400 đến 500 g mỗi trái, không dập", packing: "Thùng 5 kg, 10 đến 12 trái",
      certs: "GlobalGAP, chứng thư kiểm dịch", use: "Quầy trái cây tươi trong siêu thị" },
    "dried-fruit": { product: "Xoài sấy dẻo", spec: "Không thêm đường, lát 5 đến 8 cm, độ ẩm tối đa 18%", packing: "Túi 1 kg, 10 túi mỗi thùng",
      certs: "HACCP, Halal", use: "Bán lẻ tại cửa hàng đồ ăn vặt" },
    "cashew": { product: "Nhân điều W320", spec: "W320 trắng nguyên hạt, độ ẩm tối đa 5%, hạt vỡ tối đa 5%", packing: "Túi hút chân không, 2 x 11,34 kg mỗi thùng",
      certs: "HACCP, BRC", use: "Rang và đóng gói bán lẻ cho siêu thị" },
    "macadamia": { product: "Nhân mắc ca", spec: "Style 1, nhân nguyên, độ ẩm tối đa 1,8%", packing: "Túi hút chân không, 11,34 kg mỗi thùng",
      certs: "HACCP, Kosher", use: "Dùng làm nguyên liệu sô cô la" },
    "pepper": { product: "Tiêu đen 500 g/l", spec: "500 g/l, làm sạch bằng máy, độ ẩm tối đa 13%", packing: "Bao PP 25 kg",
      certs: "Chứng thư kiểm dịch, ISO 22000", use: "Xay và đóng gói lại để bán buôn" },
    "cinnamon": { product: "Quế chẻ", spec: "Dài 30 đến 40 cm, tinh dầu tối thiểu 3%, độ ẩm tối đa 13,5%", packing: "Thùng 10 kg",
      certs: "Hữu cơ EU, chứng thư kiểm dịch", use: "Dùng làm nguyên liệu phối gia vị" },
    "coffee": { product: "Cà phê nhân Robusta sàng 18", spec: "Sàng 18, đánh bóng ướt, độ ẩm tối đa 12,5%, đen vỡ tối đa 2%", packing: "Bao đay 60 kg",
      certs: "Rainforest Alliance", use: "Rang phối espresso" },
    "shrimp": { product: "Tôm thẻ bóc vỏ", spec: "Cỡ 31/40, tươi, bóc vỏ rút chỉ, mạ băng 10%", packing: "IQF, túi 1 kg, 10 túi mỗi thùng",
      certs: "ASC, BAP, HACCP", use: "Cung cấp cho nhà hàng" },
    "pangasius": { product: "Phi lê cá tra cắt tỉa kỹ", spec: "Cỡ 170 đến 220 g, thịt trắng, mạ băng 10%, không xử lý", packing: "IQF, thùng 10 kg",
      certs: "ASC, HACCP", use: "Cung cấp cho nhà hàng và bếp trường học" },
    "coconut": { product: "Cơm dừa nạo sấy hạt mịn", spec: "Hạt mịn, béo tối thiểu 62%, độ ẩm tối đa 3%", packing: "Bao kraft 25 kg",
      certs: "HACCP, Halal, Kosher", use: "Dùng làm nguyên liệu bánh" },
    "honey": { product: "Mật ong hoa keo", spec: "Độ ẩm tối đa 20%, HMF tối đa 40 mg/kg", packing: "Phuy thép 290 kg, đóng gói kín",
      certs: "HACCP, chứng nhận kiểm dư lượng", use: "Đóng chai nhãn riêng" },
    "tea": { product: "Trà xanh OP", spec: "Nguyên lá, cỡ OP, độ ẩm tối đa 7%", packing: "Bao giấy 30 kg",
      certs: "HACCP, hữu cơ EU", use: "Phối trộn và đóng trà túi lọc bán lẻ" },
    "rice": { product: "Gạo Jasmine 5% tấm", spec: "Tấm tối đa 5%, độ ẩm tối đa 14%, vụ mới", packing: "Bao PP 25 kg in logo của chúng tôi",
      certs: "Chứng thư kiểm dịch, HACCP", use: "Bán buôn cho siêu thị" },
    "other": { product: "Tên hàng, kèm loại hoặc cấp hàng", spec: "Kích thước 5 đến 8 cm, độ ẩm tối đa 12%", packing: "Bao 25 kg hoặc thùng 10 kg",
      certs: "HACCP, ISO 22000", use: "Đóng gói bán lẻ cho siêu thị" },
  },
};

/** `family` lấy từ `productFamily` (lib/rfq/category-detect.ts); chưa rõ ngành hàng thì dùng mẫu chung. */
export function rfqExample(family: string | null, locale: Locale): RfqExample {
  const list = EXAMPLES[locale === "vi" ? "vi" : "en"];
  return list[family ?? "other"] ?? list.other;
}

export const REQUIREMENT_COPY = {
  en: {
    title: "Suppliers quote faster with these details. Select one to add it:", done: "Your request covers what suppliers need to quote.",
    spec: "Specification", packing: "Packaging", certs: "Certificates", use: "Intended use", added: "mentioned", add: "Add {item} to your request",
    show: "See an example", hide: "Hide example", exampleTitle: "Example request", product: "Product",
    exampleNote: "For reference only. Write what you need in your own words.",
  },
  vi: {
    title: "Nhà cung cấp báo giá nhanh hơn khi có các mục sau. Bấm để thêm:", done: "Yêu cầu đã đủ thông tin để nhà cung cấp báo giá.",
    spec: "Quy cách", packing: "Đóng gói", certs: "Chứng nhận", use: "Mục đích sử dụng", added: "đã nêu", add: "Thêm {item} vào yêu cầu",
    show: "Xem ví dụ", hide: "Ẩn ví dụ", exampleTitle: "Yêu cầu mẫu", product: "Sản phẩm",
    exampleNote: "Chỉ để tham khảo. Hãy viết theo nhu cầu của bạn.",
  },
} as const;
