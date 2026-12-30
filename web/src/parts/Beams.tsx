import {
  AppWindowIcon,
  CheckIcon,
  CloudIcon,
  CopyIcon,
  CopySimpleIcon,
  type Icon,
  LockKeyIcon,
  PackageIcon,
  PlugsConnectedIcon,
  ScalesIcon,
  ShoppingBagIcon,
  StorefrontIcon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Link } from "../App";
import { OUT, still } from "../lib/motion";
import { Tabs } from "./Tabs";
import { Card, SectionHead } from "./ui";

const PATHS = [
  "M185 120 H415",
  "M585 120 H815",
  "M500 162 V308",
  "M415 352 H285",
  "M585 352 H715",
];

function Node(p: { x: number; y: number; title: string; sub: string; main?: boolean; icon: Icon }) {
  return (
    <div className="node" data-main={p.main} style={{ left: `${p.x / 10}%`, top: `${p.y / 4.4}%` }}>
      <p.icon weight="duotone" aria-hidden="true" />
      <strong>{p.title}</strong>
      <span>{p.sub}</span>
    </div>
  );
}

export function Beams() {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  return (
    <section className="wrap beams-set">
      <SectionHead
        icon={PlugsConnectedIcon}
        title="One line of code sits in between"
        tag="The provider sees normal requests. With no test question to spot, there is nothing to dodge."
      />
      <Card className="beams">
        <svg viewBox="0 0 1000 440" aria-hidden="true" preserveAspectRatio="none">
          <defs>
            <linearGradient id="beam">
              <stop offset="0" stopColor="#ecc77c" stopOpacity="0" />
              <stop offset=".5" stopColor="#fff1cf" />
              <stop offset="1" stopColor="#ecc77c" stopOpacity="0" />
            </linearGradient>
          </defs>
          {PATHS.map((d, i) => (
            <g key={d}>
              <path d={d} className="wire" />
              {!still && (
                <motion.path
                  d={d}
                  className="pulse"
                  initial={{ pathLength: 0.22, pathOffset: 0, opacity: 0 }}
                  animate={{ pathOffset: [0, 0.8], opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 1.7, repeat: Infinity, repeatDelay: 1.1, delay: i * 0.5, ease: "easeInOut" }}
                />
              )}
            </g>
          ))}
        </svg>
        <Node x={100} y={120} title="Your app" sub="Changes one URL" icon={AppWindowIcon} />
        <Node x={500} y={120} title="Nikasha" sub="Passes it on, keeps a copy" main icon={ScalesIcon} />
        <Node x={900} y={120} title="AI provider" sub="Any OpenAI-style API" icon={CloudIcon} />
        <Node x={500} y={352} title="Signed log" sub="Shows any change" icon={LockKeyIcon} />
        <Node x={200} y={352} title="Trusted copy" sub="Scores each reply" icon={CopySimpleIcon} />
        <Node x={800} y={352} title="Evidence pack" sub="Anyone can check it" icon={PackageIcon} />
      </Card>
      <div className="sides">
        <Tabs
          label="Who you are"
          value={side}
          onPick={setSide}
          tabs={[
            { id: "buy", name: "I buy AI", icon: ShoppingBagIcon },
            { id: "sell", name: "I sell AI", icon: StorefrontIcon },
          ]}
        />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={side}
            className="side"
            initial={still ? false : { opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={still ? undefined : { opacity: 0, x: -30 }}
            transition={{ duration: 0.35, ease: OUT }}
          >
            {side === "buy" ? <Buyer /> : <Seller />}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

const LINE = 'base_url = "http://localhost:8000/v1"';

function Buyer() {
  const [done, setDone] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(LINE).then(
      () => {
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      },
      () => undefined,
    );
  };
  return (
    <>
      <p>Point your app at Nikasha instead of the provider. Your own code stays the same, and so do the answers.</p>
      <div className="code">
        <code>
          <del>base_url = "https://provider.example/v1"</del>
          <ins>{LINE}</ins>
        </code>
        <button onClick={copy}>
          {done ? <CheckIcon weight="bold" aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
          {done ? "Copied" : "Copy"}
        </button>
      </div>
    </>
  );
}

function Seller() {
  return (
    <>
      <p>
        Sign the same log as your customer. If you serve what you promised, you can show it, and nobody
        has to take your word for it. Your signature only means "these are the replies we sent".
      </p>
      <Link to="/verify" className="ghost">
        Check a pack
      </Link>
    </>
  );
}
