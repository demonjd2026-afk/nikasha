import { ChartLineUpIcon, CodeIcon, FlowArrowIcon, HandPointingIcon, HouseIcon, PulseIcon, SealCheckIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link, REPO } from "../App";
import { OUT, SPRING, scroller, setTheme, toSection } from "../lib/motion";
import { GoldLabel, Magnetic } from "./ui";

const SECTIONS = [
  ["story", "How it works", FlowArrowIcon],
  ["stone", "Try it", HandPointingIcon],
  ["results", "Results", ChartLineUpIcon],
] as const;

export function Header({ path }: { path: string }) {
  const home = path === "/";
  const [hover, setHover] = useState<string | null>(null);
  const [tight, setTight] = useState(false);
  const [open, setOpen] = useState(false);
  const [here, setHere] = useState("");
  const { scrollY, scrollYProgress } = useScroll();
  const ring = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  useMotionValueEvent(scrollY, "change", (y) => setTight(y > 60));

  useEffect(() => {
    setHere("");
    if (!home) return;
    const watch = new IntersectionObserver(
      (all) =>
        all.forEach((e) =>
          setHere((now) => (e.isIntersecting ? e.target.id : now === e.target.id ? "" : now)),
        ),
      { rootMargin: "-45% 0px -50% 0px" },
    );
    document.querySelectorAll("[data-nav]").forEach((el) => watch.observe(el));
    return () => watch.disconnect();
  }, [home]);

  const menu = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    scroller.lenis?.stop();
    document.body.style.overflow = "hidden";
    menu.current?.querySelector<HTMLElement>("a,button")?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", key);
    return () => {
      scroller.lenis?.start();
      document.body.style.overflow = "";
      removeEventListener("keydown", key);
      opener.current?.focus();
    };
  }, [open]);

  const bubble = (id: string) =>
    (hover ?? here) === id && <motion.span className="nav-bubble" layoutId="bubble" transition={SPRING} />;
  const jump = (id: string) => {
    setOpen(false);
    setTimeout(() => toSection(id), 30);
  };

  return (
    <>
      <motion.header
        className="nav"
        data-tight={tight}
        initial={{ y: -90, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 1, ease: OUT, delay: 0.25 }}
      >
        <Link to="/" className="brand">
          <span className="brand-mark">
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="24" r="21.500" className="ring-back" />
              <motion.circle cx="24" cy="24" r="21.500" className="ring" style={{ pathLength: ring }} />
              <g strokeLinecap="round" transform="rotate(-14 24 24)">
                <path d="M14.500 17.500h19" stroke="#ecc77c" strokeWidth="4.500" />
                <path d="M14.500 24.500h13" stroke="#c9a45a" strokeWidth="4" />
                <path d="M14.500 31h6.500" stroke="#8e8aa8" strokeWidth="3.500" />
              </g>
            </svg>
          </span>
          <span className="brand-words">
            Nikasha
            <small>Verify what you pay for</small>
          </span>
        </Link>
        <nav aria-label="Main" onPointerLeave={() => setHover(null)}>
          {home &&
            SECTIONS.map(([id, name]) => (
              <button key={id} onPointerEnter={() => setHover(id)} onClick={() => toSection(id)}>
                {bubble(id)}
                <span>{name}</span>
              </button>
            ))}
          {!home && (
            <Link to="/live" current={path === "/live"} onEnter={() => setHover("/live")}>
              {bubble("/live") || (path === "/live" && !hover && <span className="nav-bubble" />)}
              <span>Live test</span>
            </Link>
          )}
          <Link to="/verify" current={path === "/verify"} onEnter={() => setHover("/verify")}>
            {bubble("/verify") || (path === "/verify" && !hover && <span className="nav-bubble" />)}
            <span>Check a pack</span>
          </Link>
          <a href={REPO} onPointerEnter={() => setHover("code")}>
            {bubble("code")}
            <span>Code</span>
          </a>
        </nav>
        <div className="nav-end">
          <ThemeButton />
          {path !== "/live" && (
            <Magnetic pull={0.18}>
              <Link to="/live" className="gold small">
                <GoldLabel>Run a live test</GoldLabel>
              </Link>
            </Magnetic>
          )}
          <button
            ref={opener}
            className="burger"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <i />
            <i />
          </button>
        </div>
      </motion.header>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={menu}
            className="menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial={{ clipPath: "circle(0% at 92% 5%)" }}
            animate={{ clipPath: "circle(150% at 92% 5%)" }}
            exit={{ clipPath: "circle(0% at 92% 5%)" }}
            transition={{ duration: 0.7, ease: OUT }}
          >
            {home &&
              SECTIONS.map(([id, name, I]) => (
                <button key={id} onClick={() => jump(id)}>
                  <I weight="duotone" aria-hidden="true" />
                  {name}
                </button>
              ))}
            {!home && (
              <Link to="/" onGo={() => setOpen(false)}>
                <HouseIcon weight="duotone" aria-hidden="true" />
                Home
              </Link>
            )}
            <Link to="/live" onGo={() => setOpen(false)}>
              <PulseIcon weight="duotone" aria-hidden="true" />
              Live test
            </Link>
            <Link to="/verify" onGo={() => setOpen(false)}>
              <SealCheckIcon weight="duotone" aria-hidden="true" />
              Check a pack
            </Link>
            <a href={REPO}>
              <CodeIcon weight="duotone" aria-hidden="true" />
              Code
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function ThemeButton() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === "dark");
  return (
    <button
      className="theme"
      aria-label={`Use the ${dark ? "light" : "dark"} theme`}
      onClick={(e) => {
        setTheme(!dark, e.currentTarget.getBoundingClientRect());
        setDark(!dark);
      }}
    >
      <motion.svg viewBox="0 0 24 24" aria-hidden="true" animate={{ rotate: dark ? 0 : 40 }} transition={SPRING}>
        <mask id="moon">
          <rect width="24" height="24" fill="#fff" />
          <motion.circle r="7" cy="8" fill="#000" initial={false} animate={{ cx: dark ? 16 : 30 }} transition={SPRING} />
        </mask>
        <motion.circle
          cx="12"
          cy="12"
          fill="currentColor"
          mask="url(#moon)"
          initial={false}
          animate={{ r: dark ? 8 : 4.6 }}
          transition={SPRING}
        />
        <motion.path
          d="M12 1.500v3M12 19.500v3M1.500 12h3M19.500 12h3M4.600 4.600l2.100 2.100M17.300 17.300l2.100 2.100M4.600 19.400l2.100-2.100M17.300 6.700l2.100-2.100"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          initial={false}
          animate={{ opacity: dark ? 0 : 1, scale: dark ? 0.4 : 1 }}
          style={{ transformOrigin: "12px 12px" }}
        />
      </motion.svg>
    </button>
  );
}
