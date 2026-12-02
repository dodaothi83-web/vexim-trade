import { notFound } from "next/navigation";

import { PrintKv, PrintQr, PrintTop, PrintVerified } from "@/components/print/print-parts";
import { loadCompanyProfile } from "@/lib/pdf/company-profile-data";

export const dynamic = "force-dynamic";

/** Bản in A4 "Company profile" của một nhà cung cấp công khai (máy chủ in ra PDF). */
export default async function CompanyProfilePrint({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await loadCompanyProfile(slug);
  if (!d) notFound();
  const logo = d.logo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img className="pr-logo" src={d.logo} alt="" />
    : <span className="pr-logo" style={{ display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "16pt", color: "var(--navy)" }}>{d.name.slice(0, 1)}</span>;
  const meta = [d.location, d.type, ...d.facts, d.website].filter(Boolean).join(" · ");
  const checks = <section className="pr-section" style={d.premium ? { marginTop: 0 } : undefined}><h2>Vexim supplier checks</h2>
    <div className="pr-checks">{d.checks.map((c) => <div key={c.title} className={`pr-check ${c.done ? "on" : ""}`}><span className="pr-st">{c.done ? "✓ Checked" : "Not completed"}</span><b>{c.title}</b>{c.text}</div>)}</div>
    <p className="pr-note">Each check covers only the documents or activities reviewed. Confirm product requirements before ordering.</p></section>;

  return <>
    <PrintTop doc="Company profile" />
    {d.premium && d.cover
      ? <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <div className="pr-cover">{d.cover && <img src={d.cover} alt="" />}</div>
        <div className="pr-who">{logo}<div><h1>{d.name}</h1><div className="pr-loc">{meta}</div><div style={{ marginTop: "2mm" }}><PrintVerified steps={d.steps} /></div></div></div>
        {d.stats.length > 0 && <div className="pr-kpis" style={{ gridTemplateColumns: `repeat(${d.stats.length}, 1fr)` }}>{d.stats.map((s) => <div key={s.label}><b>{s.value}</b><span>{s.label}</span></div>)}</div>}
      </>
      : <>
        <div className="pr-plain">{logo}<div><h1>{d.name}</h1><div className="pr-loc">{meta}</div><div className="pr-chips" style={{ marginTop: "2.5mm" }}><PrintVerified steps={d.steps} /></div></div></div>
        {d.stats.length > 0 && <div className="pr-kpis" style={{ gridTemplateColumns: `repeat(${d.stats.length}, 1fr)` }}>{d.stats.map((s) => <div key={s.label}><b>{s.value}</b><span>{s.label}</span></div>)}</div>}
      </>}
    {d.about && <section className="pr-section"><h2>About the company</h2><p className="pr-text">{d.about}</p></section>}
    <section className="pr-section pr-two">
      <div>{d.business.length > 0 && <><h2>Business details</h2><div className="pr-box"><PrintKv rows={d.business} /></div></>}</div>
      <div><h2>Company details</h2><div className="pr-box"><PrintKv rows={d.company} /></div></div>
    </section>
    {!d.premium && checks}

    <div className="pr-page">
      {d.premium && checks}
      {d.products.length > 0 && <section className="pr-section" style={{ marginTop: d.premium ? undefined : 0 }}><h2>Product catalogue ({d.products.length})</h2>
        <div className="pr-grid">{d.products.map((p, i) => <div key={i} className="pr-card">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="pr-card-im">{p.image && <img src={p.image} alt="" />}</div>
          <div className="c"><div className="n">{p.name}</div><div className="p">{p.price || "Price on request"}{p.price && p.incoterm && <small>{p.incoterm}</small>}</div>
            <div className="m">MOQ {p.moq} · Lead time {p.leadTime}</div></div></div>)}</div>
        <p className="pr-note">Reference prices; request a quote for current terms.</p></section>}
      <section className="pr-section pr-two">
        <div>{d.trade.length > 0 && <><h2>Trade overview</h2><div className="pr-box"><PrintKv rows={d.trade} /></div></>}</div>
        <div>
          {d.certificates.length > 0 && <><h2>Certificates on file</h2><div className="pr-box">{d.certificates.map((c) => <div key={c.name + c.valid} className="pr-cert">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c.image && <img src={c.image} alt="" />}<div><b>{c.name}</b><div>{c.valid}</div>{c.issuer && <div>Issuer: {c.issuer}</div>}</div></div>)}
            <p className="pr-note">Copies shared by the supplier. Issuer authentication is a separate check.</p></div></>}
          <div className="pr-cta pr-col-cta"><PrintQr url={d.url} /><div><h4>Request a quote</h4>
            <p>Scan to open this supplier on Vexim Trade, see all products and send an RFQ. Supplier email and phone are not published.</p></div></div>
        </div>
      </section>
      <p className="pr-note">Company information is provided by the supplier unless marked as a Vexim check. Legal name and registered address come from the supplier record held by Vexim; the website is supplier-provided.</p>
    </div>
  </>;
}
