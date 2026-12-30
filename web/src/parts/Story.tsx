/** The pinned story. The 3D scene behind it reads the same scroll position. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { ArrowsLeftRightIcon, type Icon, LockKeyIcon, MagnifyingGlassIcon, ScalesIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { bank, bars, curve, versions } from "../lib/curves";
import { odds } from "../lib/format";
import { OUT, SPRING, scroller, still } from "../lib/motion";
import { stage } from "../three/stage";

const STEPS: [string, Icon][] = [
  ["Seal", LockKeyIcon],
  ["Compare", ArrowsLeftRightIcon],
  ["Weigh", ScalesIcon],
  ["Explain", MagnifyingGlassIcon],
];
const SALT = "5f1c9a7730be42d1";
const LEVEL = curve(bars.int8.slice(0, 300));

export function Story() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const arrive = useScroll({ target: ref, offset: ["start end", "start start"] }).scrollYProgress;
  const leave = useScroll({ target: ref, offset: ["end end", "end start"] }).scrollYProgress;
  const [step, setStep] = useState(0);
  const [reply, setReply] = useState(0);
  useMotionValueEvent(arrive, "change", (v) => (stage.hero = v));
  useMotionValueEvent(leave, "change", (v) => (stage.gone = v));
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    stage.steps = v;
    setStep(Math.min(3, Math.floor(v * 4)));
    setReply(Math.round(300 * Math.max(0, Math.min(1, (v - 0.52) / 0.36))));
  });
  const jump = (i: number) => {
    const el = ref.current!;
    const top = el.offsetTop + ((i + 0.45) / 4) * (el.offsetHeight - innerHeight);
    if (scroller.lenis) scroller.lenis.scrollTo(top, { duration: 1.2 });
    else scrollTo(0, top);
  };
  return (
    <section ref={ref} id="story" data-nav className="story" aria-label="How it works">
      <div className="story-pin wrap">
        <div className="story-side">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              className="story-step"
              initial={still ? false : { opacity: 0, y: 46, filter: "blur(12px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={still ? undefined : { opacity: 0, y: -34, filter: "blur(10px)" }}
              transition={{ duration: 0.42, ease: OUT }}
            >
              <StepIcon step={step} />
              {step === 0 && <Seal />}
              {step === 1 && <Compare />}
              {step === 2 && <Weigh reply={reply} />}
              {step === 3 && <Explain />}
            </motion.div>
          </AnimatePresence>
          <ol className="story-rail">
            {STEPS.map(([name, I], i) => (
              <li key={name}>
                <button aria-current={i === step ? "step" : undefined} onClick={() => jump(i)}>
                  {i === step && <motion.i layoutId="rail" transition={SPRING} />}
                  <span>
                    <I weight={i === step ? "fill" : "duotone"} aria-hidden="true" />
                    {name}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Seal() {
  const [text, setText] = useState("The capital of Karnataka is Bengaluru.");
  const print = useMemo(() => bytesToHex(sha256(utf8ToBytes(SALT + text))), [text]);
  return (
    <>
      <h2>Seal every reply</h2>
      <p>
        The reply goes straight to your app. A salted fingerprint of it goes into a signed log, never
        the text. Change one letter and see what happens.
      </p>
      <div className="glass">
        <label htmlFor="seal-text">A reply</label>
        <input id="seal-text" value={text} maxLength={80} onChange={(e) => setText(e.target.value)} />
        <output className="print" aria-label="Fingerprint">
          {print.match(/.{8}/g)!.map((part, i) => (
            <motion.span
              key={part + i}
              initial={still ? false : { color: "#ecc77c", y: -5 }}
              animate={{ color: "inherit", y: 0 }}
              transition={{ duration: 0.6, delay: i * 0.025 }}
            >
              {part}
            </motion.span>
          ))}
        </output>
      </div>
    </>
  );
}

const WHO: [string, string][] = [
  ["genuine", "Promised model"],
  ["int8", "8-bit copy"],
  ["int4", "4-bit copy"],
  ["older", "Older model"],
];

function Compare() {
  const rows = useMemo(() => {
    const row = bars.int4[0]!;
    const all = WHO.map(([id, name]) => ({ name, v: row[versions.indexOf(id)]! }));
    const best = Math.max(...all.map((x) => x.v));
    const worst = Math.min(...all.map((x) => x.v));
    return all.map((x) => ({
      name: x.name,
      size: 0.08 + 0.92 * ((x.v - worst) / (best - worst || 1)),
      times: Math.exp(best - x.v),
    }));
  }, []);
  return (
    <>
      <h2>Compare it with the promise</h2>
      <p>
        A trusted copy says how likely that exact reply was. So do copies of common cheats. This is
        one recorded reply. Which one wrote it?
      </p>
      <div className="glass likely">
        {rows.map((r, i) => (
          <div key={r.name} data-best={r.times === 1}>
            <span>{r.name}</span>
            <i>
              <motion.b
                initial={still ? false : { scaleX: 0 }}
                animate={{ scaleX: r.size }}
                transition={{ duration: 0.9, ease: OUT, delay: 0.15 + i * 0.09 }}
              />
            </i>
            <em>{r.times === 1 ? "Best fit" : `${times(r.times)} less likely`}</em>
          </div>
        ))}
      </div>
    </>
  );
}

const times = (v: number) =>
  v >= 1e6
    ? "Over a million times"
    : v >= 10
      ? `${Number(v.toPrecision(2)).toLocaleString("en-US")} times`
      : `${v.toFixed(1)} times`;

function Weigh({ reply }: { reply: number }) {
  const now = reply ? LEVEL.odds[reply - 1]! : 0;
  const caught = LEVEL.caught !== null && reply >= LEVEL.caught;
  const part = Math.max(0, Math.min(1, now / 3));
  return (
    <>
      <h2>Weigh it, reply by reply</h2>
      <p>
        Each reply moves one number. An honest provider has at most a 1 in 1,000 chance of ever
        setting off the alarm, however long you watch, as long as the trusted copy matches.
      </p>
      <div className="glass dial" data-caught={caught}>
        <svg viewBox="0 0 200 112" aria-hidden="true">
          <path d="M14 104a86 86 0 0 1 172 0" />
          <path d="M14 104a86 86 0 0 1 172 0" pathLength={1} style={{ strokeDasharray: `${part} 1` }} />
        </svg>
        <div>
          <strong>{odds(now)}</strong>
          <span>
            {caught
              ? `Alarm at reply ${LEVEL.caught}. This provider served an 8-bit copy.`
              : `${reply} recorded replies. The alarm is at 1,000 to 1.`}
          </span>
        </div>
      </div>
    </>
  );
}

function Explain() {
  return (
    <>
      <h2>Explain, or say "unknown"</h2>
      <p>
        After an alarm it reads up to 200 more replies. A cause is named only if it fits them. Then a
        person decides what to do.
      </p>
      <div className="glass causes">
        {Object.values(bank.suspects).map((name, i) => (
          <motion.span
            key={name}
            data-hit={i === 0}
            initial={still ? false : { opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.15 + i * 0.07, duration: 0.5, ease: OUT }}
          >
            {name}
          </motion.span>
        ))}
        <motion.span initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}>
          Changed, cause unknown
        </motion.span>
      </div>
    </>
  );
}

function StepIcon({ step }: { step: number }) {
  const I = STEPS[step]![1];
  return (
    <span className="set-icon" aria-hidden="true">
      <I weight="duotone" />
    </span>
  );
}
