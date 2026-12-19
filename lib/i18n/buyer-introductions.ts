/**
 * Chữ của phần "Giới thiệu nhà cung cấp" (tài khoản người mua, trang mở từ thư, lời mời sau khi lưu
 * sản phẩm hoặc gửi RFQ). Dùng chung cho component phía trình duyệt và Server Action.
 */
import type { Locale } from "./config";

const en = {
  note: "You choose once or twice a week. Unsubscribe in one click from any email.",
  searchProducts: "Search products",
  productsYouSource: "Products you source",
  howOften: "How often",
  twice: "Twice a week", twiceHint: "New products on Tuesday, market notes on Friday.",
  weekly: "Once a week", weeklyHint: "New products on Tuesday only.",
  doneTitle: "You're set.",
  doneBody: "We'll introduce suppliers of {categories}, {frequency}. Change this anytime in your account.",
  twiceLower: "twice a week", weeklyLower: "once a week",
  browseNow: "Browse now",
  categorySuppliers: "{category} suppliers →",
  unsubscribeHint: "Unsubscribe in one click from any email.",
  sendMe: "Send me supplier introductions",
  notNow: "Not now",
  stopDone: "Done. We won't ask you again.",
  stopAction: "Don't ask me again",
  unsubscribed: "You're unsubscribed. You can turn introductions back on in your account.",
  unsubscribe: "Unsubscribe",
  title: "Supplier introductions",
  intro: "We email checked suppliers that match what you source. Up to twice a week; you choose.",
  save: "Save",
  saving: "Saving…",
  pickOneHint: "Pick at least one product to save.",
  private: "Suppliers never see your name or email.",
  onboardingTitle: "What do you source?",
  onboardingBody: "Pick the products you buy. We'll introduce matching checked suppliers, up to twice a week.",
  skip: "Skip",
  promptDone: "Done. We'll introduce {category} suppliers, up to twice a week.",
  promptRfq: "Get more {category} suppliers?",
  promptSaved: "Want new {category} suppliers by email?",
  promptBody: "We'll introduce matching checked suppliers, up to twice a week.",
  yes: "Yes, send me", no: "No",
  // Trang mở từ thư
  pageTitle: "Supplier introductions",
  expiredTitle: "This link has expired",
  expiredBody: "Sign in to choose the products you source. It takes a few seconds.",
  signIn: "Sign in",
  unsubscribeTitle: "Unsubscribe from supplier introductions?",
  unsubscribeBody: "{email} will stop getting supplier introductions. Quote and account emails continue.",
  stopTitle: "Stop invitations?",
  stopBody: "We won't ask {email} to choose products again. Your account stays as it is.",
  // Kết quả Server Action
  results: {
    failed: "Could not save. Please try again.",
    expiredChoose: "This link has expired. Sign in to choose your products.",
    expired: "This link has expired.",
    expiredSettings: "This link has expired. Sign in to change your settings.",
    signInAgain: "Please sign in again.",
    pickOne: "Pick at least one product.",
    off: "Supplier introductions are off.",
    saved: "Saved. Your choices are updated.",
    promptDone: "Done. We'll introduce matching suppliers, up to twice a week.",
  },
};

type Strings<T> = { [K in keyof T]: T[K] extends string ? string : Strings<T[K]> };
export type BuyerIntroMessages = Strings<typeof en>;

const vi: BuyerIntroMessages = {
  note: "Bạn chọn nhận một hoặc hai lần mỗi tuần. Huỷ nhận bằng một lần bấm trong bất kỳ email nào.",
  searchProducts: "Tìm sản phẩm",
  productsYouSource: "Sản phẩm bạn cần mua",
  howOften: "Tần suất",
  twice: "Hai lần mỗi tuần", twiceHint: "Sản phẩm mới vào thứ Ba, tin thị trường vào thứ Sáu.",
  weekly: "Một lần mỗi tuần", weeklyHint: "Chỉ sản phẩm mới, vào thứ Ba.",
  doneTitle: "Đã xong.",
  doneBody: "Chúng tôi sẽ giới thiệu nhà cung cấp {categories}, {frequency}. Bạn đổi được bất cứ lúc nào trong tài khoản.",
  twiceLower: "hai lần mỗi tuần", weeklyLower: "một lần mỗi tuần",
  browseNow: "Xem ngay",
  categorySuppliers: "Nhà cung cấp {category} →",
  unsubscribeHint: "Huỷ nhận bằng một lần bấm trong bất kỳ email nào.",
  sendMe: "Nhận giới thiệu nhà cung cấp",
  notNow: "Để sau",
  stopDone: "Đã xong. Chúng tôi sẽ không hỏi lại.",
  stopAction: "Không hỏi lại",
  unsubscribed: "Bạn đã huỷ nhận. Có thể bật lại phần giới thiệu trong tài khoản.",
  unsubscribe: "Huỷ nhận",
  title: "Giới thiệu nhà cung cấp",
  intro: "Chúng tôi gửi email giới thiệu nhà cung cấp đã kiểm tra, đúng sản phẩm bạn cần mua. Tối đa hai lần mỗi tuần, bạn tự chọn.",
  save: "Lưu",
  saving: "Đang lưu…",
  pickOneHint: "Chọn ít nhất một sản phẩm để lưu.",
  private: "Nhà cung cấp không thấy tên hay email của bạn.",
  onboardingTitle: "Bạn cần mua sản phẩm gì?",
  onboardingBody: "Chọn sản phẩm bạn mua. Chúng tôi sẽ giới thiệu nhà cung cấp đã kiểm tra phù hợp, tối đa hai lần mỗi tuần.",
  skip: "Bỏ qua",
  promptDone: "Đã xong. Chúng tôi sẽ giới thiệu nhà cung cấp {category}, tối đa hai lần mỗi tuần.",
  promptRfq: "Nhận thêm nhà cung cấp {category}?",
  promptSaved: "Nhận nhà cung cấp {category} mới qua email?",
  promptBody: "Chúng tôi sẽ giới thiệu nhà cung cấp đã kiểm tra phù hợp, tối đa hai lần mỗi tuần.",
  yes: "Có, gửi cho tôi", no: "Không",
  pageTitle: "Giới thiệu nhà cung cấp",
  expiredTitle: "Link này đã hết hạn",
  expiredBody: "Đăng nhập để chọn sản phẩm bạn cần mua. Chỉ mất vài giây.",
  signIn: "Đăng nhập",
  unsubscribeTitle: "Huỷ nhận giới thiệu nhà cung cấp?",
  unsubscribeBody: "{email} sẽ không nhận email giới thiệu nhà cung cấp nữa. Email báo giá và tài khoản vẫn gửi như cũ.",
  stopTitle: "Ngừng nhận lời mời?",
  stopBody: "Chúng tôi sẽ không mời {email} chọn sản phẩm nữa. Tài khoản của bạn giữ nguyên.",
  results: {
    failed: "Chưa lưu được. Vui lòng thử lại.",
    expiredChoose: "Link này đã hết hạn. Đăng nhập để chọn sản phẩm.",
    expired: "Link này đã hết hạn.",
    expiredSettings: "Link này đã hết hạn. Đăng nhập để đổi cài đặt.",
    signInAgain: "Vui lòng đăng nhập lại.",
    pickOne: "Chọn ít nhất một sản phẩm.",
    off: "Đã tắt giới thiệu nhà cung cấp.",
    saved: "Đã lưu. Lựa chọn của bạn đã được cập nhật.",
    promptDone: "Đã xong. Chúng tôi sẽ giới thiệu nhà cung cấp phù hợp, tối đa hai lần mỗi tuần.",
  },
};

export const buyerIntroMessages: Record<Locale, BuyerIntroMessages> = { en, vi };

/** Tên ngành theo ngôn ngữ; thiếu bản tiếng Việt thì dùng tên tiếng Anh. */
export function introCategoryName(category: { name: string; nameVi?: string | null }, locale: Locale): string {
  return locale === "vi" && category.nameVi?.trim() ? category.nameVi : category.name;
}
