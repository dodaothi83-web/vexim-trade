import { ProductDescription } from "@/components/public/product-description";
import { notFound } from "next/navigation";

import { PrintAplus, PrintKv, PrintQr, PrintTop, PrintVerified } from "@/components/print/print-parts";
import { loadProductSheet } from "@/lib/pdf/product-sheet-data";

export const dynamic = "force-dynamic";

/** Bản in A4 "Product sheet" của một sản phẩm công khai (máy chủ in ra PDF). */
export default async function ProductSheetPrint({ params }: { params: Promise<{ slug: string; productId: string }> }) {
  const { slug, productId } = await params;
  const d = await loadProductSheet(slug, productId);
  if (!d) notFound();
  const [hero, ...thumbs] = d.images;
  const priceBox = d.quantity
    ? <div className="pr-box" style={{ padding: "3mm 4mm" }}>
      <div className="pr-eyebrow" style={{ marginBottom: "1.5mm" }}>Reference price by quantity · {d.quantity.grade} · {d.quantity.incoterm}</div>
      <table className="pr-table pr-tiers"><thead><tr><th>Quantity</th><th>Price</th></tr></thead>
        <tbody>{d.quantity.tiers.map((t, i) => <tr key={i}><td>{t.to ? `${t.from} – ${t.to}` : `${t.from}+`}</td><td>{t.price}</td></tr>)}</tbody></table>
      {d.quantity.updatedAt && <p className="pr-note">Price updated {d.quantity.updatedAt.slice(0, 10)} · MOQ {d.quantity.moq}</p>}
    </div>
    : d.gradeRows.length
      ? <div className="pr-box" style={{ padding: "3mm 4mm" }}>
        <table className="pr-table pr-tiers"><thead><tr><th>Grade</th><th>Reference price</th><th>Incoterm</th><th>MOQ</th></tr></thead>
          <tbody>{d.gradeRows.map((r, i) => <tr key={i}><td>{r.grade}</td><td>{r.price}</td><td>{r.incoterm}</td><td>{r.moq}</td></tr>)}</tbody></table></div>
      : <div className="pr-price"><div><small>Reference price</small><span className="v">{d.price || "On request"}</span></div>{d.price && d.incoterm && <span className="inc">{d.incoterm}</span>}</div>;
  const terms = d.terms.length % 4 ? [...d.terms, ...Array.from({ length: 4 - (d.terms.length % 4) }, () => ["", ""] as [string, string])] : d.terms;

  return <>
    <PrintTop doc="Product sheet" />
    <div className="pr-hero">
      <div>
        <div className="pr-photo">{/* eslint-disable-next-line @next/next/no-img-element */}{hero && <img src={hero} alt={d.name} />}</div>
        {thumbs.length > 0 && <div className="pr-thumbs">{thumbs.map((t) => <div key={t}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={t} alt="" /></div>)}</div>}
      </div>
      <div>
        <div className="pr-eyebrow">Vietnam · {d.categoryName}</div>
        <h1>{d.name}</h1>
        {d.summary && <p className="pr-summary">{d.summary}</p>}
        {priceBox}
        {d.options.length > 0 && <><div className="pr-chips">{d.options.map((o) => <span key={o} className="pr-chip">{o}</span>)}</div>
          <p className="pr-note">Stated by the supplier. Confirm availability, scope and sample costs in your RFQ.</p></>}
      </div>
    </div>
    {d.terms.length > 0 && <section className="pr-section"><h2>Key terms</h2>
      <dl className="pr-terms">{terms.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>}
    <section className="pr-section"><h2>Supplier</h2><div className="pr-supplier">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {d.supplier.logo && <img className="pr-logo" src={d.supplier.logo} alt="" />}
      <div><div className="n">{d.supplier.name}</div>
        <div className="m">{[d.supplier.location === "Not specified" ? "" : d.supplier.location, d.supplier.founded ? `Founded ${d.supplier.founded}` : "", d.supplier.website].filter(Boolean).join(" · ")}</div>
        <div style={{ marginTop: "1.8mm" }}><PrintVerified steps={d.supplier.steps} /></div></div>
      <div className="r">Each Vexim check covers only its own reviewed scope. See the supplier page for details.</div>
    </div></section>
    <div className="pr-cta"><PrintQr url={d.url} /><div><h4>Request a quote on Vexim Trade</h4>
      <p>Scan to open this product, compare offers and send an RFQ to the supplier. Vexim checks are shown with their exact scope.</p>
      <div className="u">{d.url.replace("https://", "")}</div></div></div>
    <p className="pr-note">Product details and reference prices are supplier-provided and reviewed for listing. Confirm current specifications, availability and final terms in your RFQ.</p>

    {/* Có A+ (Premium/Pro): trang riêng cho phần A+. Không có: thông số và mô tả chảy tiếp, không để trống trang. */}
    {d.aplus.length > 0 && <div className="pr-page"><PrintAplus modules={d.aplus} title="Product story · provided by the supplier" /></div>}
    {d.specs.length > 0 && <section className="pr-section pr-flow"><h2>Specifications</h2><div className="pr-box"><PrintKv rows={d.specs} /></div></section>}
    {d.detail && <section className="pr-section pr-flow"><h2>Product description</h2><ProductDescription value={d.detail} className="pr-rich" /></section>}
  </>;
}
