"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type DirtySection = "product" | "source" | "price" | "translation";

export type ProductEditTab = "info" | "media" | "spec" | "trade" | "english";

/** Neo cũ (#product-media…) vẫn dùng được: mở đúng tab chứa mục đó. */
const TAB_BY_HASH: Record<string, ProductEditTab> = {
  "#product-media": "media",
  "#product-aplus": "media",
  "#product-certificates": "media",
  "#product-translation": "english",
};

type ProductEditWorkspaceValue = {
  dirty: boolean;
  sourceDirty: boolean;
  translationDirty: boolean;
  setSectionDirty: (section: DirtySection, dirty: boolean) => void;
  tab: ProductEditTab;
  setTab: (tab: ProductEditTab) => void;
  /** Bản dịch nằm ngoài form hồ sơ nhưng dùng chung nút Lưu và Hoàn tác. */
  registerTranslation: (handlers: TranslationHandlers | null) => void;
  saveTranslation: () => Promise<boolean>;
  resetTranslation: () => void;
};

type TranslationHandlers = { save: () => Promise<boolean>; reset: () => void };

const ProductEditWorkspaceContext = createContext<ProductEditWorkspaceValue>({
  dirty: false,
  sourceDirty: false,
  translationDirty: false,
  setSectionDirty: () => undefined,
  tab: "info",
  setTab: () => undefined,
  registerTranslation: () => undefined,
  saveTranslation: async () => true,
  resetTranslation: () => undefined,
});

/**
 * Trạng thái chưa lưu dùng chung cho form, bản dịch và quyết định duyệt.
 * Media vẫn lưu ngay nên không nằm trong dirty state này.
 */
export function ProductEditWorkspace({ children }: { children: ReactNode }) {
  const [sections, setSections] = useState<Partial<Record<DirtySection, boolean>>>({});
  const setSectionDirty = useCallback((section: DirtySection, dirty: boolean) => {
    setSections((current) => current[section] === dirty ? current : { ...current, [section]: dirty });
  }, []);
  const dirty = Object.values(sections).some(Boolean);
  const sourceDirty = !!sections.source;
  const translationDirty = !!sections.translation;
  const [tab, setTab] = useState<ProductEditTab>("info");
  const translation = useRef<TranslationHandlers | null>(null);
  const registerTranslation = useCallback((handlers: TranslationHandlers | null) => { translation.current = handlers; }, []);
  const saveTranslation = useCallback(async () => translation.current ? translation.current.save() : true, []);
  const resetTranslation = useCallback(() => translation.current?.reset(), []);
  const value = useMemo(() => ({
    dirty, sourceDirty, translationDirty, setSectionDirty, tab, setTab, registerTranslation, saveTranslation, resetTranslation,
  }), [dirty, sourceDirty, translationDirty, setSectionDirty, tab, registerTranslation, saveTranslation, resetTranslation]);

  // Danh sách "còn thiếu" trỏ tới #product-media, #product-translation: mở tab rồi mới cuộn tới.
  useEffect(() => {
    const open = (hash: string) => {
      const next = TAB_BY_HASH[hash];
      if (!next) return;
      setTab(next);
      requestAnimationFrame(() => document.querySelector(hash)?.scrollIntoView({ block: "start" }));
    };
    open(window.location.hash);
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank") return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname) open(url.hash);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Cảnh báo cả khi đóng/tải lại tab và khi đi theo một link nội bộ.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!window.confirm("Bạn có thay đổi chưa lưu. Rời khỏi trang sẽ mất nội dung đang nhập. Vẫn rời?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return <ProductEditWorkspaceContext.Provider value={value}>{children}</ProductEditWorkspaceContext.Provider>;
}

export function useProductEditWorkspace() {
  return useContext(ProductEditWorkspaceContext);
}

/** Nội dung của một tab nằm ngoài form hồ sơ. Luôn giữ trong trang để không mất phần đang nhập khi đổi tab. */
export function ProductEditPanel({ tab, children }: { tab: ProductEditTab; children: ReactNode }) {
  const workspace = useProductEditWorkspace();
  return <div id={`product-panel-${tab}`} role="tabpanel" aria-labelledby={`product-tab-${tab}`}
    hidden={workspace.tab !== tab} className="space-y-5">{children}</div>;
}

/** Đăng ký từng vùng để unmount không giữ lại trạng thái chưa lưu cũ. */
export function useRegisterProductEditDirty(section: DirtySection, dirty: boolean) {
  const { setSectionDirty } = useProductEditWorkspace();
  useEffect(() => {
    setSectionDirty(section, dirty);
    return () => setSectionDirty(section, false);
  }, [section, dirty, setSectionDirty]);
}
