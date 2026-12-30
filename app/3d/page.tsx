"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

type Seat = { block: number; row: number; num: number; price: number; pos: THREE.Vector3 };
const price = (b: number) => (b % 3 === 0 ? 15 : b % 2 ? 8 : 5);

export default function Stadium3D() {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ go: (b: number | null) => void } | null>(null);
  const [block, setBlock] = useState<number | null>(null);
  const [seat, setSeat] = useState<Seat | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const router = useRouter();
  // Opened from a shared link there is no earlier page, so Back leads home instead of nowhere.
  const leave = () => (history.length > 1 ? router.back() : router.replace("/"));

  useEffect(() => {
    const el = host.current!;
    let gl: THREE.WebGLRenderer;
    try {
      gl = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setUnsupported(true); // Old phone, or 3D graphics switched off.
      return;
    }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#071d4a");
    const cam = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
    gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(gl.domElement);
    scene.add(new THREE.HemisphereLight("#ffffff", "#223355", 2.5));
    const plane = (w: number, h: number, c: string, y: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ color: c }));
      m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m);
    };
    plane(34, 22, "#ffffff", 0); plane(33.6, 21.6, "#2e8b3d", 0.01);
    plane(0.2, 21.6, "#ffffff", 0.02);

    const seats: Seat[] = [], meshes: THREE.InstancedMesh[] = [], centers: THREE.Vector3[] = [];
    const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7), o = new THREE.Object3D();
    for (let b = 0; b < 12; b++) {
      const a = (b / 12) * Math.PI * 2;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const side = new THREE.Vector3(-out.z, 0, out.x);
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 80);
      for (let i = 0; i < 80; i++) {
        const row = Math.floor(i / 10), num = i % 10, d = 1 + row * 0.050;
        const pos = new THREE.Vector3(out.x * 22 * d, 0, out.z * 16 * d)
          .addScaledVector(out, row * 0.3).addScaledVector(side, (num - 4.5) * 0.8);
        pos.y = 0.6 + row * 0.75;
        o.position.copy(pos); o.lookAt(0, pos.y, 0); o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        const taken = (i * 7 + b) % 9 === 0;
        mesh.setColorAt(i, new THREE.Color(taken ? "#667088" : ["#ffd200", "#2f6bff", "#4fc3f7"][b % 3]));
        seats.push({ block: b, row: row + 1, num: num + 1, price: price(b), pos });
      }
      mesh.userData.block = b;
      centers.push(seats[b * 80 + 35].pos.clone());
      meshes.push(mesh); scene.add(mesh);
    }

    let angle = 0.8, height = 30, radius = 48, current: number | null = null, sitting = false;
    const want = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3();
    const overview = () => want.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    const go = (b: number | null) => {
      current = b; sitting = false; setBlock(b); setSeat(null);
      if (b === null) { overview(); aim.set(0, 0, 0); }
      else { aim.copy(centers[b]); want.copy(centers[b]).multiplyScalar(0.4).setY(13); }
    };
    api.current = { go };
    go(null); cam.position.copy(want);

    const ray = new THREE.Raycaster();
    let x = 0, y = 0, moved = 0;
    const down = (e: PointerEvent) => { x = e.clientX; y = e.clientY; moved = 0; };
    const move = (e: PointerEvent) => {
      if (!e.buttons) return;
      const dx = e.clientX - x, dy = e.clientY - y; x = e.clientX; y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (current === null) {
        angle += dx * 0.008; height = THREE.MathUtils.clamp(height + dy * 0.15, 14, 55); overview();
      }
    };
    const up = (e: PointerEvent) => {
      if (moved > 10 || sitting) return;
      const r = gl.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
      const hit = ray.intersectObjects(meshes)[0];
      if (!hit) return;
      const b: number = hit.object.userData.block, i = hit.instanceId!;
      if (current !== b) return go(b);
      if ((i * 7 + b) % 9 === 0) return;
      const s = seats[b * 80 + i];
      sitting = true; setSeat(s);
      want.copy(s.pos).setY(s.pos.y + 1.3); aim.set(0, 0, 0);
    };
    const c = gl.domElement;
    c.style.touchAction = "none";
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    const resize = () => {
      gl.setSize(el.clientWidth, el.clientHeight);
      cam.aspect = el.clientWidth / el.clientHeight;
      radius = cam.aspect < 1 ? 62 : 48;
      cam.updateProjectionMatrix();
      if (current === null) overview();
    };
    resize();
    addEventListener("resize", resize);
    gl.setAnimationLoop(() => {
      cam.position.lerp(want, 0.07); look.lerp(aim, 0.07); cam.lookAt(look);
      gl.render(scene, cam);
    });
    return () => {
      gl.setAnimationLoop(null);
      removeEventListener("resize", resize);
      scene.traverse((item) => {
        if (!(item instanceof THREE.Mesh)) return;
        item.geometry.dispose();
        (item.material as THREE.Material).dispose();
        if (item instanceof THREE.InstancedMesh) item.dispose();
      });
      gl.dispose();
      c.remove();
    };
  }, []);

  return (
    <main style={{ position: "fixed", inset: 0, background: "#071d4a", color: "#fff", zIndex: 20 }}>
      <div ref={host} style={{ width: "100%", height: "100%" }} />
      <div style={{ position: "absolute", top: 40, left: 16, right: 16, pointerEvents: "none" }}>
        <b>DEMO 3D stadion</b>
        <div>{unsupported ? "Bu cihaz 3D görüntünü dəstəkləmir. Yerləri oyun səhifəsindəki plandan seçin." : seat ? "Seçdiyiniz yerdən baxış" : block === null ? "Fırladın və blok seçin" : `Blok ${block + 1}: boş yerə toxunun`}</div>
      </div>
      <div style={{ position: "absolute", bottom: 24, left: 16, right: 16 }}>
        {seat && (
          <div style={{ background: "#ffd200", color: "#071d4a", borderRadius: 12, padding: 16, marginBottom: 8 }}>
            <b>DEMO bilet (etibarsızdır)</b>
            <div>Blok {seat.block + 1} · Sıra {seat.row} · Yer {seat.num} · {seat.price} AZN</div>
          </div>
        )}
        <button type="button" onClick={() => (block === null ? leave() : api.current?.go(seat ? seat.block : null))}
          style={{ background: "#fff", color: "#071d4a", borderRadius: 8, padding: "10px 20px" }}>← Geri</button>
      </div>
    </main>
  );
}
