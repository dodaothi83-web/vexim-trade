"use client";

import { useEffect, useId, useRef, useState } from "react";

import { COUNTRIES, canonicalCountryName } from "@/lib/countries";

/**
 * Ô chọn nước dùng chung: gõ để tìm trong danh sách lib/countries.ts (tên tiếng Anh). Rời ô thì đổi về
 * tên chuẩn ("usa" thành "United States"); tên không có trong danh sách (thành phố, "EU", tên tiếng Việt)
 * bị trình duyệt chặn gửi với `invalidMessage`. Server kiểm lại bằng canonicalCountryName().
 *
 * Dùng được cả khi form tự quản giá trị (`value` + `onChange`) lẫn form thường (`name` + `defaultValue`).
 */
export function CountryInput({
  id, name, value, defaultValue, onChange, required, className = "input", placeholder = "Search country",
  invalidMessage = "Choose a country from the list.", ariaInvalid, maxLength = 80,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string | null;
  onChange?: (value: string) => void;
  required?: boolean;
  className?: string;
  placeholder?: string;
  invalidMessage?: string;
  ariaInvalid?: boolean;
  maxLength?: number;
}) {
  const listId = `${useId()}-countries`;
  const ref = useRef<HTMLInputElement>(null);
  const controlled = value !== undefined;
  const [own, setOwn] = useState(defaultValue ?? "");
  const current = controlled ? value : own;

  // Giá trị cũ không có trong danh sách (dữ liệu gõ tự do trước đây) cũng bị báo ngay, không đợi rời ô.
  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    input.setCustomValidity(current.trim() && !canonicalCountryName(current) ? invalidMessage : "");
  }, [current, invalidMessage]);

  const set = (next: string) => {
    if (!controlled) setOwn(next);
    onChange?.(next);
  };

  return <>
    <input ref={ref} id={id} name={name} list={listId} autoComplete="country-name" required={required}
      className={className} placeholder={placeholder} maxLength={maxLength} value={current} aria-invalid={ariaInvalid || undefined}
      onChange={(e) => {
        // Chọn một dòng trong gợi ý thì nhận luôn tên chuẩn.
        const exact = COUNTRIES.find((c) => c.name === e.target.value);
        set(exact ? exact.name : e.target.value);
      }}
      onBlur={() => {
        const canonical = canonicalCountryName(current);
        if (canonical && canonical !== current) set(canonical);
      }} />
    <datalist id={listId}>
      {COUNTRIES.map((c) => <option key={c.code} value={c.name} />)}
    </datalist>
  </>;
}
