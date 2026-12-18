import "server-only";

import { cache } from "react";
import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import { getSession } from "@/lib/auth/session";
import { ownsDocumentReview } from "./policy";

/**
 * Đọc tài khoản và hồ sơ NCC một lần cho mỗi lượt dựng trang. Khung cổng (layout) và trang
 * bên trong chạy song song trong cùng một request và trước đây mỗi bên tự đọc lại cùng hai dòng
 * này, thành thêm hai lượt gọi Supabase cho mọi lần bấm trong cổng. `cache` của React chỉ sống
 * trong một request: request sau (kể cả ngay sau khi lưu) vẫn đọc dữ liệu mới.
 */
export const readPortalUser = cache((store: DataStore, id: string) => store.getUser(id));
export const readPortalSupplier = cache((store: DataStore, id: string) => store.getSupplier(id));

/** Account identity may exist before the first business profile; never trust form IDs or the signed cookie alone. */
export async function supplierAccountAccess(selectedStore?: DataStore) {
  const session = await getSession();
  if (!session || session.role !== "supplier") return null;
  const store = selectedStore ?? getStore();
  const user = await readPortalUser(store, session.uid);
  if (!user || user.role !== "supplier" || !user.is_active ||
      user.email.trim().toLowerCase() !== session.email.trim().toLowerCase()) return null;
  return { store, user };
}

/** All protected portal actions still require a linked supplier page. */
export async function supplierPortalAccess(selectedStore?: DataStore) {
  const account = await supplierAccountAccess(selectedStore);
  const supplierId = account?.user.supplier_id;
  if (!account || !supplierId) return null;
  const { store, user } = account;
  // Hai lượt đọc độc lập (cùng supplierId) chạy song song thay vì nối đuôi nhau.
  const [supplier, reviews] = await Promise.all([readPortalSupplier(store, supplierId), store.listVerifications(supplierId)]);
  if (!supplier) return null;
  /*
   * Một NCC có thể có nhiều đợt kiểm L1: đợt cũ đã duyệt và đợt mới đang mở.
   * Bản ghi lấy theo thứ tự kho dữ liệu nên có lúc trả về đợt cũ, khiến cổng
   * hiện "Đã duyệt" và không cho tải tệp dù đợt mới vẫn đang mở. Chọn đợt mới
   * nhất trong các đợt còn mở; nếu không có đợt nào mở thì lấy đợt mới nhất.
   */
  const docReviews = reviews
    .filter((v) => ownsDocumentReview(user, v))
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  const review = docReviews.find((v) => v.status === "in_progress" || v.status === "returned")
    ?? docReviews[0]
    ?? null;
  return { store, user, supplier, review, reviews };
}
