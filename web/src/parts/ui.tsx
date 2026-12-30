/**
 * Small moving parts, written for this site. The ideas behind them are common to
 * libraries such as Magic UI, Motion Primitives and Aceternity UI.
 */
import type { Icon } from "@phosphor-icons/react";
import {
  animate,
  motion,
  useInView,
  useMotionTemplate,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { type ComponentProps, type PointerEvent, type ReactNode, useEffect, useRef } from "react";
import { OUT, still } from "../lib/motion";

/** Leans towards the pointer. */
export function Magnetic({ children, pull = 0.28 }: { children: ReactNode; pull?: number }) {
  const x = useSpring(0, { stiffness: 200, damping: 14 });
  const y = useSpring(0, { stiffness: 200, damping: 14 });
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    if (still || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - r.x - r.width / 2) * pull);
    y.set((e.clientY - r.y - r.height / 2) * pull);
  };
  const leave = () => {
    x.set(0);
    y.set(0);
  };
  return (
    <motion.span className="magnetic" style={{ x, y }} onPointerMove={move} onPointerLeave={leave}>
      {children}
    </motion.span>
  );
}

/** A card with a light that follows the pointer along its face and edge. */
export function Card({ children, className = "", ...rest }: ComponentProps<typeof motion.section>) {
  const mx = useMotionValue(-400);
  const my = useMotionValue(-400);
  const light = useMotionTemplate`${mx}px ${my}px`;
  return (
    <motion.section
      {...rest}
      className={`card ${className}`}
      style={{ "--spot": light, ...rest.style } as never}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set(e.clientX - r.x);
        my.set(e.clientY - r.y);
      }}
    >
      {children}
    </motion.section>
  );
}

/** Words rise out of a mask, one after another. */
export function Rise({ text, go = true, delay = 0 }: { text: string; go?: boolean; delay?: number }) {
  return (
    <span className="rise">
      <span className="sr">{text}</span>
      <span aria-hidden="true">
        {text.split(" ").map((w, i) => (
          <span className="rise-mask" key={i}>
            <motion.span
              initial={still ? false : { y: "115%", rotate: 5 }}
              animate={go ? { y: 0, rotate: 0 } : undefined}
              transition={{ duration: 1.1, ease: OUT, delay: delay + i * 0.065 }}
            >
              {w}
            </motion.span>{" "}
          </span>
        ))}
      </span>
    </span>
  );
}

export function Heading({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  return (
    <h2 ref={ref}>
      <Rise text={children} go={seen} />
    </h2>
  );
}

/** Counts to a value when it comes into view. */
export function Ticker({ value, digits = 0 }: { value: number; digits?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const show = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: digits });
  useEffect(() => {
    if (!seen || still) return;
    const run = animate(0, value, {
      duration: 1.6,
      ease: OUT,
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = show(v);
      },
    });
    return () => run.stop();
  }, [seen, value]);
  return <span ref={ref}>{show(value)}</span>;
}

function Lit({ children, at, from, to }: { children: string; at: MotionValue<number>; from: number; to: number }) {
  const opacity = useTransform(at, [from, to], [0.13, 1]);
  return <motion.span style={still ? undefined : { opacity }}>{children} </motion.span>;
}

/** A paragraph that lights up word by word as it is scrolled. */
export function ScrollWords({ children }: { children: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  const words = children.split(" ");
  return (
    <p ref={ref} className="lit">
      {words.map((w, i) => (
        <Lit key={i} at={scrollYProgress} from={i / words.length} to={(i + 1.5) / words.length}>
          {w}
        </Lit>
      ))}
    </p>
  );
}

/** Liquid gold button. */
export function GoldLabel({ children }: { children: ReactNode }) {
  return (
    <>
      <span className="gold-flow" aria-hidden="true" />
      <span className="gold-text">{children}</span>
    </>
  );
}

/** Section title: icon, title, tagline. */
export function SectionHead({ icon: I, title, tag }: { icon: Icon; title: string; tag: string }) {
  return (
    <header className="set-head">
      <motion.span
        className="set-icon"
        aria-hidden="true"
        initial={still ? false : { scale: 0.5, rotate: -30, opacity: 0 }}
        whileInView={{ scale: 1, rotate: 0, opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.9, ease: OUT }}
      >
        <I weight="duotone" />
      </motion.span>
      <Heading>{title}</Heading>
      <p>{tag}</p>
    </header>
  );
}

/** Page title: icon, title, tagline. */
export function PageHead({ icon: I, title, tag, children }: { icon: Icon; title: string; tag: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <span className="set-icon" aria-hidden="true">
        <I weight="duotone" />
      </span>
      <div>
        <h1>
          <Rise text={title} />
        </h1>
        <p>{tag}</p>
      </div>
      {children}
    </header>
  );
}
