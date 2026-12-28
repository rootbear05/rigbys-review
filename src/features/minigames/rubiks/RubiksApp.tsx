// 3D Rubik's Cube in a pixel-art style (three.js rendered at low resolution with hard pixels).
// No notation needed: point at any square and arrows appear on it; click one to slide that square's row
// or column that way. Hovering an arrow lights up the slice that will turn. Drag to look around.
// Timer, move counter, personal bests, undo and "rewind" assistance. Keys U D L R F B (Shift = reverse) still work.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import * as THREE from 'three';
import { TrackballControls } from 'three/examples/jsm/controls/TrackballControls.js';
import type { AppProps } from '@/app/registry';
import { solvedCube, applyMove, isSolved, scramble, invert, colorMap, FACE_TURN, parseMove, moveFor, type Move, type Sticker, type Face, type Vec } from './cube';
import { addMinigameRecord, bestRecord } from '@/database/repos/misc';
import { useDbQuery } from '@/hooks/useDb';
import { play } from '@/services/sound';
import { checkAchievements } from '@/services/rewards';
import { formatMs } from '@/utils';
import { useSettings } from '@/stores/settingsStore';
import './rubiks.css';

type Shade = Face | 'X';
const COLORS: Record<Shade, string> = { U: '#f7f4ea', D: '#f2cf4b', F: '#5ea24f', B: '#4a78c2', R: '#d14b3c', L: '#ee8c37', X: '#2b2233' };
const OUTLINE = '#1b1022';
const FACE_ORDER: Vec[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; // BoxGeometry material order
const TEX = 12; // texels per sticker side

/** a sticker as a tiny pixel tile: dark outline, a light bevel on the top-left, a shadow on the bottom-right */
function stickerTexture(hex: string, lit: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = TEX; c.height = TEX;
  const g = c.getContext('2d')!;
  const base = new THREE.Color(hex);
  if (lit) base.lerp(new THREE.Color('#ffffff'), 0.25);
  const css = (col: THREE.Color) => `#${col.getHexString()}`;
  g.fillStyle = OUTLINE; g.fillRect(0, 0, TEX, TEX);
  g.fillStyle = css(base); g.fillRect(1, 1, TEX - 2, TEX - 2);
  if (hex !== COLORS.X) {
    g.fillStyle = css(base.clone().lerp(new THREE.Color('#ffffff'), 0.45)); g.fillRect(2, 2, TEX - 5, 1); g.fillRect(2, 2, 1, TEX - 5);
    g.fillStyle = css(base.clone().multiplyScalar(0.72)); g.fillRect(2, TEX - 3, TEX - 4, 1); g.fillRect(TEX - 3, 2, 1, TEX - 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** three hard light bands, so faces shade in flat pixel-art steps */
function toonRamp(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
/** a right-pointing pixel arrow; the button rotates it to the turn's direction on screen */
const ARROW = ['...oo...', '...owo..', 'oooowwo.', 'owwwwwwo', 'owwwwwwo', 'oooowwo.', '...owo..', '...oo...'];
function ArrowGlyph() {
  return (
    <svg viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden>
      {ARROW.flatMap((row, y) => [...row].map((ch, x) => (ch === '.' ? null
        : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={ch === 'o' ? OUTLINE : '#fff'} />)))}
    </svg>
  );
}

interface Arrow { move: Move; x: number; y: number; angle: number; dir: string; axis: 0 | 1 | 2; layer: number }
interface Hover { pos: Vec; normal: Vec }
const AXIS_VEC = (k: number) => new THREE.Vector3(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);

export default function RubiksApp(_: AppProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<Sticker[]>(solvedCube());
  const cubiesRef = useRef<THREE.Mesh[]>([]);
  const sceneRef = useRef<{
    scene: THREE.Scene; pivot: THREE.Group; camera: THREE.PerspectiveCamera; render: () => void;
    mats: Record<Shade, THREE.Material>; lit: Record<Shade, THREE.Material>;
  } | null>(null);
  const queueRef = useRef<{ m: Move; record: boolean }[]>([]);
  const animating = useRef(false);
  /** goes up with every scramble and reset: a turn that is still moving then does not count any more */
  const round = useRef(0);
  const hoverRef = useRef<Hover | null>(null);
  const litRef = useRef<{ axis: number; layer: number } | null>(null);
  const [arrows, setArrows] = useState<{ list: Arrow[]; size: number } | null>(null);
  const [history, setHistory] = useState<Move[]>([]);
  const [scrambleSeq, setScrambleSeq] = useState<Move[]>([]);
  const [moves, setMoves] = useState(0);
  const [start, setStart] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [solved, setSolved] = useState(true);
  const [scrambled, setScrambled] = useState(false);
  const [assisted, setAssisted] = useState(false);
  const reduced = useSettings((s) => s.settings.a11y.reducedMotion);
  const best = useDbQuery(() => bestRecord('rubiks', 'time_ms'), [solved]);

  // ---------- three.js scene ----------
  useEffect(() => {
    const el = mountRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
    renderer.setPixelRatio(1);
    renderer.domElement.className = 'rk-canvas';
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(5.4, 4.6, 6.4);
    // free rotation: the view can tumble any way, over the top and underneath, with no fixed "up"
    const controls = new TrackballControls(camera, renderer.domElement);
    controls.noPan = true; controls.rotateSpeed = 3.2; controls.zoomSpeed = 1.2; controls.staticMoving = true;
    controls.minDistance = 6; controls.maxDistance = 14;
    // the light rides with the camera, so whichever side you turn to is lit the same way
    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const dir = new THREE.DirectionalLight(0xffffff, 2.2); dir.position.set(-2, 4, 3); camera.add(dir); scene.add(camera);
    const pivot = new THREE.Group(); scene.add(pivot);

    const ramp = toonRamp();
    const textures: THREE.Texture[] = [ramp];
    const make = (lit: boolean) => Object.fromEntries((Object.keys(COLORS) as Shade[]).map((k) => {
      const map = stickerTexture(COLORS[k], lit); textures.push(map);
      return [k, new THREE.MeshToonMaterial({ map, gradientMap: ramp })];
    })) as unknown as Record<Shade, THREE.Material>;
    const mats = make(false), lit = make(true);

    const geo = new THREE.BoxGeometry(0.98, 0.98, 0.98);
    const cubies: THREE.Mesh[] = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue;
      const m = new THREE.Mesh(geo, FACE_ORDER.map(() => mats.X));
      m.position.set(x, y, z);
      m.userData.home = [x, y, z];
      scene.add(m); cubies.push(m);
    }

    cubiesRef.current = cubies;
    const render = () => renderer.render(scene, camera);
    sceneRef.current = { scene, pivot, camera, render, mats, lit };
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      // render small and let the browser scale it up with hard edges: about 3 screen pixels per art pixel
      const px = Math.max(2, Math.round(Math.min(w, h) / 200));
      renderer.setSize(Math.max(1, Math.ceil(w / px)), Math.max(1, Math.ceil(h / px)), false);
      camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); controls.handleResize(); render();
      refreshArrows();
    };
    const ro = new ResizeObserver(resize); ro.observe(el);
    controls.addEventListener('change', () => { render(); refreshArrows(); });
    paint(); resize();
    // trackball controls need a tick to apply drags
    let raf = requestAnimationFrame(function tick() { controls.update(); raf = requestAnimationFrame(tick); });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); controls.dispose(); renderer.dispose(); geo.dispose();
      [...Object.values(mats), ...Object.values(lit)].forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      el.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** colour every cubie from the model; the hovered sticker and the slice under an arrow are drawn lit */
  function paint() {
    const sc = sceneRef.current;
    if (!sc) return;
    const cmap = colorMap(stateRef.current);
    const hv = hoverRef.current, lt = litRef.current;
    for (const c of cubiesRef.current) {
      const home = c.userData.home as Vec;
      const [x, y, z] = home;
      c.position.set(x, y, z); c.rotation.set(0, 0, 0);
      const inLit = !!lt && home[lt.axis] === lt.layer;
      c.material = FACE_ORDER.map((n) => {
        const col = cmap.get(`${x},${y},${z}|${n.join(',')}`) ?? 'X';
        const isHover = !!hv && hv.pos.join() === home.join() && hv.normal.join() === n.join();
        return (inLit && col !== 'X') || isHover ? sc.lit[col] : sc.mats[col];
      });
    }
    sc.render();
  }

  // ---------- hover arrows ----------
  /** screen position (px inside the cube box) of a world point */
  function toScreen(v: THREE.Vector3) {
    const sc = sceneRef.current!, el = mountRef.current!;
    const p = v.clone().project(sc.camera);
    return { x: (p.x + 1) / 2 * el.clientWidth, y: (1 - p.y) / 2 * el.clientHeight };
  }
  function refreshArrows() {
    const hv = hoverRef.current, sc = sceneRef.current;
    if (!hv || !sc || !mountRef.current) { setArrows(null); return; }
    const n = new THREE.Vector3(...hv.normal);
    const center = new THREE.Vector3(...hv.pos).addScaledVector(n, 0.5);
    // hide the arrows when the hovered sticker turns away from the camera
    if (n.dot(sc.camera.position.clone().sub(center)) <= 0.05) { setArrows(null); return; }
    const c = toScreen(center);
    const list: Arrow[] = [];
    let size = 0;
    const nAxis = hv.normal.findIndex((v) => v !== 0);
    for (const a of [0, 1, 2].filter((k) => k !== nAxis)) {
      for (const s of [1, -1] as const) {
        const d = AXIS_VEC(a).multiplyScalar(s);
        const edge = toScreen(center.clone().addScaledVector(d, 0.5));
        size = Math.max(size, Math.hypot(edge.x - c.x, edge.y - c.y));
        // sliding the sticker along d turns the slice around r = n × d
        const r = n.clone().cross(d);
        const k = ([0, 1, 2] as const).find((i) => Math.abs(r.getComponent(i)) > 0.5)!;
        const sign = r.getComponent(k) > 0 ? 1 : -1;
        const angle = Math.atan2(edge.y - c.y, edge.x - c.x);
        const deg = (angle * 180) / Math.PI;
        const dirName = deg > -45 && deg <= 45 ? 'right' : deg > 45 && deg <= 135 ? 'down' : deg > -135 && deg <= -45 ? 'up' : 'left';
        list.push({ move: moveFor(k, hv.pos[k], sign), x: c.x + (edge.x - c.x) * 0.9, y: c.y + (edge.y - c.y) * 0.9, angle, dir: dirName, axis: k, layer: hv.pos[k] });
      }
    }
    setArrows({ list, size });
  }

  function pick(clientX: number, clientY: number): Hover | null {
    const sc = sceneRef.current, el = mountRef.current;
    if (!sc || !el) return null;
    const r = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, sc.camera);
    const hit = ray.intersectObjects(cubiesRef.current, false)[0];
    if (!hit || hit.face?.materialIndex === undefined) return null;
    const pos = hit.object.userData.home as Vec;
    const normal = FACE_ORDER[hit.face.materialIndex];
    const ax = normal.findIndex((v) => v !== 0);
    if (pos[ax] !== normal[ax]) return null; // an inner face
    return { pos: [...pos] as Vec, normal };
  }
  const switchTimer = useRef<number | null>(null);
  const shownAt = useRef(0); // when the arrows last moved: the tap that shows them must not also press one
  const hideTimer = useRef<number | null>(null);
  function setHover(h: Hover | null) {
    const same = (a: Hover | null, b: Hover | null) => (a && b ? a.pos.join() === b.pos.join() && a.normal.join() === b.normal.join() : a === b);
    if (same(h, hoverRef.current)) return;
    hoverRef.current = h; litRef.current = null; shownAt.current = Date.now();
    paint(); refreshArrows();
  }
  const clearTimers = () => {
    if (switchTimer.current) { clearTimeout(switchTimer.current); switchTimer.current = null; }
    if (hideTimer.current) { clearTimeout(hideTimer.current); hideTimer.current = null; }
  };
  const dragging = useRef(false);
  const onMove = (e: RPointerEvent) => {
    if (dragging.current || e.pointerType === 'touch') return;
    if ((e.target as HTMLElement).closest('.rk-arrow')) { clearTimers(); return; }
    const h = pick(e.clientX, e.clientY);
    clearTimers();
    if (!h) { hideTimer.current = window.setTimeout(() => setHover(null), 700); return; }
    // moving across neighbouring squares on the way to an arrow shouldn't steal the arrows straight away
    if (!hoverRef.current) setHover(h);
    else switchTimer.current = window.setTimeout(() => setHover(h), 160);
  };
  const down = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: RPointerEvent) => { if (!(e.target as HTMLElement).closest('.rk-arrow')) down.current = { x: e.clientX, y: e.clientY }; dragging.current = true; };
  const onUp = (e: RPointerEvent) => {
    dragging.current = false;
    const d = down.current; down.current = null;
    // a tap (no drag) picks a square: this is how touch screens get the arrows
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) { clearTimers(); setHover(pick(e.clientX, e.clientY)); }
  };
  const lightSlice = (a: Arrow | null) => {
    litRef.current = a ? { axis: a.axis, layer: a.layer } : null;
    if (!animating.current) paint();
  };

  // ---------- move animation queue ----------
  function runQueue() {
    if (animating.current) return;
    const next = queueRef.current.shift();
    const sc = sceneRef.current;
    if (!next || !sc) return;
    animating.current = true;
    const mine = round.current;
    const { face, turns } = parseMove(next.m);
    const { axis, layer, sign } = FACE_TURN[face];
    const layerCubies = cubiesRef.current.filter((c) => (c.userData.home as number[])[axis] === layer);
    layerCubies.forEach((c) => sc.pivot.attach(c));
    const target = (turns === 3 ? -1 : turns) * sign * (Math.PI / 2);
    const dur = reduced ? 0 : queueRef.current.length > 3 ? 70 : 180;
    const t0 = performance.now();
    const axisVec = AXIS_VEC(axis);
    const step = (t: number) => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1;
      // stepped easing: the turn moves in a few chunky frames, like a sprite animation
      const e = dur ? Math.round((1 - Math.pow(1 - k, 3)) * 6) / 6 : 1;
      sc.pivot.quaternion.setFromAxisAngle(axisVec, target * e);
      sc.render();
      if (k < 1) { requestAnimationFrame(step); return; }
      layerCubies.forEach((c) => sc.scene.attach(c));
      sc.pivot.quaternion.identity();
      if (mine !== round.current) { paint(); animating.current = false; runQueue(); return; }
      stateRef.current = applyMove(stateRef.current, next.m);
      paint();
      animating.current = false;
      if (next.record) onMoveDone(next.m);
      runQueue();
    };
    requestAnimationFrame(step);
  }

  function enqueue(ms: Move[], record = true) {
    queueRef.current.push(...ms.map((m) => ({ m, record })));
    runQueue();
  }

  function onMoveDone(m: Move) {
    play('click');
    setHistory((h) => [...h, m]);
    setMoves((n) => n + 1);
    setStart((s) => s ?? Date.now());
    setSolved(isSolved(stateRef.current));
  }

  // record a finished solve
  useEffect(() => {
    if (solved && scrambled && start && moves > 0) {
      const ms = Date.now() - start;
      setNow(Date.now());
      play('levelup');
      if (!assisted) addMinigameRecord('rubiks', 'time_ms', ms, { moves });
      addMinigameRecord('rubiks', 'moves', moves, { assisted });
      try { checkAchievements(); } catch { /* */ }
      setScrambled(false);
    }
  }, [solved]); // eslint-disable-line

  useEffect(() => { if (!start || solved) return; const t = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(t); }, [start, solved]);
  useEffect(() => () => clearTimers(), []);

  // keyboard: U D L R F B, Shift = reverse, Ctrl+Z = undo
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      const k = e.key.toUpperCase();
      if ('UDLRFB'.includes(k) && k.length === 1) { e.preventDefault(); enqueue([(k + (e.shiftKey ? "'" : '')) as Move]); }
    };
    el.addEventListener('keydown', h);
    return () => el.removeEventListener('keydown', h);
  });

  const doScramble = () => {
    round.current++;
    queueRef.current = [];
    stateRef.current = solvedCube();
    const s = scramble(22);
    for (const m of s) stateRef.current = applyMove(stateRef.current, m);
    paint();
    setScrambleSeq(s); setHistory([]); setMoves(0); setStart(null); setSolved(false); setScrambled(true); setAssisted(false); setNow(0);
  };
  const reset = () => { round.current++; queueRef.current = []; stateRef.current = solvedCube(); paint(); setHistory([]); setScrambleSeq([]); setMoves(0); setStart(null); setSolved(true); setScrambled(false); };
  const undo = () => {
    const h = history;
    if (!h.length || animating.current) return;
    const last = h[h.length - 1];
    setAssisted(true);
    queueRef.current.push({ m: invert(last), record: false });
    setHistory(h.slice(0, -1)); setMoves((n) => n + 1);
    runQueue();
    setTimeout(() => setSolved(isSolved(stateRef.current)), 400);
  };
  const rewind = () => {
    // assistance: replays every move (yours, then the scramble) backwards, showing the way home
    const all = [...scrambleSeq, ...history];
    if (!all.length) return;
    setAssisted(true);
    queueRef.current = [];
    enqueue([...all].reverse().map(invert), true);
    setScrambleSeq([]); setHistory([]);
  };

  const touch = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;
  const elapsed = start ? now - start : 0;
  const btnSize = arrows ? Math.round(Math.max(26, Math.min(46, arrows.size * 0.95))) : 0;

  return (
    <div ref={boxRef} className="rk-app" tabIndex={0} aria-label="Rubik's cube. Point at a square and click an arrow to turn its row or column. Keys U D L R F B also turn faces, Shift reverses, Ctrl+Z undoes.">
      <div className="rk-bar">
        <button className="btn primary" onClick={doScramble}>Scramble</button>
        <button className="btn" onClick={undo} disabled={!history.length}>Undo</button>
        <button className="btn" onClick={rewind} disabled={!scrambled && !history.length} title="Assistance: replays all moves backwards to the solved state (not counted as a record)">Rewind to solved</button>
        <button className="btn ghost" onClick={reset}>Reset</button>
        <span className="grow" />
        <span className="lcd" style={{ fontSize: '1.5rem' }}>{formatMs(Math.max(0, elapsed))}</span>
        <span className="hud small">Moves {moves}</span>
        {best !== null && <span className="hud small">Best {formatMs(best)}</span>}
      </div>
      <div className="rk-stage" onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch' && !dragging.current) { clearTimers(); hideTimer.current = window.setTimeout(() => setHover(null), 400); } }}>
        <div ref={mountRef} className="rk-mount" />
        {arrows && (
          <div className="rk-arrows">
            {arrows.list.map((a) => (
              <button key={`${a.move}-${a.dir}`} className="rk-arrow" aria-label={`Turn this ${a.dir === 'left' || a.dir === 'right' ? 'row' : 'column'} ${a.dir}`}
                title={`Turn ${a.dir}`}
                style={{ left: a.x, top: a.y, width: btnSize, height: btnSize, '--rot': `${a.angle}rad` } as CSSProperties}
                onPointerEnter={() => { clearTimers(); lightSlice(a); }} onPointerLeave={() => lightSlice(null)}
                onFocus={() => lightSlice(a)} onBlur={() => lightSlice(null)}
                onClick={() => { if (Date.now() - shownAt.current > 250) enqueue([a.move]); }}>
                <ArrowGlyph />
              </button>
            ))}
          </div>
        )}
        {solved && moves > 0 && <div className="feedback ok rk-note"><strong className="pixel">Solved!</strong> {formatMs(elapsed)} · {moves} moves{assisted ? ' (assisted)' : ''}</div>}
        {!scrambled && moves === 0 && <div className="hint-bubble rk-note">Press Scramble to start. Drag to look around.</div>}
      </div>
      <div className="rk-help">
        <span className="rk-help-icon" aria-hidden>
<ArrowGlyph />
        </span>
        <span>{touch
          ? 'Tap any square: arrows appear on it. Tap an arrow to slide that square’s row or column that way. Drag to look around.'
          : 'Point at any square: arrows appear on it. Click an arrow to slide that square’s row or column that way. The slice that will move lights up first.'}</span>
      </div>
    </div>
  );
}
