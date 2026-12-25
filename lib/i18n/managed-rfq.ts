import type { ManagedStage } from "@/lib/rfq/managed";

/** Chữ người mua thấy trên trang yêu cầu "Nhờ Vexim tìm". Mỗi giai đoạn chỉ nói việc đang thật sự diễn ra. */
/** Sàn không thu phí dịch vụ này, nên người mua không thấy bước "Đã nhận tiền"; bước đó chỉ để nhân viên ghi trong CRM. */
export type BuyerManagedStage = Exclude<ManagedStage, "paid">;
export function buyerManagedStage(stage: ManagedStage): BuyerManagedStage {
  return stage === "paid" ? "consulted" : stage;
}

type Info = { title: string; body: string };
type Copy = {
  list: string; all: string; kind: string; short: string; progress: string; product: string; requirements: string;
  quantity: string; destination: string; port: string; empty: string; review: Info; stages: Record<BuyerManagedStage, Info>;
};

export const managedBuyerCopy: Record<"en" | "vi", Copy> = {
  en: {
    list: "Buying requests", all: "All buying requests", kind: "Vexim finds suppliers", short: "Vexim finds suppliers",
    progress: "Request progress", product: "Product", requirements: "Your requirements", quantity: "Quantity",
    destination: "Destination country", port: "Destination port", empty: "Not given",
    review: { title: "Checking your request", body: "Vexim is checking your request. It is not public." },
    stages: {
      new: { title: "Request received", body: "Vexim will contact you on WhatsApp to confirm what you need and the fee." },
      consulted: { title: "Request confirmed", body: "Vexim is getting ready to find suppliers." },
      searching: { title: "Finding suppliers", body: "Vexim is looking for suppliers that fit your request." },
      delivered: { title: "Supplier list sent", body: "Check WhatsApp, then contact the suppliers directly." },
      closed: { title: "Request closed", body: "Still need this product? Send a new request." },
    },
  },
  vi: {
    list: "Yêu cầu mua hàng", all: "Tất cả yêu cầu mua hàng", kind: "Vexim tìm nhà cung cấp", short: "Vexim tìm nhà cung cấp",
    progress: "Tiến độ yêu cầu", product: "Sản phẩm", requirements: "Yêu cầu của bạn", quantity: "Số lượng",
    destination: "Quốc gia nhập khẩu", port: "Cảng đích", empty: "Chưa có",
    review: { title: "Đang kiểm tra yêu cầu", body: "Vexim đang kiểm tra yêu cầu của bạn. Yêu cầu không đăng công khai." },
    stages: {
      new: { title: "Đã nhận yêu cầu", body: "Vexim sẽ liên hệ với bạn qua WhatsApp để xác nhận yêu cầu và báo phí." },
      consulted: { title: "Đã xác nhận yêu cầu", body: "Vexim đang chuẩn bị tìm nhà cung cấp." },
      searching: { title: "Đang tìm nhà cung cấp", body: "Vexim đang tìm nhà cung cấp phù hợp với yêu cầu của bạn." },
      delivered: { title: "Đã gửi danh sách", body: "Xem danh sách trong WhatsApp, rồi liên hệ trực tiếp với nhà cung cấp." },
      closed: { title: "Yêu cầu đã đóng", body: "Bạn vẫn cần hàng? Hãy gửi yêu cầu mới." },
    },
  },
};
