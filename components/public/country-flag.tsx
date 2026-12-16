import { countryCode } from "@/lib/public/country";
import { FLAG_SVG } from "@/lib/public/flag-svgs";

/**
 * Cờ nhỏ 18x12 trước tên nước người mua. Chỉ để trang trí (aria-hidden): tên nước luôn có bằng chữ
 * ngay cạnh. Không nhận ra nước thì không vẽ gì. Dùng trong component phía server để bảng cờ
 * không vào gói JavaScript của trình duyệt.
 */
export function CountryFlag({ country, className = "" }: { country: string | null | undefined; className?: string }) {
  const code = countryCode(country);
  const svg = code ? FLAG_SVG[code] : undefined;
  if (!svg) return null;
  return <span aria-hidden="true" data-flag={code}
    className={`inline-block h-3 w-[18px] shrink-0 overflow-hidden rounded-[2px] ring-1 ring-ink-900/10 [&>svg]:block [&>svg]:h-full [&>svg]:w-full ${className}`}
    dangerouslySetInnerHTML={{ __html: svg }} />;
}
