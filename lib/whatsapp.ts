/**
 * Link WhatsApp tới số người mua tự nhập. wa.me cần số quốc tế đủ mã nước, nên số không rõ mã nước
 * trả null thay vì đoán, để nhân viên không nhắn nhầm người. Riêng số nội địa Việt Nam đổi 0 thành 84.
 */
export function whatsappLink(phone: string | null | undefined, country: string | null | undefined, text: string): string | null {
  const first = (phone ?? "").split(/[/,;|]/)[0].replace(/\(0\)/g, "").trim();
  if (/[^\d\s+().-]/.test(first)) return null;
  let digits = first.replace(/\D/g, "");
  if (first.replace(/^\(/, "").startsWith("+")) { /* đã có mã nước */ }
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (/^0\d{9}$/.test(digits) && /^vi[eệ]t\s?nam$/i.test((country ?? "").trim().normalize("NFC"))) digits = `84${digits.slice(1)}`;
  else return null;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
