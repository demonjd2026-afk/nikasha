import { ArrowUpIcon, FlaskIcon, GithubLogoIcon, LinkedinLogoIcon, PulseIcon, ScalesIcon, SealCheckIcon, SealQuestionIcon, TrophyIcon, WarningIcon } from "@phosphor-icons/react";
import { useMotionTemplate, useMotionValue, useSpring, motion, useScroll, useMotionValueEvent } from "motion/react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { Link, REPO } from "../App";
import { api } from "../lib/api";
import { scroller, still } from "../lib/motion";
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
            <a href={`${REPO}#results`}>
              <FlaskIcon weight="duotone" aria-hidden="true" />
              Test results
            </a>
          </nav>
          <nav aria-label="Project">
            <h3>Project</h3>
            <a href={REPO}>
              <GithubLogoIcon weight="duotone" aria-hidden="true" />
              Code on GitHub
            </a>
            <a href={`${REPO}#known-limits`}>
              <WarningIcon weight="duotone" aria-hidden="true" />
              Known limits
            </a>
            <a href={`${REPO}/blob/main/LICENSE`}>
              <ScalesIcon weight="duotone" aria-hidden="true" />
              Apache 2.0 licence
            </a>
          </nav>
          <nav aria-label="Maker">
            <h3>Made by</h3>
            <a href={LINKEDIN}>
              <LinkedinLogoIcon weight="duotone" aria-hidden="true" />
              Jayanth Dolai
            </a>
            <span>
              <TrophyIcon weight="duotone" aria-hidden="true" />
              India AI Fest 2027 Hackathon
            </span>
            <Server />
          </nav>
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
