import Lenis from "lenis";
import { animate, AnimatePresence, motion } from "motion/react";
import {
  Component,
  lazy,
  type MouseEvent,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from "react";
import { OUT, scroller, still } from "./lib/motion";
import { Console } from "./pages/Console";
import { Landing } from "./pages/Landing";
import { Verify } from "./pages/Verify";
import { Footer } from "./parts/Footer";
import { Header } from "./parts/Header";
import { stage } from "./three/stage";

const World = lazy(() => import("./three/World"));
export const REPO = "https://github.com/demonjd2026-afk/nikasha";
stage.light = document.documentElement.dataset.theme !== "dark";

const canDraw = (() => {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
})();

export function Link(p: {
  to: string;
  className?: string;
  children: ReactNode;
  current?: boolean;
  onEnter?: () => void;
  onGo?: () => void;
}) {
  const click = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (e.detail > 0) (e.currentTarget as HTMLElement).blur(); // no focus ring after a mouse click
    p.onGo?.();
    if (location.pathname !== p.to) history.pushState(null, "", p.to);
    dispatchEvent(new PopStateEvent("popstate"));
    if (scroller.lenis) scroller.lenis.scrollTo(0, { immediate: true, force: true });
    else scrollTo(0, 0);
  };
  return (
    <a
      href={p.to}
      className={p.className}
      onClick={click}
      onPointerEnter={p.onEnter}
      aria-current={p.current ? "page" : undefined}
    >
      {p.children}
    </a>
  );
}

/** If 3D fails for any reason, the page carries on with a plain background. */
class Safe extends Component<{ children: ReactNode; onFail: () => void }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.bad ? null : this.props.children;
  }
}

const TITLES: Record<string, string> = {
  "/live": "Live test | Nikasha",
  "/verify": "Check a pack | Nikasha",
};

export function App() {
  const [path, setPath] = useState(location.pathname);
  const [ready, setReady] = useState(!canDraw);
  const [drawn, setDrawn] = useState(canDraw);
  const home = !(path in TITLES);
  const tell = useCallback(() => setReady(true), []);

  useEffect(() => {
    const change = () => setPath(location.pathname);
    addEventListener("popstate", change);
    const late = setTimeout(tell, 7000); // never keep a visitor waiting for 3D
    return () => {
      removeEventListener("popstate", change);
      clearTimeout(late);
    };
  }, [tell]);

  useEffect(() => {
    document.title = TITLES[path] ?? "Nikasha: is the AI you pay for the AI you get?";
  }, [path]);

  useEffect(() => {
    if (still) return;
    const lenis = new Lenis({ lerp: 0.11, anchors: true, autoRaf: true });
    scroller.lenis = lenis;
    return () => {
      scroller.lenis = null;
      lenis.destroy();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const run = animate(stage.intro, 1, {
      duration: still ? 0 : 2.4,
      ease: "linear",
      onUpdate: (v) => (stage.intro = v),
    });
    return () => run.stop();
  }, [ready]);

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="world" aria-hidden="true">
        {drawn && (
          <Safe
            onFail={() => {
              setDrawn(false);
              setReady(true);
            }}
          >
            <Suspense fallback={null}>
              <World home={home} ready={tell} />
            </Suspense>
          </Safe>
        )}
      </div>
      <AnimatePresence>{!ready && home && <Loader />}</AnimatePresence>
      <Header path={path} />
      <motion.main
        id="main"
        key={path}
        initial={home || still ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: OUT }}
      >
        {path === "/live" ? <Console /> : path === "/verify" ? <Verify /> : <Landing go={ready} plain={!drawn} />}
      </motion.main>
      <Footer home={home} />
    </>
  );
}

function Loader() {
  return (
    <motion.div
      className="loader"
      role="status"
      aria-label="Loading"
      exit={{ clipPath: "inset(0 0 100% 0)" }}
      initial={{ clipPath: "inset(0 0 0% 0)" }}
      transition={{ duration: still ? 0 : 0.9, ease: [0.76, 0, 0.24, 1] }}
    >
      <div className="loader-stone">
        <motion.i
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 0.92 }}
          exit={{ scaleX: 1 }}
          transition={{ duration: 3.5, ease: OUT }}
        />
      </div>
      <p>Setting the stone</p>
    </motion.div>
  );
}
