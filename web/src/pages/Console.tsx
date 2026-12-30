import { sha256 } from "@noble/hashes/sha2.js";
import {
  ArrowCounterClockwiseIcon,
  BroadcastIcon,
  ChartLineUpIcon,
  ChatsIcon,
  DownloadSimpleIcon,
  EyeClosedIcon,
  FingerprintIcon,
  FlaskIcon,
  FootprintsIcon,
  GaugeIcon,
  HammerIcon,
  type Icon,
  LightningIcon,
  LockKeyIcon,
  PauseIcon,
  PersonSimpleWalkIcon,
  PlayIcon,
  PulseIcon,
  QuestionIcon,
  ScalesIcon,
  ShieldCheckIcon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type Point, type State } from "../lib/api";
import { odds, short } from "../lib/format";
import { type Check, type Pack, verify } from "../lib/verify";
import { Chart, type Mark } from "../parts/Chart";
import { Checks } from "../parts/Checks";
import { Strip } from "../parts/Strip";
import { Badge, CHOICE_ICONS, Gauge, Kpi } from "../parts/Dash";
import { Tabs } from "../parts/Tabs";
import { Card, GoldLabel, PageHead } from "../parts/ui";
import { OUT, still } from "../lib/motion";
import { stage } from "../three/stage";

const PACE = { Slow: 1, Normal: 4, Fast: 15 } as const;
type Pace = keyof typeof PACE;
const PACES = [
  { id: "Slow", name: "Slow", icon: FootprintsIcon },
  { id: "Normal", name: "Normal", icon: PersonSimpleWalkIcon },
  { id: "Fast", name: "Fast", icon: LightningIcon },
] as const;
const TICK = 220;
const message = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong.");

export function Console() {
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [liveOn, setLiveOn] = useState(false);
  const [source, setSource] = useState<"lab" | "live">("lab");
  const [token, setToken] = useState("");
  const [state, setState] = useState<State | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [served, setServed] = useState("genuine");
  const [share, setShare] = useState(100);
  const [slow, setSlow] = useState(0);
  const [pace, setPace] = useState<Pace>("Normal");
  const [playing, setPlaying] = useState(false);
  const [answer, setAnswer] = useState<{ label: string; ok: boolean } | null>(null);
  const [error, setError] = useState("");
  const options = useRef({ served, share, slow, pace });
  options.current = { served, share, slow, pace };

  const begin = useCallback(async (sealed: boolean, play: boolean) => {
    setPlaying(false);
    setError("");
    setAnswer(null);
    setPoints([]);
    setMarks([]);
    try {
      setState(await api.start(sealed));
      setPlaying(play);
    } catch (e) {
      setError(message(e));
    }
  }, []);

  useEffect(() => {
    api.choices().then((c) => setChoices(c.choices), (e) => setError(message(e)));
    api.health().then((h) => setLiveOn(h.live), () => undefined);
    void begin(false, false);
  }, [begin]);

  // Lab: ask for the next few replies on a steady beat, one request at a time.
  const id = state?.id;
  const session = useRef(id);
  session.current = id;
  useEffect(() => {
    if (source !== "lab" || !playing || !id) return;
    let stop = false;
    let timer = 0;
    const next = async () => {
      const o = options.current;
      try {
        const step = await api.advance(id, {
          replies: PACE[o.pace],
          served: o.served,
          share: o.share / 100,
          slow: o.slow / 100,
        });
        if (session.current !== id) return;
        // The server has counted these replies, so keep them even if paused meanwhile.
        setPoints((p) => [...p, ...step.points].sort((a, b) => a.n - b.n));
        setState((s) => (s && s.replies > step.state.replies ? s : step.state));
        if (stop) return;
        if (step.state.full) return setPlaying(false);
        timer = window.setTimeout(next, TICK);
      } catch (e) {
        if (stop) return;
        setError(message(e));
        setPlaying(false);
      }
    };
    void next();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [source, playing, id]);

  // Live gateway: poll for replies we have not seen.
  const seen = useRef(0);
  const [watching, setWatching] = useState(false);
  useEffect(() => {
    if (source !== "live" || !watching) return;
    let stop = false;
    let timer = 0;
    seen.current = 0;
    setPoints([]);
    const next = async () => {
      try {
        const step = await api.live(token, seen.current);
        if (stop) return;
        seen.current += step.points.length;
        setPoints((p) => [...p, ...step.points]);
        setState(step.state);
        timer = window.setTimeout(next, 1000);
      } catch (e) {
        if (stop) return;
        setError(message(e));
        setWatching(false);
      }
    };
    void next();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [source, watching, token]);

  const mark = (label: string) => {
    if (points.length) {
      const at = points.length;
      setMarks((m) => [...m.filter((x) => x.at !== at), { at, label }]);
    }
  };
  const pick = (key: string) => {
    if (key === served) return;
    setServed(key);
    mark(`You switched to: ${choices[key]}`);
  };
  const reveal = async () => {
    if (!state) return;
    setPlaying(false);
    try {
      const a = await api.reveal(state.id);
      const bytes = new Uint8Array(a.salt.match(/../g)!.map((h) => parseInt(h, 16)));
      const text = new TextEncoder().encode(a.served);
      const all = new Uint8Array([...bytes, ...text]);
      const hash = [...sha256(all)].map((b) => b.toString(16).padStart(2, "0")).join("");
      setAnswer({ label: a.label, ok: hash === state.seal });
    } catch (e) {
      setError(message(e));
    }
  };
  const change = (to: "lab" | "live") => {
    if (to === source) return;
    setSource(to);
    setPlaying(false);
    setWatching(false);
    setError("");
    setState(null);
    setPoints([]);
    setMarks([]);
    if (to === "lab") void begin(false, false);
  };

  // One shock wave through the background when the alarm first rings.
  const rang = state?.alarm_at ?? null;
  useEffect(() => {
    if (rang !== null && !still) stage.alarm = 0.01;
  }, [rang]);

  const running = playing || watching;
  const sealed = Boolean(state?.seal);
  const oddsLine = useMemo(() => points.map((p) => p.odds), [points]);
  const slowLine = useMemo(() => points.map((p) => p.slow), [points]);
  const speeds = useMemo(() => points.flatMap((p) => (p.speed === null ? [] : [p.speed])), [points]);
  const slowAt = state?.speed?.slow_at ?? null;
  const [view, setView] = useState<"evidence" | "speed" | "log">("evidence");

  return (
    <div className="wrap console">
      <PageHead
        icon={PulseIcon}
        title="Live test"
        tag={
          source === "lab"
            ? "You play the provider. Swap the model at any moment and see how long it takes to be caught."
            : "Watching the replies that pass through your gateway."
        }
      >
        <div className="page-end">
          <span className="status" data-on={running}>
            {running ? "Receiving replies" : points.length ? "Paused" : "Not started"}
          </span>
          {liveOn && (
            <Tabs
              label="Where replies come from"
              value={source}
              onPick={change}
              tabs={[
                { id: "lab", name: "Recorded lab", icon: FlaskIcon },
                { id: "live", name: "Live gateway", icon: BroadcastIcon },
              ]}
            />
          )}
        </div>
      </PageHead>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}

      <div className="console-grid">
        <aside className="card panel provider" data-lenis-prevent>
          {source === "live" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setError("");
                setWatching(!watching);
              }}
            >
              <h2>Your gateway</h2>
              <label htmlFor="token">Gateway token</label>
              <input
                id="token"
                type="password"
                autoComplete="off"
                value={token}
                disabled={watching}
                onChange={(e) => setToken(e.target.value)}
              />
              <p className="hint">Kept in this tab only and never saved.</p>
              <button className="solid" disabled={!token}>
                {watching ? "Stop watching" : "Watch replies"}
              </button>
            </form>
          ) : (
            <>
              <div className="run">
                <button
                  className="gold small"
                  disabled={!state || state.full || Boolean(answer)}
                  onClick={() => setPlaying(!playing)}
                >
                  <GoldLabel>
                    {playing ? <PauseIcon weight="fill" aria-hidden="true" /> : <PlayIcon weight="fill" aria-hidden="true" />}
                    {playing ? "Pause" : points.length ? "Carry on" : "Start replies"}
                  </GoldLabel>
                </button>
                <button className="ghost" onClick={() => void begin(sealed, false)}>
                  <ArrowCounterClockwiseIcon weight="bold" aria-hidden="true" />
                  Start over
                </button>
              </div>
              <Tabs label="Pace" value={pace} onPick={setPace} tabs={PACES} />
              {sealed ? (
                <div className="sealed">
                  <h2>The provider's choice is sealed</h2>
                  <p>
                    It was drawn before the first reply and fixed by the fingerprint below. Decide
                    what you think, then open it.
                  </p>
                  <code>{short(state!.seal!)}</code>
                  {answer ? (
                    <p className="answer">
                      <strong>{answer.label}</strong>
                      {answer.ok ? "The fingerprint matches." : "The fingerprint does not match."}
                    </p>
                  ) : (
                    <button className="solid" disabled={!points.length} onClick={() => void reveal()}>
                      Open the seal
                    </button>
                  )}
                  <button className="plain" onClick={() => void begin(false, false)}>
                    Go back to choosing myself
                  </button>
                </div>
              ) : (
                <>
                  <fieldset>
                    <legend>What the provider really serves</legend>
                    {Object.entries(choices).map(([key, name]) => (
                      <label key={key} className="pick">
                        <input
                          type="radio"
                          name="served"
                          checked={served === key}
                          onChange={() => pick(key)}
                        />
                        <ChoiceIcon id={key} />
                        <span>{name}</span>
                      </label>
                    ))}
                  </fieldset>
                  <Slider
                    label="Requests affected"
                    value={share}
                    min={5}
                    disabled={served === "genuine"}
                    set={setShare}
                    done={(v) => served !== "genuine" && mark(`${v}% of requests`)}
                  />
                  <Slider
                    label="Slowdown"
                    value={slow}
                    max={60}
                    set={setSlow}
                    done={(v) => mark(v ? `${v}% slower` : "Full speed again")}
                  />
                  <button className="ghost blind" onClick={() => void begin(true, true)}>
                    <EyeClosedIcon weight="duotone" aria-hidden="true" />
                    Test it blind: let a sealed draw decide
                  </button>
                </>
              )}
            </>
          )}
        </aside>

        <div className="results">
          <Verdict state={state} />
          <div className="kpis">
            <Kpi
              icon={ScalesIcon}
              name="Odds against it"
              value={state?.scored ? odds(state.odds) : "–"}
              note="Alarm at 1,000 to 1"
              spark={oddsLine.filter((v) => v !== null).slice(-80)}
              bad={rang !== null}
            />
            <Kpi
              icon={ChatsIcon}
              name="Replies checked"
              value={(state?.scored ?? 0).toLocaleString("en-US")}
              note={
                rang !== null
                  ? `Alarm at reply ${rang}`
                  : state && state.replies > state.scored
                    ? `${state.replies - state.scored} logged but not scored`
                    : "None skipped"
              }
            />
            <Kpi
              icon={GaugeIcon}
              name="Reply speed"
              value={speeds.length ? `${Math.round(middle(speeds.slice(-25)))} tokens/s` : "–"}
              note={
                state?.speed === null
                  ? "Not judged on live traffic"
                  : slowAt
                    ? `Slower since reply ${slowAt}`
                    : "Within the usual range"
              }
              spark={speeds.slice(-80)}
              bad={Boolean(slowAt)}
            />
            <Kpi
              icon={LockKeyIcon}
              name="Signed log"
              value={`${state?.log.checkpoints ?? 0} checkpoints`}
              note={state?.replies ? short(state.log.root) : "One every 25 replies"}
            />
          </div>
          <Card className="deck">
            <Tabs
              label="Details"
              panel="deck-panel"
              value={view}
              onPick={setView}
              tabs={[
                { id: "evidence", name: "Evidence", icon: ChartLineUpIcon, alert: rang !== null },
                { id: "speed", name: "Speed", icon: GaugeIcon, alert: Boolean(slowAt) },
                { id: "log", name: "Signed log", icon: LockKeyIcon },
              ]}
            />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={view}
                id="deck-panel"
                role="tabpanel"
                aria-label={view}
                initial={still ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={still ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.25, ease: OUT }}
              >
                {view === "evidence" && (
                  <>
                    <PanelHead
                      icon={ChartLineUpIcon}
                      title="Odds that this is not the promised model"
                      tag="Each streak is one reply. Gold fits the promise, dull does not."
                    />
                    <Strip steps={points} alarmAt={rang} />
                    <Chart
                      values={oddsLine}
                      limit={3}
                      limitLabel="Alarm: 1,000 to 1"
                      min={-3}
                      max={9}
                      ticks={[
                        [0, "1 to 1"],
                        [3, "1,000"],
                        [6, "1 million"],
                        [9, "1 billion"],
                      ]}
                      marks={marks}
                      hit={rang}
                      describe={(n, v) => `Reply ${n}: ${odds(v)}`}
                      label={`Odds after ${points.length} replies: ${odds(state?.odds ?? 0)}`}
                      height={330}
                    />
                  </>
                )}
                {view === "speed" && (
                  <>
                    <PanelHead
                      icon={GaugeIcon}
                      title="Is it slower than before?"
                      tag={
                        state?.speed === null
                          ? "Speed isn't judged on live traffic yet. It needs past speeds from this provider to compare with."
                          : "Each reply is ranked against past speeds at the same time of day. Speeds here are simulated."
                      }
                    />
                    {state?.speed !== null && (
                      <Chart
                        values={slowLine}
                        limit={6}
                        limitLabel="Alarm"
                        min={0}
                        max={9}
                        ticks={[
                          [0, "Usual"],
                          [3, "Unusual"],
                          [6, "Slower"],
                        ]}
                        marks={marks}
                        hit={slowAt}
                        describe={(n, v) => `Reply ${n}: ${v >= 6 ? "slower" : "within usual range"}`}
                        label="Evidence that the service became slower"
                        height={390}
                      />
                    )}
                  </>
                )}
                {view === "log" && <LogPanel state={state} source={source} token={token} />}
              </motion.div>
            </AnimatePresence>
          </Card>
        </div>
      </div>
    </div>
  );
}

const middle = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;

function PanelHead({ icon, title, tag }: { icon: Icon; title: string; tag: string }) {
  return (
    <header className="panel-head">
      <Badge icon={icon} />
      <div>
        <h2>{title}</h2>
        <p>{tag}</p>
      </div>
    </header>
  );
}

function Slider(p: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  set: (v: number) => void;
  done: (v: number) => void;
}) {
  return (
    <label className="slider" data-off={p.disabled}>
      <span>{p.label}</span>
      <output>{p.value}%</output>
      <input
        type="range"
        aria-label={p.label}
        min={p.min ?? 0}
        max={p.max ?? 100}
        step={5}
        value={p.value}
        disabled={p.disabled}
        onChange={(e) => p.set(Number(e.target.value))}
        onPointerUp={(e) => p.done(Number(e.currentTarget.value))}
        onKeyUp={(e) => e.key.startsWith("Arrow") && p.done(Number(e.currentTarget.value))}
      />
    </label>
  );
}

function Verdict({ state }: { state: State | null }) {
  const n = state?.scored ?? 0;
  const caught = state?.alarm_at ?? null;
  const slow = state?.speed?.slow_at ?? null;
  const kind = caught ? "caught" : slow ? "slow" : n ? "clean" : "idle";
  const title = caught
    ? "This is not the promised model"
    : slow
      ? "No model change, but slower"
      : n
        ? "No sign of a change"
        : "Waiting for the first reply";
  return (
    <section className="verdict" data-kind={kind} aria-live="polite">
      <Gauge value={state?.odds ?? 0} caught={Boolean(caught)} />
      <div className="verdict-words">
        <AnimatePresence mode="wait" initial={false}>
          <motion.h2
            key={title}
            initial={still ? false : { opacity: 0, y: 22, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={still ? undefined : { opacity: 0, y: -16 }}
            transition={{ duration: 0.35, ease: OUT }}
          >
            {title}
          </motion.h2>
        </AnimatePresence>
        <p>
          {caught
            ? `The alarm rang at reply ${caught}. ${slow ? "It is also slower than usual." : ""}`
            : n
              ? `${n} replies checked against ${state!.bank.title}.`
              : `Promised: ${state?.bank.title ?? "Qwen2.5-0.5B-Instruct"}.`}
        </p>
      </div>
      <CausePanel state={state} />
    </section>
  );
}

function CausePanel({ state }: { state: State | null }) {
  const c = state?.cause;
  let title = "What changed?";
  let text = "Nothing to explain so far. This starts after an alarm.";
  if (c?.status === "collecting") {
    text = `Reading more replies before naming anything: ${c.seen} of the first 60.`;
  } else if (c) {
    const sure = c.status === "final" ? "" : " This may change as more replies come in.";
    if (c.suspect) {
      title = state!.bank.suspects[c.suspect] ?? c.suspect;
      text = `This explains the ${c.seen} replies since the alarm.${sure}`;
    } else if ((c.share ?? 1) < 0.8) {
      title = "Only some requests look changed";
      text = `Roughly ${Math.round((c.share ?? 0) * 100)}% of them, by the closest match. That is too few to name the cause safely.${sure}`;
    } else {
      title = "Changed, cause unknown";
      text = `None of the known cheats explains the ${c.seen} replies since the alarm, so none is named.${sure}`;
    }
  }
  return (
    <div className="cause">
      <h3>
        <FingerprintIcon weight="duotone" aria-hidden="true" />
        {title}
      </h3>
      <p>{text}</p>
      {c && <progress max={c.needed} value={c.seen} aria-label="Replies read since the alarm" />}
      {c && <p>A lead for a person to follow up, not proof of intent.</p>}
    </div>
  );
}

function LogPanel({ state, source, token }: { state: State | null; source: string; token: string }) {
  const [checks, setChecks] = useState<{ checks: Check[]; ok: boolean; note: string } | null>(null);
  const [error, setError] = useState("");
  const empty = !state?.replies;
  useEffect(() => setChecks(null), [state?.id]);

  const fetchPack = () => (source === "live" ? api.livePack(token) : api.pack(state!.id));
  const run = async (tamper: boolean) => {
    setError("");
    try {
      const pack: Pack = await fetchPack();
      let note = `Checked ${pack.receipts.length} receipts in this browser.`;
      if (tamper) {
        const i = Math.floor(Math.random() * pack.receipts.length);
        pack.receipts[i]!.reply = "0".repeat(64);
        note = `We changed the reply in receipt ${i + 1}, in this copy only, then checked again.`;
      }
      setChecks({ ...verify(pack), note });
    } catch (e) {
      setError(message(e));
    }
  };
  const save = async () => {
    setError("");
    try {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(await fetchPack())], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "nikasha-evidence-pack.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <div className="log">
      <div className="log-words">
        <PanelHead
          icon={LockKeyIcon}
          title="The signed log"
          tag="Change one receipt and every checkpoint after it stops matching."
        />
        <p>
          {empty
            ? "Every reply will leave a receipt here."
            : `${state!.log.size} receipts, ${state!.log.checkpoints} checkpoints${
                state!.log.signed_by.length ? `, signed by ${state!.log.signed_by.join(" and ")}` : ""
              }.`}
          {source === "lab" && " In this demo we hold both keys."}
        </p>
        {state?.cosign_error && <p className="problem">Buyer only: {state.cosign_error}.</p>}
        {!empty && (
          <p className="root">
            <span>Current fingerprint of the whole log</span>
            <code title={state!.log.root}>{short(state!.log.root)}</code>
          </p>
        )}
        <div className="run">
          <button className="solid" disabled={empty} onClick={() => void run(false)}>
            <ShieldCheckIcon weight="duotone" aria-hidden="true" />
            Check the log
          </button>
          <button className="ghost" disabled={empty} onClick={() => void run(true)}>
            <HammerIcon weight="duotone" aria-hidden="true" />
            Tamper with it
          </button>
          <button className="ghost" disabled={empty} onClick={() => void save()}>
            <DownloadSimpleIcon weight="duotone" aria-hidden="true" />
            Save evidence pack
          </button>
        </div>
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
      </div>
      {checks ? (
        <div>
          <Checks checks={checks.checks} />
          <p className="hint">{checks.note}</p>
        </div>
      ) : (
        <p className="hint log-empty">
          Checking happens in your browser, not on our server, so you don't have to trust us.
        </p>
      )}
    </div>
  );
}

function ChoiceIcon({ id }: { id: string }) {
  const I = CHOICE_ICONS[id] ?? QuestionIcon;
  return <I weight="duotone" aria-hidden="true" />;
}
