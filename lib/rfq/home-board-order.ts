/**
 * Thứ tự thẻ "Yêu cầu mua hàng mới" trên trang chủ (18/12/2026). Khách và người mua: mới đăng trước.
 * Nhà cung cấp đã đăng nhập: bài thuộc ngành họ theo dõi đứng trước (vẫn mới đăng trước), chỗ còn trống
 * lấp bằng bài mới nhất của ngành khác. Đầu vào đã xếp mới đăng trước; trả vị trí các bài được hiện.
 * Chỉ đổi thứ tự hiển thị cho chính người đó; gói dịch vụ và xác thực không ảnh hưởng.
 */
export function orderHomeBoard(slugs: Array<string | null>, followed: readonly string[], max: number): number[] {
  const all = slugs.map((_, i) => i);
  if (!followed.length) return all.slice(0, max);
  const mine = new Set(followed);
  const first = all.filter((i) => slugs[i] && mine.has(slugs[i]!));
  const rest = all.filter((i) => !(slugs[i] && mine.has(slugs[i]!)));
  return [...first, ...rest].slice(0, max);
}
