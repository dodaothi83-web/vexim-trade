import QRCode from "qrcode";

import type { AplusModule } from "@/lib/products/aplus";

/* Các khối dùng chung cho bản in A4 (app/print). Chỉ hiển thị, không có tương tác. */

export function PrintTop({ doc }: { doc: string }) {
  return <div className="pr-top">
    <div className="pr-brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-vexim.png" alt="Vexim Trade" />
      <span>Vexim Trade<small>Verified Vietnam Sourcing</small></span>
    </div>
    <div className="pr-doc"><b>{doc}</b>Verified Vietnam sourcing · veximtrade.com</div>
  </div>;
}

/** Huy hiệu khiên giống thẻ sản phẩm: Verified L1/L2/L3 theo bước cao nhất đã duyệt. */
export function PrintVerified({ steps, suffix }: { steps: number[]; suffix?: string }) {
  const level = steps.length ? `L${Math.max(...steps)}` : null;
  if (!level) return <span className="pr-badge none">No Vexim check completed yet</span>;
  return <span className="pr-badge">
    <svg width="14" height="16" viewBox="0 0 18 20" aria-hidden="true"><path d="M9 1 2 3.6v5.2c0 4.6 3 8.3 7 9.9 4-1.6 7-5.3 7-9.9V3.6L9 1z" fill="#0E7A4E" /><text x="9" y="13.2" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#fff">{level}</text></svg>
    Verified {level}{suffix ? ` · ${suffix}` : ""}
  </span>;
}

export async function PrintQr({ url }: { url: string }) {
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, color: { dark: "#14284D", light: "#0000" } });
  return <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function PrintKv({ rows }: { rows: Array<[string, string]> }) {
  return <table className="pr-table"><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>;
}

function Img({ src, alt }: { src: string; alt?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt ?? ""} />;
}

/**
 * Nội dung A+ trên giấy: cùng thứ tự và cùng chữ với trang web, trình bày lại cho khổ A4. Video không
 * in được nên bỏ. Ảnh đi qua /public-media như trang web (route đó tự kiểm tra quyền công khai).
 */
export function PrintAplus({ modules, title }: { modules: AplusModule[]; title: string }) {
  const url = (path: string) => `/public-media/${path}`;
  return <>
    <div className="pr-eyebrow">{title}</div>
    {modules.map((m) => {
      switch (m.type) {
        case "hero": return <section key={m.id} className="pr-section">
          {(m.eyebrow || m.headline) && <div className="pr-ph">{[m.eyebrow, m.headline].filter(Boolean).join(": ")}</div>}
          <div className="pr-banner"><Img src={url(m.image_path)} alt={m.alt} /></div>
          {m.sub && <p className="pr-note" style={{ fontSize: "8.8pt", marginTop: "3mm" }}>{m.sub}</p>}
        </section>;
        case "steps": return <section key={m.id} className="pr-section"><div className="pr-steps">{m.items.map((item, i) => <div key={i} className="pr-step">
          <div className="pr-aplus-im">{item.image_path && <Img src={url(item.image_path)} alt={item.alt} />}<span className="pr-num">{i + 1}</span></div>
          <div><b>{item.title}</b><p>{item.text}</p></div></div>)}</div></section>;
        case "highlights": return <section key={m.id} className="pr-section"><div className="pr-feats">{m.items.map((item, i) => <div key={i} className="pr-feat"><b>{item.title}</b><p>{item.text}</p></div>)}</div></section>;
        case "packing": return <section key={m.id} className="pr-section pr-flow">{m.title && <h2>{m.title}</h2>}<div className="pr-pack">
          <div className="pr-aplus-im"><Img src={url(m.image_path)} alt={m.alt} /></div>
          <PrintKv rows={m.rows.map((r) => [r.label, r.value])} /></div></section>;
        case "image": return <section key={m.id} className="pr-section pr-single"><div className="pr-aplus-im"><Img src={url(m.image_path)} alt={m.alt} /></div>{m.caption && <p className="pr-note">{m.caption}</p>}</section>;
        case "image_text": return <section key={m.id} className="pr-section"><div className="pr-imtext" style={m.image_side === "right" ? { direction: "rtl" } : undefined}>
          <div className="pr-aplus-im"><Img src={url(m.image_path)} alt={m.alt} /></div>
          <div style={{ direction: "ltr" }}>{m.title && <b style={{ fontSize: "11pt", color: "var(--navy9)" }}>{m.title}</b>}<p className="pr-text" style={{ marginTop: "1.5mm" }}>{m.body}</p></div></div></section>;
        case "gallery": return <section key={m.id} className="pr-section"><div className="pr-gallery">{m.items.map((item, i) => <div key={i}><div className="pr-aplus-im"><Img src={url(item.image_path)} alt={item.alt} /></div>{item.caption && <p className="pr-note">{item.caption}</p>}</div>)}</div></section>;
        case "text": return <section key={m.id} className="pr-section pr-flow">{m.title && <h2>{m.title}</h2>}<p className="pr-text">{m.body}</p></section>;
        case "faq": return <section key={m.id} className="pr-section pr-flow pr-faq"><h2>Questions and answers</h2>{m.items.map((item, i) => <div key={i}><b>{item.q}</b><p>{item.a}</p></div>)}</section>;
        default: return null;
      }
    })}
  </>;
}
