import type { ManagedStage } from "@/lib/rfq/managed";

/** Chữ người mua thấy trên trang yêu cầu "Nhờ Vexim tìm". Mỗi giai đoạn chỉ nói việc đang thật sự diễn ra. */
type Info = { title: string; body: string };
type Copy = {
  list: string; all: string; kind: string; short: string; progress: string; product: string; requirements: string;
  quantity: string; destination: string; empty: string; review: Info; stages: Record<ManagedStage, Info>;
};

export const managedBuyerCopy: Record<"en" | "vi", Copy> = {
  en: {
    list: "Buying requests", all: "All buying requests", kind: "Vexim finds suppliers for you", short: "Vexim sourcing",
    progress: "Request progress", product: "Product", requirements: "Your requirements", quantity: "Quantity",
    destination: "Destination", empty: "Not given",
    review: { title: "Request under review", body: "Vexim is checking your request. It is not posted publicly." },
    stages: {
      new: { title: "Request received", body: "Vexim contacts you by email to agree on the scope and fee. The search starts after you agree and pay." },
      consulted: { title: "Scope and fee discussed", body: "The search starts after Vexim receives your payment." },
      paid: { title: "Payment received", body: "Vexim is preparing the search." },
      searching: { title: "Finding suppliers", body: "Vexim is contacting and checking suppliers against your requirements." },
      delivered: { title: "Supplier list sent", body: "Vexim has sent you the supplier list by email." },
      closed: { title: "Request closed", body: "This request is read-only. Send a new one if you still need this product." },
    },
  },
  vi: {
    list: "Yêu cầu mua hàng", all: "Tất cả yêu cầu mua hàng", kind: "Vexim tìm nhà cung cấp cho bạn", short: "Nhờ Vexim tìm",
    progress: "Tiến độ yêu cầu", product: "Sản phẩm", requirements: "Yêu cầu của bạn", quantity: "Số lượng",
    destination: "Nơi giao", empty: "Chưa có",
    review: { title: "Đang kiểm tra yêu cầu", body: "Vexim đang kiểm tra yêu cầu. Yêu cầu không được đăng công khai." },
    stages: {
      new: { title: "Đã nhận yêu cầu", body: "Vexim liên hệ qua email để thống nhất phạm vi và mức phí. Việc tìm bắt đầu sau khi bạn đồng ý và thanh toán." },
      consulted: { title: "Đã tư vấn phạm vi và mức phí", body: "Việc tìm bắt đầu sau khi Vexim nhận thanh toán của bạn." },
      paid: { title: "Đã nhận thanh toán", body: "Vexim đang chuẩn bị tìm nhà cung cấp." },
      searching: { title: "Đang tìm nhà cung cấp", body: "Vexim đang liên hệ và đối chiếu nhà cung cấp với yêu cầu của bạn." },
      delivered: { title: "Đã gửi danh sách nhà cung cấp", body: "Vexim đã gửi danh sách nhà cung cấp qua email cho bạn." },
      closed: { title: "Yêu cầu đã đóng", body: "Yêu cầu chỉ còn để xem lại. Nếu vẫn cần hàng, hãy gửi một yêu cầu mới." },
    },
  },
};
