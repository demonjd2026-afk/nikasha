import {
  BrainIcon,
  ChatTextIcon,
  HandPointingIcon,
  HourglassMediumIcon,
  type Icon,
  KeyIcon,
  LockOpenIcon,
  PulseIcon,
} from "@phosphor-icons/react";
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform, useVelocity } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { Link } from "../App";
import { OUT, still, toSection } from "../lib/motion";
import { Beams } from "../parts/Beams";
import { Badge } from "../parts/Dash";
import { HeroFeed } from "../parts/HeroFeed";
import { Results } from "../parts/Results";
import { Stone } from "../parts/Stone";
import { Story } from "../parts/Story";
import { restage, stage } from "../three/stage";
import { GoldLabel, Magnetic, Rise, ScrollWords, SectionHead } from "../parts/ui";

const LIMITS: [Icon, string, string][] = [
  [LockOpenIcon, "It needs an open model", "Without a trusted copy to compare with, there is no evidence."],
  [ChatTextIcon, "It scores plain sampled chat", "Requests with temperature 0, top-p, tools or fixed formats are logged but not judged."],
  [BrainIcon, "The tests use a small model", "Larger models are next, and the numbers may change."],
  [KeyIcon, "A pack can't prove who owns a key", "Ask each side whether the key in the pack is theirs."],
];

export function Landing({ go, plain }: { go: boolean; plain: boolean }) {
  const hero = useRef<HTMLElement>(null);
  useLayoutEffect(restage, []);
  const { scrollYProgress } = useScroll({ target: hero, offset: ["start start", "end start"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => (stage.words = v));
  const y = useTransform(scrollYProgress, [0, 1], [0, 160]);
  const fade = useTransform(scrollYProgress, [0, 0.75], [1, 0]);
  const enter = (delay: number) => ({
    initial: still ? (false as const) : { opacity: 0, y: 30 },
    animate: go ? { opacity: 1, y: 0 } : undefined,
    transition: { duration: 1, ease: OUT, delay },
  });
  return (
    <>
      <section ref={hero} className="hero">
        <motion.div className="wrap hero-in" style={still ? undefined : { y, opacity: fade }}>
          <h1>
            <Rise text="Is the AI" go={go} delay={0.15} />
            <Rise text="you pay for" go={go} delay={0.3} />
            <Rise text="the AI you get?" go={go} delay={0.45} />
          </h1>
          <motion.div className="hero-side" {...enter(0.95)}>
            <p>
              Rub gold on a touchstone and the streak shows whether it is real. Nikasha does the same
              for the AI models you rent.
            </p>
            <div className="hero-go">
              <Magnetic>
                <Link to="/live" className="gold big">
                  <GoldLabel>
                    <PulseIcon weight="bold" aria-hidden="true" />
                    Run a live test
                  </GoldLabel>
                </Link>
              </Magnetic>
              <button className="ghost" onClick={() => toSection("stone")}>
                <HandPointingIcon weight="duotone" aria-hidden="true" />
                Rub the stone
              </button>
            </div>
          </motion.div>
          {plain && <img className="hero-plain" src="/art/stone.webp" alt="" />}
          <motion.div className="hero-feed" {...enter(1.35)}>
            <HeroFeed go={go} />
          </motion.div>
        </motion.div>
      </section>

      <section className="wrap words">
        <ScrollWords>
          The replies still look fine. So does the bill. But the model behind them can be swapped for a
          cheaper one, squeezed to half its size, or given hidden instructions, and nobody has to tell
          you.
        </ScrollWords>
      </section>

      <Story />
      <Band />

      <section id="stone" data-nav className="wrap try">
        <SectionHead
          icon={HandPointingIcon}
          title="Your turn. Three of these are fakes."
          tag="Four providers sell you the same model. The bars look alike, so looking won't help. Rub them."
        />
        <Stone />
      </section>

      <Results />
      <Beams />

      <section id="limits" className="wrap limits">
        <SectionHead
          icon={HourglassMediumIcon}
          title="What it can't do yet"
          tag="Better that you hear it from us."
        />
        <ul>
          {LIMITS.map(([I, name, text]) => (
            <li key={name}>
              <Badge icon={I} />
              <div>
                <strong>{name}</strong>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const BAND = ["Swapped", "Compressed", "Slowed down", "Hidden instructions"];

/** Big words that lean with the speed of the scroll. */
function Band() {
  const { scrollY } = useScroll();
  const speed = useSpring(useVelocity(scrollY), { stiffness: 200, damping: 40 });
  const skewX = useTransform(speed, [-2500, 2500], [9, -9]);
  return (
    <div className="band">
      <p className="sr">Models can be swapped, compressed, slowed down or given hidden instructions.</p>
      <motion.div aria-hidden="true" style={still ? undefined : { skewX }}>
        {[0, 1].map((k) => (
          <div key={k} className="band-run">
            {BAND.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
        ))}
      </motion.div>
    </div>
  );
}
