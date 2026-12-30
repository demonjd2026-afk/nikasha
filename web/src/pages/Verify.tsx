import { FileArrowUpIcon, SealCheckIcon } from "@phosphor-icons/react";
import { type DragEvent, useState } from "react";
import { PageHead } from "../parts/ui";
import { Checks } from "../parts/Checks";
import { short } from "../lib/format";
import { type Check, type Pack, verify } from "../lib/verify";

const LARGEST = 20_000_000;

export function Verify() {
  const [name, setName] = useState("");
  const [result, setResult] = useState<{ ok: boolean; checks: Check[] } | null>(null);
  const [pack, setPack] = useState<Pack | null>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);

  const read = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    setResult(null);
    setPack(null);
    setName(file.name);
    if (file.size > LARGEST) return setError("This file is over 20 MB. Choose a smaller pack.");
    try {
      const data = JSON.parse(await file.text()) as Pack;
      setResult(verify(data));
      setPack(data);
    } catch {
      setError("This file isn't an evidence pack. Choose the .json file saved from a test.");
    }
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void read(e.dataTransfer.files[0]);
  };
  const keys = result?.ok && pack ? Object.entries(pack.keys) : [];

  return (
    <div className="wrap verify">
      <PageHead
        icon={SealCheckIcon}
        title="Check a pack yourself"
        tag="An evidence pack holds the receipts, signatures and scores behind a verdict. It is checked here in your browser and is never uploaded."
      />
      <label
        className="drop"
        data-over={over}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <input type="file" accept="application/json,.json" onChange={(e) => void read(e.target.files?.[0])} />
        <FileArrowUpIcon weight="duotone" aria-hidden="true" />
        <strong>{name || "Choose a pack or drop it here"}</strong>
        <span>Save one from a live test to try it.</span>
      </label>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      {result && (
        <section className="result" data-ok={result.ok}>
          <h2>{result.ok ? "This pack holds together" : "Don't rely on this pack"}</h2>
          <Checks checks={result.checks} />
          {pack && result.ok && (
            <>
              <p>
                {pack.verdict.alarm_at
                  ? `Verdict: not the promised model (${pack.bank.title}), from reply ${pack.verdict.alarm_at}.`
                  : `Verdict: no sign of a change from ${pack.bank.title} in ${pack.verdict.scored} scored replies.`}{" "}
                {pack.note}
              </p>
              <p>
                The signatures match these keys. Ask each side whether its key is the one below,
                because a pack can't prove who owns a key.
              </p>
              <ul className="keys">
                {keys.map(([who, key]) => (
                  <li key={who}>
                    <strong>{who === "buyer" ? "Buyer" : "Provider"}</strong>
                    <code title={key}>{short(key)}</code>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
