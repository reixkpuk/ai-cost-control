import { useEffect, useState } from "react";
import { COMPANY } from "../../src/engine/masterdata";
import { LAST_ACTUAL } from "../../src/engine/period";
import { tagCoverage } from "../../src/engine/figures";
import { getModel } from "./model";
import { monthLabel, share } from "./format";
import { useTheme, type ThemeChoice } from "./theme";
import { Summary } from "./pages/Summary";
import { Spend } from "./pages/Spend";
import { Units } from "./pages/Units";
import { Agents } from "./pages/Agents";
import { Savings } from "./pages/Savings";
import { Investments } from "./pages/Investments";
import { Method } from "./pages/Method";

const PAGES = [
  { id: "summary", label: "Summary" },
  { id: "spend", label: "Spend tracking" },
  { id: "units", label: "Unit economics" },
  { id: "agents", label: "Agents vs developers" },
  { id: "savings", label: "Savings" },
  { id: "investments", label: "Investment cases" },
  { id: "method", label: "Accounting and method" },
] as const;
type Page = (typeof PAGES)[number]["id"];

const pageFromHash = (current: Page = "summary"): Page => {
  const id = location.hash.replace(/^#\/?/, "");
  return (PAGES.find((p) => p.id === id)?.id ?? (location.hash.startsWith("#/") || !location.hash ? "summary" : current)) as Page;
};

export function App() {
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState<Page>(() => pageFromHash());
  const [theme, choice, setChoice] = useTheme();

  useEffect(() => {
    const t = setTimeout(() => {
      getModel();
      setReady(true);
    }, 30);
    const onHash = () => setPage((p) => pageFromHash(p));
    window.addEventListener("hashchange", onHash);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  const go = (p: Page) => {
    location.hash = `#${p}`;
    setPage(p);
    window.scrollTo(0, 0);
  };

  return (
    <>
      <a className="skip" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById("content")?.focus(); }}>Skip to content</a>
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          <div>
            <h1 className="brand-name">{COMPANY.name} · AI Cost Control</h1>
            <div className="brand-sub">For CFO, CIO and engineering leadership</div>
          </div>
          <span className="badge imagined" title="Every number on this site is generated. Example Inc and its vendors are not real.">Imagined data</span>
        </div>
        <div className="controls">
          <a className="back" href="https://reixkpuk.github.io/">← Back to portfolio</a>
          <select aria-label="Theme" value={choice} onChange={(e) => setChoice(e.target.value as ThemeChoice)}>
            <option value="system">System theme</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
        <nav className="tabs" aria-label="Pages">
          {PAGES.map((p) => (
            <a key={p.id} href={`#${p.id}`} className={page === p.id ? "on" : ""} aria-current={page === p.id ? "page" : undefined} onClick={(e) => { e.preventDefault(); go(p.id); }}>
              {p.label}
            </a>
          ))}
        </nav>
      </header>

      {ready ? <TrustStamp /> : null}

      <main id="content" tabIndex={-1}>
        {!ready ? (
          <div className="loading" role="status">
            <div className="spinner" aria-hidden="true" />
            <p>Building the model in your browser…</p>
          </div>
        ) : page === "summary" ? <Summary theme={theme} go={(p) => go(p as Page)} />
          : page === "spend" ? <Spend theme={theme} />
          : page === "units" ? <Units theme={theme} />
          : page === "agents" ? <Agents theme={theme} />
          : page === "savings" ? <Savings theme={theme} />
          : page === "investments" ? <Investments theme={theme} />
          : <Method theme={theme} />}
      </main>

      <footer className="foot">
        <p>
          Portfolio project. All data is imagined: {COMPANY.name}, its vendors ("Model vendor A" and so on) and every price are invented.
          Source: <a href="https://github.com/reixkpuk/ai-cost-control">github.com/reixkpuk/ai-cost-control</a>.
        </p>
      </footer>
    </>
  );
}

function TrustStamp() {
  const m = getModel();
  const passed = m.controls.filter((c) => c.passed).length;
  return (
    <section className="stamp" aria-label="Data status">
      <span><span className="dot ok" aria-hidden="true" />Actuals closed to <strong>{monthLabel(LAST_ACTUAL)}</strong>; forecast to <strong>Dec 2027</strong></span>
      <span><span className="dot ok" aria-hidden="true" />Spend tagged to a use case: <strong>{share(tagCoverage(m, LAST_ACTUAL))}</strong> in {monthLabel(LAST_ACTUAL)}</span>
      <span><span className={`dot ${passed === m.controls.length ? "ok" : "bad"}`} aria-hidden="true" />Control checks: <strong>{passed} of {m.controls.length}</strong> tie to the cent</span>
    </section>
  );
}
