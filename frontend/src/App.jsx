import React, { useEffect, useRef, useState } from "react";
import { analyzeStatement } from "./bill.js";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const sample = [{
  number: 1,
  lines: [
    "Example Family Clinic", "Fictional patient statement",
    "Total charges: $1,200.00", "Adjustments: ($450.00)",
    "Insurance payments: $500.00", "Patient payments: $100.00", "Amount due: $150.00",
  ],
}];

function amountText(field) {
  if (field.status === "found") return usd.format(field.cents / 100);
  return field.status === "review" ? "Needs review" : "Not found";
}

function balanceNote(report) {
  if (report.partial) return "Some pages had no readable text. Check the full statement.";
  if (report.isEob) return "This appears to be an explanation of benefits. Check your provider statement for the balance it requests.";
  const balance = report.amounts[0];
  if (balance.status === "missing") return "We couldn’t find a balance label. Open the extracted text below to check how the PDF was read.";
  if (balance.status === "review") return "We found a possible balance line. Check the source before using it.";
  return "This balance may have changed since the statement was issued.";
}

function Evidence({ field }) {
  return <>
    <h3>{field.label}</h3>
    {field.evidence.length === 0 && <p>No matching line was found in the statement.</p>}
    {field.evidence.slice(0, 10).map(item => (
      <div key={`${item.page}-${item.line}`}>
        <p className="eyebrow">Page {item.page} · line {item.line}</p>
        <blockquote>{item.text}</blockquote>
      </div>
    ))}
    {field.evidence.length > 10 && <p>Showing the first 10 matching lines.</p>}
  </>;
}

function Report({ report, kind, onReset }) {
  const heading = useRef(null);
  const [selected, setSelected] = useState(() => report.amounts[0].evidence.length ? "balance" : null);
  const [balance, ...amounts] = report.amounts;
  const active = report.amounts.find(field => field.id === selected);
  useEffect(() => { heading.current.focus(); }, []);

  const toggle = field => setSelected(current => current === field.id ? null : field.id);
  const source = field => (
    <div className="inline-source" id={`source-${field.id}`} hidden={selected !== field.id}>
      {selected === field.id && <Evidence field={field} />}
    </div>
  );

  return <section aria-labelledby="report-title">
    <div className="report-heading">
      <div>
        <p className="eyebrow">{kind}</p>
        <h1 id="report-title" ref={heading} tabIndex={-1}>Statement breakdown</h1>
      </div>
      <div className="report-actions">
        <button type="button" className="secondary" onClick={onReset}>Start over</button>
        <button type="button" className="secondary" onClick={() => window.print()}>Print summary</button>
      </div>
    </div>
    <div className="report">
      <div>
        <section className="balance panel" aria-labelledby="balance-label">
          <h2 id="balance-label">{balance.label}</h2>
          <p id="balance-value">{balance.status === "missing" ? "Needs review" : amountText(balance)}</p>
          <p>{balanceNote(report)}</p>
          {balance.evidence.length > 0 && <>
            <button type="button" className="secondary source-control" aria-expanded={selected === balance.id} aria-controls="source-balance desktop-source" onClick={() => toggle(balance)}>Balance source</button>
            {source(balance)}
          </>}
        </section>
        <section className="panel breakdown" aria-labelledby="amounts-title">
          <h2 id="amounts-title">Charges and payments</h2>
          <ul>
            {amounts.map(field => <li key={field.id}>
              <div className="amount-row">
                <span>{field.label}</span>
                <strong>{amountText(field)}</strong>
                {field.evidence.length > 0 && <button type="button" className="source-control" aria-label={`Source for ${field.label.toLowerCase()}`} aria-expanded={selected === field.id} aria-controls={`source-${field.id} desktop-source`} onClick={() => toggle(field)}>Source</button>}
              </div>
              {field.evidence.length > 0 && source(field)}
            </li>)}
          </ul>
        </section>
        <section className="panel next" aria-labelledby="next-title">
          <h2 id="next-title">What to verify next</h2>
          <ul>
            <li>{balance.status === "found" ? "Confirm that recent payments and adjustments appear on your statement." : "Look for “Amount due” on the provider statement or ask the billing office for the current balance."}</li>
            <li>If insurance processed the claim, compare with the explanation of benefits for the same visit.</li>
          </ul>
        </section>
      </div>
      <aside className="panel evidence" id="desktop-source" aria-labelledby="evidence-title" aria-live="polite">
        <h2 id="evidence-title">Statement excerpt</h2>
        {active ? <Evidence field={active} /> : <p>Choose an amount’s source to see the matching line.</p>}
      </aside>
    </div>
    <details className="panel extracted-text">
      <summary>View extracted statement text</summary>
      {report.pages.map(page => <section key={page.number}>
        <h3>Page {page.number}</h3>
        <pre>{page.lines.join("\n") || "No selectable text found on this page."}</pre>
      </section>)}
    </details>
  </section>;
}

export default function App() {
  const [report, setReport] = useState(null);
  const [kind, setKind] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [statement, setStatement] = useState("");
  const pending = useRef(null);
  const sampleButton = useRef(null);

  function openReport(pages, source) {
    const result = analyzeStatement(pages);
    if (!result.readable) throw new Error("No selectable text was found. Try a text PDF or paste the statement text.");
    setKind(source);
    setError("");
    setStatement("");
    setReport(result);
  }

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setError("");
  }

  async function readFile(event) {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const { readPdf } = await import("./readPdf.js");
      if (controller.signal.aborted) return;
      const pages = await readPdf(file, controller.signal);
      if (!controller.signal.aborted) openReport(pages, "Your PDF");
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(/^(Choose a PDF|This PDF contains|No selectable text)/.test(err.message)
        ? err.message : "This PDF couldn’t be read. Try an unlocked PDF, or paste the statement text.");
      setPasteOpen(true);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  function readText(event) {
    event.preventDefault();
    try {
      openReport([{ number: 1, lines: statement.split(/\r?\n/) }], "Pasted statement");
    } catch {
      setError("Paste statement text that includes labels and dollar amounts.");
    }
  }

  function reset() {
    setReport(null);
    setPasteOpen(false);
    requestAnimationFrame(() => sampleButton.current?.focus());
  }

  return <>
    <header className="top"><div className="wrap mast">
      <a href="/" className="brand"><span aria-hidden="true">+</span> ExplainMyBill</a>
      <a href="#privacy">Privacy</a>
    </div></header>
    <main className="wrap">
      {report ? <Report report={report} kind={kind} onReset={reset} /> : <>
        <section className="intro">
          <div>
            <h1>Understand your medical bill.</h1>
            <p>Find the balance, see how payments and adjustments are listed, and check each amount against the statement.</p>
            <button ref={sampleButton} type="button" className="secondary" disabled={busy} onClick={() => openReport(sample, "Fictional sample")}>Try a sample bill <span aria-hidden="true">→</span></button>
          </div>
          <section className="panel input-panel" aria-labelledby="upload-title">
            <h2 id="upload-title">Read a statement</h2>
            <p>Choose a PDF with selectable text, or paste the statement text below.</p>
            <label className="file-label" htmlFor="bill">Statement PDF</label>
            <input id="bill" type="file" accept=".pdf,application/pdf" disabled={busy} onChange={readFile} aria-describedby="upload-help" />
            <small id="upload-help">PDF up to 10 MB and 25 pages. Your document stays in this browser.</small>
            {busy && <div className="upload-message"><p role="status">Reading your PDF…</p><button type="button" className="secondary" onClick={cancel}>Cancel</button></div>}
            {error && <p className="upload-message" role="alert">{error}</p>}
            <details open={pasteOpen} onToggle={event => setPasteOpen(event.currentTarget.open)}>
              <summary>Paste statement text</summary>
              <form onSubmit={readText}>
                <label htmlFor="statement">Statement text</label>
                <textarea id="statement" rows={6} maxLength={200000} required disabled={busy} value={statement} onChange={event => setStatement(event.target.value)} placeholder={"Total charges: $1,200.00\nAmount due: $150.00"} />
                <button className="primary" type="submit" disabled={busy}>Read statement</button>
              </form>
            </details>
          </section>
        </section>
      </>}
    </main>
    <footer><div className="wrap" id="privacy">
      <strong>Your document stays in your browser.</strong>
      <p>Close or refresh this page to clear the report. Verify the current balance with your provider before paying.</p>
    </div></footer>
  </>;
}
