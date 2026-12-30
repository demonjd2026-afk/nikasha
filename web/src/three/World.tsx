/**
 * One canvas behind the whole site. On the landing page the gold bar rubs the
 * stone as the visitor scrolls. Elsewhere only the velvet stays.
 */
import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { backdropFragment, backdropVertex, stoneCommon, stoneTint } from "./shaders";
import { clamp, ease, mix, stage } from "./stage";

type Nodes = Record<"stone" | "bar", THREE.Mesh>;
const useModel = () => (useGLTF("/models/touchstone.glb", false, false) as unknown as { nodes: Nodes }).nodes;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

function Backdrop({ home }: { home: boolean }) {
  const size = useThree((s) => s.size);
  const aim = useMemo(() => new THREE.Vector2(), []);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 20 },
      uLight: { value: stage.light ? 1 : 0 },
      uAlarm: { value: 0 },
      uCalm: { value: 0 },
      uAspect: { value: 1 },
      uPointer: { value: new THREE.Vector2() },
    }),
    [],
  );
  const options = useMemo(
    () => ({
      uniforms,
      vertexShader: backdropVertex,
      fragmentShader: backdropFragment,
      depthTest: false,
      depthWrite: false,
    }),
    [uniforms],
  );
  useFrame((_, dt) => {
    const u = uniforms;
    const k = 1 - Math.exp(-dt * 3);
    if (!still) u.uTime.value += dt * 3;
    u.uLight.value = mix(u.uLight.value, stage.light ? 1 : 0, still ? 1 : Math.min(1, k * 2));
    u.uAspect.value = size.width / size.height;
    u.uPointer.value.lerp(aim.set(stage.x, -stage.y), k * 0.7);
    u.uCalm.value = mix(u.uCalm.value, home ? stage.gone * 0.4 * (1 - stage.end) : 0.6, k);
    if (stage.alarm > 0) stage.alarm = stage.alarm + dt * 0.75 >= 1 ? 0 : stage.alarm + dt * 0.75;
    u.uAlarm.value = still ? 0 : stage.alarm;
  });
  return (
    <mesh frustumCulled={false} renderOrder={-10}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial args={[options]} />
    </mesh>
  );
}

const DUST_VERTEX = `attribute float seed; uniform float uTime; varying float vS;
void main(){ vS=seed; vec3 p=position; p.y=mod(p.y+uTime*(.05+.12*seed)+4.,8.)-4.;
p.x+=sin(uTime*.25+seed*40.)*.35; vec4 m=modelViewMatrix*vec4(p,1.);
gl_PointSize=(6.+22.*seed*seed)/-m.z*2.2; gl_Position=projectionMatrix*m; }`;
const DUST_FRAGMENT = `uniform float uTime,uShow; varying float vS;
void main(){ float a=smoothstep(.5,.0,length(gl_PointCoord-.5));
float tw=.45+.55*sin(uTime*(1.+vS*2.)+vS*90.);
gl_FragColor=vec4(vec3(1.,.55,.14)*1.5,a*a*tw*uShow*.7); }`;

function Dust({ count }: { count: number }) {
  const [place, seed] = useMemo(() => {
    const p = new Float32Array(count * 3);
    const s = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      p.set([(Math.random() - 0.5) * 15, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 7], i * 3);
      s[i] = Math.random();
    }
    return [p, s];
  }, [count]);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uShow: { value: 0 } }), []);
  const options = useMemo(
    () => ({
      uniforms,
      vertexShader: DUST_VERTEX,
      fragmentShader: DUST_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    [uniforms],
  );
  useFrame((_, dt) => {
    if (!still) uniforms.uTime.value += dt;
    uniforms.uShow.value = stage.intro * (1 - stage.gone * 0.7 * (1 - stage.end)) * (stage.light ? 0.6 : 1);
  });
  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[place, 3]} />
        <bufferAttribute attach="attributes-seed" args={[seed, 1]} />
      </bufferGeometry>
      <shaderMaterial args={[options]} />
    </points>
  );
}

function Bar({ mesh }: { mesh: THREE.Mesh }) {
  return (
    <mesh geometry={mesh.geometry} position={mesh.position} scale={mesh.scale} quaternion={mesh.quaternion}>
      <meshStandardMaterial color="#ffc65a" metalness={1} roughness={0.22} envMapIntensity={2.1} />
    </mesh>
  );
}

/** Scene poses: hero, seal, compare, weigh, explain. */
type Pose = [x: number, y: number, z: number, rx: number, ry: number, rz: number, size: number];
const WIDE: Pose[] = [
  [2.5, -1.78, 0.2, 0.62, -0.46, 0.1, 0.78],
  [2.4, -0.1, 0.3, 0.95, -0.5, 0.16, 0.7],
  [2.45, -0.05, 0.3, 1.12, -0.16, 0.05, 0.68],
  [2.4, -0.05, 0.4, 1.05, 0.22, -0.06, 0.7],
  [2.35, 0, 0.3, 0.86, 0.5, -0.14, 0.67],
];
const TALL: Pose[] = [
  [0.1, -1.5, -1.2, 0.8, -0.3, 0.1, 0.42],
  [0, 2.0, -1, 0.95, -0.35, 0.1, 0.38],
  [0, 2.0, -1, 1.1, -0.12, 0.04, 0.38],
  [0, 2.0, -1, 1.05, 0.15, -0.04, 0.38],
  [0, 2.0, -1, 0.9, 0.35, -0.1, 0.38],
];

function Assay() {
  const nodes = useModel();
  const group = useRef<THREE.Group>(null);
  const bar = useRef<THREE.Group>(null);
  const tall = useThree((s) => s.size.width < 900);
  const shape = useThree((s) => s.size.width / s.size.height);
  const [stone, uniforms] = useMemo(() => {
    nodes.stone.updateMatrix(); // quantised models keep their true size in the node
    const u = { uGold: { value: 0 }, uFake: { value: 0 }, uUnpack: { value: nodes.stone.matrix.clone() } };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.52, envMapIntensity: 0.26 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSpot;\nuniform mat4 uUnpack;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot=(uUnpack*vec4(position,1.)).xyz;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${stoneCommon}`)
        .replace("#include <map_fragment>", `#include <map_fragment>\n${stoneTint}`)
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor+.16*noise(vSpot.xz*24.),.3,gMetal);",
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,1.,gMetal);",
        );
    };
    return [m, u] as const;
  }, [nodes]);

  const pose = useRef<number[] | null>(null);
  const spin = useRef(0);
  const clock = useRef(0);
  useFrame((_, raw) => {
    const g = group.current;
    const b = bar.current;
    if (!g || !b) return;
    const dt = Math.min(raw, 0.05);
    const k = still ? 1 : 1 - Math.exp(-dt * 6);
    clock.current += dt;
    const poses = tall ? TALL : WIDE;
    const s = stage.steps;
    const at = clamp(s > 0 ? 1 + clamp(s * 4 - 0.5, 0, 3) : ease(stage.hero), 0, 4);
    const i = Math.min(3, Math.floor(at));
    const t = ease(at - i);
    const goal = poses[i]!.map((v, j) => mix(v, poses[i + 1]![j]!, t));
    const n = (pose.current = (pose.current ?? goal).map((v, j) => mix(v, goal[j]!, k)));
    const float = still ? 0 : Math.sin(clock.current / 1.7) * 0.05;
    const rise = (1 - ease(stage.intro)) * -2.6;
    // Wider windows see more of the scene, so keep the stone near the right edge.
    const spread = tall ? 1 : clamp(shape / 1.6, 0.85, 1.7);
    g.position.set(n[0]! * spread, n[1]! + float + rise + ease(stage.gone) * 6.5 - ease(stage.words) * (1 - ease(stage.hero)) * 3.4, n[2]!);
    g.rotation.set(n[3]! + stage.y * 0.05, n[4]! + stage.x * 0.09, n[5]!);
    g.scale.setScalar(n[6]!);
    g.visible = stage.gone < 0.99;

    // Hero: a first gold streak. Steps 1 and 2 finish it, then a fake follows.
    const u = uniforms;
    u.uGold.value = mix(u.uGold.value, ease(stage.intro) * 0.5 + ease(s / 0.42) * 0.5, k);
    u.uFake.value = mix(u.uFake.value, ease((s - 0.52) / 0.36), k);
    const swap = ease((s - 0.42) / 0.1);
    const done = ease((s - 0.9) / 0.1);
    const reach = swap < 0.5 ? u.uGold.value : u.uFake.value;
    const hop = Math.sin(Math.PI * swap);
    b.position.x = mix(b.position.x, mix(-3.05, 2.75, reach) + 0.5 - done * 2.4, k);
    b.position.z = mix(b.position.z, mix(-0.62, 0.55, swap), k);
    b.position.y = mix(b.position.y, 0.78 + hop * 1.3 + done * 0.7, k);
    spin.current = mix(spin.current, done, k);
    b.rotation.set(0.05 + spin.current * 0.5, 0.1 + spin.current * 0.4, -0.34);
  });

  return (
    <group ref={group}>
      <mesh
        geometry={nodes.stone.geometry}
        material={stone}
        position={nodes.stone.position}
        scale={nodes.stone.scale}
        quaternion={nodes.stone.quaternion}
      />
      <group ref={bar} position={[0, 0.8, -0.6]} scale={0.74}>
        <Bar mesh={nodes.bar} />
      </group>
    </group>
  );
}

/** The bar on its own, turning slowly over the footer. */
function Finale() {
  const nodes = useModel();
  const ref = useRef<THREE.Group>(null);
  const clock = useRef(0);
  const tall = useThree((s) => s.size.width < 900);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    if (!still) clock.current += dt;
    const e = ease(stage.end);
    g.visible = e > 0.01;
    g.position.set(tall ? 0 : 2.45, mix(-5, tall ? 2.15 : 0.95, e), 0);
    g.rotation.set(0.8 + stage.y * 0.15, Math.sin(clock.current * 0.5) * 0.6, -0.16 + stage.x * 0.12);
    g.scale.setScalar((tall ? 0.62 : 1.1) * mix(0.7, 1, e));
  });
  return (
    <group ref={ref} visible={false}>
      <Bar mesh={nodes.bar} />
    </group>
  );
}

function Studio() {
  return (
    <Environment resolution={256} frames={1}>
      <color attach="background" args={["#4a3a20"]} />
      <Lightformer intensity={2.6} position={[0, 7, 5]} scale={[12, 5, 1]} color="#ffe9c2" />
      <Lightformer intensity={1.5} position={[5, -1, 6]} scale={[5, 4, 1]} color="#ffdca0" />
      <Lightformer intensity={8} position={[-3, 5, 2]} scale={[7, 2.4, 1]} color="#fff1d6" />
      <Lightformer intensity={4} position={[4, 3, 3]} scale={[1.2, 5, 1]} color="#ffffff" />
      <Lightformer intensity={1.6} position={[-6, 1, -1]} scale={[1.5, 6, 1]} color="#dfe9d8" />
      <Lightformer form="circle" intensity={5} position={[1, 6, -4]} scale={2.4} color="#ffd58a" />
      <Lightformer intensity={0.9} position={[0, -4, 3]} scale={[8, 1, 1]} color="#c9b98a" />
      <Lightformer intensity={3} position={[0, 3, 7]} scale={[9, 2.2, 1]} color="#fff6e6" />
    </Environment>
  );
}

function Ready({ tell }: { tell: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    if (++frames.current === 3) tell();
  });
  return null;
}

export default function World({ home, ready }: { home: boolean; ready: () => void }) {
  useEffect(() => {
    const move = (e: PointerEvent) => {
      stage.x = (e.clientX / innerWidth) * 2 - 1;
      stage.y = (e.clientY / innerHeight) * 2 - 1;
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, []);
  const small = innerWidth < 900;
  return (
    <Canvas
      dpr={[1, small ? 1.25 : 1.5]}
      camera={{ position: [0, 0, 8], fov: 38 }}
      gl={{ antialias: false, powerPreference: "high-performance", stencil: false }}
    >
      <Backdrop home={home} />
      <Suspense fallback={null}>
        <Studio />
        <directionalLight position={[-4, 6, 4]} intensity={1.6} color="#fff0d8" />
        <directionalLight position={[5, 2, -3]} intensity={1.1} color="#9fe6cf" />
        {home && (
          <>
            <Assay />
            <Finale />
            <Dust count={small ? 160 : 420} />
          </>
        )}
        <Ready tell={ready} />
      </Suspense>
      <EffectComposer multisampling={small ? 0 : 4}>
        <Bloom intensity={0.5} luminanceThreshold={1} luminanceSmoothing={0.2} mipmapBlur />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    </Canvas>
  );
}
