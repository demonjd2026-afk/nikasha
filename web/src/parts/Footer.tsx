import { ArrowUpIcon, FlaskIcon, FlowArrowIcon, LinkedinLogoIcon, PulseIcon, SealCheckIcon, SealQuestionIcon, TrophyIcon, WarningIcon } from "@phosphor-icons/react";
import { useMotionTemplate, useMotionValue, useSpring, motion, useScroll, useMotionValueEvent } from "motion/react";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "../App";
import { api } from "../lib/api";
import { scroller, still, toSection, toSectionSoon } from "../lib/motion";
import { stage } from "../three/stage";
import { GoldLabel, Magnetic, SectionHead } from "./ui";

const LINKEDIN = "https://www.linkedin.com/in/jayanth-dolai-7b115213a/";

export function Footer({ home }: { home: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    stage.end = home ? Math.min(1, v * 1.5) : 0;
  });
  useEffect(() => {
    if (!home) stage.end = 0;
  }, [home]);
  return (
    <footer ref={ref} className="foot" data-home={home}>
      {home && (
        <div className="wrap last-word">
          <SectionHead
            icon={SealQuestionIcon}
            title="Don't take their word for it."
            tag="Swap the model yourself and watch the odds move. It takes about a minute."
          />
          <Magnetic>
            <Link to="/live" className="gold big">
              <GoldLabel>Run a live test</GoldLabel>
            </Link>
          </Magnetic>
        </div>
      )}
      <div className="foot-glass">
        <div className="wrap foot-grid">
          <div className="foot-name">
            <span lang="sa">निकष</span>
            <p>
              Nikaṣa is Sanskrit for touchstone: the dark stone a goldsmith rubs gold on to see
              whether it is real.
            </p>
          </div>
          <nav aria-label="Product">
            <h3>Product</h3>
            <Link to="/live">
              <PulseIcon weight="duotone" aria-hidden="true" />
              Live test
            </Link>
            <Link to="/verify">
              <SealCheckIcon weight="duotone" aria-hidden="true" />
              Check a pack
            </Link>
          </nav>
          <nav aria-label="Learn more">
            <h3>Learn more</h3>
            <Jump id="story" home={home}>
              <FlowArrowIcon weight="duotone" aria-hidden="true" />
              How it works
            </Jump>
            <Jump id="results" home={home}>
              <FlaskIcon weight="duotone" aria-hidden="true" />
              Test results
            </Jump>
            <Jump id="limits" home={home}>
              <WarningIcon weight="duotone" aria-hidden="true" />
              Known limits
            </Jump>
          </nav>
          <div className="people">
            <a href={LINKEDIN} className="person">
              <span className="medal" aria-hidden="true">
                JD
              </span>
              <span>
                <small>Made by</small>
                <strong>Jayanth Dolai</strong>
              </span>
              <LinkedinLogoIcon weight="fill" aria-label="on LinkedIn" />
            </a>
            <div className="person">
              <span className="medal event" aria-hidden="true">
                <TrophyIcon weight="duotone" />
              </span>
              <span>
                <small>Built for</small>
                <strong>India AI Fest 2027 Hackathon</strong>
              </span>
            </div>
            <Server />
          </div>
        </div>
        <Wordmark />
        <div className="wrap foot-end">
          <span>Verify what you pay for.</span>
          <Magnetic>
            <button
              className="up"
              onClick={() =>
                scroller.lenis ? scroller.lenis.scrollTo(0, { duration: 1.6 }) : scrollTo(0, 0)
              }
            >
              <ArrowUpIcon weight="bold" aria-hidden="true" />
              Back to the top
            </button>
          </Magnetic>
        </div>
      </div>
    </footer>
  );
}

function Server() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    api.health().then(() => setOk(true), () => setOk(false));
  }, []);
  return (
    <span className="server" data-ok={ok}>
      {ok === null ? "Checking the server" : ok ? "Server is running" : "Server is not answering"}
    </span>
  );
}

/** The name in dark stone. The pointer rubs gold into it. */
function Wordmark() {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 140, damping: 22 });
  const y = useSpring(my, { stiffness: 140, damping: 22 });
  const mask = useMotionTemplate`radial-gradient(ellipse 24% 85% at ${x}% ${y}%, #000 30%, transparent 100%)`;
  useEffect(() => {
    mx.set(26);
    my.set(45);
  }, [mx, my]);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    mx.set(((e.clientX - r.x) / r.width) * 100);
    my.set(((e.clientY - r.y) / r.height) * 100);
  };
  return (
    <div className="wordmark" aria-hidden="true" onPointerMove={still ? undefined : move}>
      <span>Nikasha</span>
      <motion.span className="wordmark-gold" style={{ maskImage: mask, WebkitMaskImage: mask }}>
        Nikasha
      </motion.span>
    </div>
  );
}

/** Goes to a section of the landing page, opening that page first if needed. */
function Jump({ id, home, children }: { id: string; home: boolean; children: ReactNode }) {
  if (home) return <button onClick={() => toSection(id)}>{children}</button>;
  return (
    <Link to="/" onGo={() => toSectionSoon(id)}>
      {children}
    </Link>
  );
}
