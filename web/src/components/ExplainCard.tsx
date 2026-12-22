import { useMemo, useRef, useState, type FormEvent } from "react";
import { checkExplanation, explainFacts, preparedExplanation, type Explanation, type Fact } from "../../../src/engine/explain";
import { getModel } from "../model";

const KEY = "ai-cost-control.claude-key";
/** The visitor's API key lives in this browser tab only and is sent only to the Claude API. */
const sessionKey = {
  get: () => sessionStorage.getItem(KEY) ?? "",
  set: (k: string) => sessionStorage.setItem(KEY, k),
  clear: () => sessionStorage.removeItem(KEY),
};

/**
 * "Explain this result": the year's spend and net benefit in plain English. Demo mode prepares it from the engine's
 * facts; live mode asks Claude with the visitor's key. Either way every number is checked against the facts before
 * it is shown, and each point lists the facts behind it.
 */
export function ExplainCard() {
  const facts = useMemo(() => explainFacts(getModel()), []);
  const byId = useMemo(() => new Map(facts.map((f) => [f.id, f])), [facts]);
  const [key, setKey] = useState(() => sessionKey.get());
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<"demo" | "live">(key ? "live" : "demo");
  const [result, setResult] = useState<{ explanation: Explanation; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const out = useRef<HTMLDivElement>(null);

  const saveKey = (e: FormEvent) => {
    e.preventDefault();
    const k = draft.trim();
    if (!k) return;
    sessionKey.set(k);
    setKey(k);
    setDraft("");
    setMode("live");
  };
  const removeKey = () => {
    sessionKey.clear();
    setKey("");
    setMode("demo");
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      if (mode === "live") {
        // The Claude SDK loads only when someone asks, so the first page stays light.
        const { explainWithClaude, ExplainError } = await import("../../../src/ai/explain");
        try {
          setResult(await explainWithClaude(facts, { apiKey: key }));
        } catch (e) {
          setError(e instanceof ExplainError ? e.message : "Something went wrong. Try again.");
          return;
        }
      } else {
        setResult({ explanation: preparedExplanation(facts), source: "prepared from the engine's figures, no AI" });
      }
      setTimeout(() => out.current?.focus(), 0);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const ties = result ? checkExplanation(result.explanation, facts).length === 0 : false;

  return (
    <section className="card explain" aria-labelledby="explain-h">
      <header className="card-head">
        <div>
          <h3 id="explain-h">Explain this result, FY2026</h3>
          <p className="muted">
            Why spend differs from budget and whether AI pays back, in plain English. The engine calculates every number; the explanation only
            puts them into words, and each number is checked against the engine before it is shown.
          </p>
        </div>
        <div className="card-actions">
          {key && (
            <select aria-label="Who writes the explanation" value={mode} onChange={(e) => setMode(e.target.value as "demo" | "live")}>
              <option value="live">Claude (your key)</option>
              <option value="demo">Prepared (no AI)</option>
            </select>
          )}
          <button type="button" className="primary" onClick={run} disabled={busy}>{busy ? "Explaining…" : result ? "Explain again" : "Explain this result"}</button>
        </div>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {result && (
        <div ref={out} tabIndex={-1} className="explain-out">
          <p className="explain-headline">{result.explanation.headline.text}</p>
          <ul className="explain-points">
            {result.explanation.points.map((p, i) => (
              <li key={i}>
                {p.text}
                <span className="explain-src small muted">
                  Source: {p.fact_ids.map((id) => byId.get(id)).filter((f): f is Fact => !!f && !["year", "next_year", "cutoff", "price_month"].includes(f.id)).map((f) => `${f.label} ${f.value}`).join("; ")}
                </span>
              </li>
            ))}
          </ul>
          {result.explanation.caveat && <p className="muted small">{result.explanation.caveat}</p>}
          <p className="small muted">
            <span className={`dot ${ties ? "ok" : "bad"}`} aria-hidden="true" />
            {ties ? "Every number ties to the engine." : "Some numbers do not tie to the engine."} Written by: {result.source}.
          </p>
        </div>
      )}
      <details className="explain-key small">
        <summary>{key ? "Claude API key saved in this tab" : "Have Claude write it (your own API key)"}</summary>
        {key ? (
          <p>The key stays in this browser tab and is sent only to the Claude API. <button type="button" className="linkish" onClick={removeKey}>Remove key</button></p>
        ) : (
          <form onSubmit={saveKey}>
            <label htmlFor="claude-key">Claude API key</label>
            <div className="explain-key-row">
              <input id="claude-key" type="password" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <button type="submit" className="ghost" disabled={!draft.trim()}>Use key</button>
            </div>
            <p className="muted">Kept in this browser tab only and sent only to the Claude API, which bills your account. Without a key, the explanation is prepared from the engine's figures.</p>
          </form>
        )}
      </details>
    </section>
  );
}
