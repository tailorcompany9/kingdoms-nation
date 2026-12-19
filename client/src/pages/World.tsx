import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';

type Building = {
  id: string;
  kind: string;
  model: string;
  x: number;
  z: number;
  rotation: number;
  w: number;
  d: number;
  h: number;
  ring: number;
  enterable: boolean;
  owned: boolean;
};

type WorldData = {
  city: { code: string; nameAr: string; nameEn: string; population: number };
  layout: {
    wallRadius: number;
    roads: { ringRadii: number[]; avenues: number[]; avenueWidth: number; ringWidth: number };
    spawn: { x: number; z: number; rotation: number };
  };
  buildings: Building[];
  players: { userId: string; name: string; x: number; z: number; rotation: number }[];
  chat: { id: string; channel: string; body: string; name: string; at: string }[];
};

type ChatLine = { id: string; channel: string; body: string; name: string };

function facadeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  // plaster grain
  ctx.fillStyle = 'rgba(0,0,0,0.05)';
  for (let i = 0; i < 260; i += 1) {
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  // windows: two rows of two, with wooden shutters
  for (const y of [26, 78]) {
    for (const x of [26, 82]) {
      ctx.fillStyle = '#5a4632';
      ctx.fillRect(x - 4, y - 4, 32, 34);
      ctx.fillStyle = '#2f3b46';
      ctx.fillRect(x, y, 24, 26);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x + 10, y, 2, 26);
    }
  }
  // timber beam at the bottom
  ctx.fillStyle = 'rgba(90,70,50,0.55)';
  ctx.fillRect(0, 118, 128, 10);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

const RING_COLORS: Record<number, number> = {
  0: 0xe8dcc0,
  1: 0xd8c49a,
  2: 0xcdb894,
  3: 0xb9a582,
  4: 0xc2a878,
};

function nameSprite(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = 'rgba(8,12,22,0.65)';
  ctx.fillRect(0, 0, 256, 64);
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillStyle = '#f0d68a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 16), 128, 34);
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(3.4, 0.85, 1);
  sprite.position.y = 3.1;
  return sprite;
}

function avatar(color: number, name?: string) {
  const group = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe3b58f, roughness: 0.9 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3a2b22, roughness: 0.9 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.8, 0.36), cloth);
  torso.position.y = 1.35;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), skin);
  head.position.y = 1.92;
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.34, 12), cloth);
  hood.position.y = 2.05;
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.18), cloth);
  armL.position.set(-0.4, 1.35, 0);
  const armR = armL.clone();
  armR.position.x = 0.4;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.22), leather);
  legL.position.set(-0.16, 0.62, 0);
  const legR = legL.clone();
  legR.position.x = 0.16;

  const parts = { armL, armR, legL, legR };
  Object.values(parts).forEach((m) => {
    m.castShadow = true;
    group.add(m);
  });
  torso.castShadow = true;
  head.castShadow = true;
  group.add(torso, head, hood);
  (group as any).userData = { parts, phase: 0 };
  if (name) group.add(nameSprite(name));
  return group;
}

export default function World() {
  const { t, pick, lang } = useI18n();
  const { identity } = useAuth();
  const navigate = useNavigate();
  const mountRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [online, setOnline] = useState(1);
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [draft, setDraft] = useState('');
  const [channel, setChannel] = useState<'local' | 'global'>('local');
  const [cityName, setCityName] = useState('');

  useEffect(() => {
    let disposed = false;
    let frame = 0;
    const mount = mountRef.current;
    if (!mount) return undefined;

    const scene = new THREE.Scene();
    const skyColor = 0x9dc2e6;
    scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.Fog(skyColor, 260, 640);

    const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2 });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(62, mount.clientWidth / mount.clientHeight, 0.1, 900);

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x8a8a63, 1.15));
    const sun = new THREE.DirectionalLight(0xfff3d6, 2.1);
    sun.position.set(140, 220, 90);
    if (window.devicePixelRatio < 2) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -220;
      sun.shadow.camera.right = 220;
      sun.shadow.camera.top = 220;
      sun.shadow.camera.bottom = -220;
      sun.shadow.camera.far = 600;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshStandardMaterial({ color: 0x6d8a4e, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const player = avatar(0xd9b45a, identity?.profile.displayName || 'أنت');
    scene.add(player);

    const others = new Map<string, { group: THREE.Group; target: THREE.Vector3; targetRot: number }>();

    let yaw = 0;
    let pitch = 0.55;
    let distance = 24;
    const position = new THREE.Vector3(0, 0, 58);
    const keys: Record<string, boolean> = {};
    const move = { x: 0, y: 0 };

    const onKey = (e: KeyboardEvent, down: boolean) => {
      keys[e.code] = down;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    };
    const kd = (e: KeyboardEvent) => onKey(e, true);
    const ku = (e: KeyboardEvent) => onKey(e, false);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const pointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('.world-ui')) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const pointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      yaw -= (e.clientX - lastX) * 0.005;
      pitch = Math.min(0.9, Math.max(0.08, pitch + (e.clientY - lastY) * 0.003));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const pointerUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      distance = Math.min(26, Math.max(6, distance + e.deltaY * 0.01));
    };
    mount.addEventListener('pointerdown', pointerDown);
    window.addEventListener('pointermove', pointerMove);
    window.addEventListener('pointerup', pointerUp);
    mount.addEventListener('wheel', onWheel, { passive: true });

    // touch joystick
    let joyId: number | null = null;
    let joyOrigin = { x: 0, y: 0 };
    const joyEl = document.getElementById('joy') as HTMLDivElement | null;
    const joyStart = (e: TouchEvent) => {
      const touch = e.changedTouches[0];
      joyId = touch.identifier;
      joyOrigin = { x: touch.clientX, y: touch.clientY };
      e.preventDefault();
    };
    const joyMove = (e: TouchEvent) => {
      for (const touch of Array.from(e.changedTouches)) {
        if (touch.identifier !== joyId) continue;
        move.x = Math.max(-1, Math.min(1, (touch.clientX - joyOrigin.x) / 55));
        move.y = Math.max(-1, Math.min(1, (touch.clientY - joyOrigin.y) / 55));
      }
    };
    const joyEnd = () => {
      joyId = null;
      move.x = 0;
      move.y = 0;
    };
    if (joyEl) {
      joyEl.addEventListener('touchstart', joyStart, { passive: false });
      joyEl.addEventListener('touchmove', joyMove, { passive: false });
      joyEl.addEventListener('touchend', joyEnd);
      joyEl.addEventListener('touchcancel', joyEnd);
    }

    const onResize = () => {
      if (!mount) return;
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', onResize);

    fetch('/api/world/capital', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: WorldData) => {
        if (disposed) return;
        setCityName(pick(data.city.nameAr, data.city.nameEn));
        setLines(data.chat.slice(-12).map((c) => ({ id: c.id, channel: c.channel, body: c.body, name: c.name })));
        position.set(data.layout.spawn.x, 0, data.layout.spawn.z);

        // ---- roads
        const roadMat = new THREE.MeshStandardMaterial({ color: 0xa79a80, roughness: 1 });
        for (const radius of data.layout.roads.ringRadii) {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(radius - data.layout.roads.ringWidth / 2, radius + data.layout.roads.ringWidth / 2, 96),
            roadMat,
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.05;
          scene.add(ring);
        }
        for (const angle of data.layout.roads.avenues) {
          const avenue = new THREE.Mesh(new THREE.PlaneGeometry(600, data.layout.roads.avenueWidth), roadMat);
          avenue.rotation.x = -Math.PI / 2;
          avenue.rotation.z = -angle;
          avenue.position.y = 0.04;
          scene.add(avenue);
        }

        // ---- wall with four gates
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x8d8778, roughness: 0.95, side: THREE.DoubleSide });
        const gateGap = 0.13;
        for (let i = 0; i < 4; i += 1) {
          const seg = new THREE.Mesh(
            new THREE.CylinderGeometry(
              data.layout.wallRadius,
              data.layout.wallRadius + 1.5,
              14,
              40,
              1,
              true,
              i * (Math.PI / 2) + gateGap,
              Math.PI / 2 - gateGap * 2,
            ),
            wallMat,
          );
          seg.position.y = 7;
          scene.add(seg);
        }

        // ---- buildings, instanced per ring for a low draw-call count
        const byRing = new Map<number, Building[]>();
        for (const b of data.buildings) {
          if (b.model === 'palace') continue;
          const list = byRing.get(b.ring) || [];
          list.push(b);
          byRing.set(b.ring, list);
        }

        const boxGeo = new THREE.BoxGeometry(1, 1, 1);
        const roofGeo = new THREE.ConeGeometry(0.72, 1, 4);
        const matrix = new THREE.Matrix4();
        const quat = new THREE.Quaternion();

        for (const [ring, list] of byRing) {
          const bodyMat = new THREE.MeshStandardMaterial({
            color: RING_COLORS[ring] ?? 0xcdb894,
            roughness: 0.9,
            map: facadeTexture(),
          });
          const bodies = new THREE.InstancedMesh(boxGeo, bodyMat, list.length);
          const roofs = new THREE.InstancedMesh(
            roofGeo,
            new THREE.MeshStandardMaterial({ color: 0xa8543c, roughness: 0.8 }),
            list.length,
          );
          list.forEach((b, i) => {
            quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rotation);
            matrix.compose(
              new THREE.Vector3(b.x, b.h / 2, b.z),
              quat,
              new THREE.Vector3(b.w, b.h, b.d),
            );
            bodies.setMatrixAt(i, matrix);
            matrix.compose(
              new THREE.Vector3(b.x, b.h + Math.min(b.w, b.d) * 0.22, b.z),
              quat,
              new THREE.Vector3(Math.min(b.w, b.d) * 1.05, Math.min(b.w, b.d) * 0.45, Math.min(b.w, b.d) * 1.05),
            );
            roofs.setMatrixAt(i, matrix);
          });
          bodies.instanceMatrix.needsUpdate = true;
          roofs.instanceMatrix.needsUpdate = true;
          scene.add(bodies, roofs);
        }

        // ---- the palace
        const palace = data.buildings.find((b) => b.model === 'palace');
        if (palace) {
          const keep = new THREE.Mesh(
            new THREE.BoxGeometry(palace.w, palace.h, palace.d),
            new THREE.MeshStandardMaterial({ color: 0xcfc3a2, roughness: 0.75 }),
          );
          keep.position.set(palace.x, palace.h / 2, palace.z);
          scene.add(keep);
          const roof = new THREE.Mesh(
            new THREE.ConeGeometry(palace.w * 0.78, 12, 4),
            new THREE.MeshStandardMaterial({ color: 0x6a3f2f, roughness: 0.8 }),
          );
          roof.position.set(palace.x, palace.h + 6, palace.z);
          roof.rotation.y = Math.PI / 4;
          scene.add(roof);
          for (let i = 0; i < 4; i += 1) {
            const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
            const tower = new THREE.Mesh(
              new THREE.CylinderGeometry(3.4, 4, 24, 12),
              new THREE.MeshStandardMaterial({ color: 0xbdb190, roughness: 0.8 }),
            );
            tower.position.set(Math.cos(angle) * 20, 12, Math.sin(angle) * 20);
            scene.add(tower);
          }
        }

        // ---- simple collision circles so the camera never sits inside a wall
        for (const b of data.buildings) {
          (scene as any).userData = (scene as any).userData || {};
          ((scene as any).userData.circles ||= []).push({ x: b.x, z: b.z, r: Math.max(b.w, b.d) * 0.62 });
        }

        // ---- doors on the buildings you can walk into
        const doorGeo = new THREE.BoxGeometry(1.6, 2.6, 0.3);
        const doorMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.9 });
        const enterables = data.buildings.filter((b) => b.enterable && b.model !== 'palace');
        const doors = new THREE.InstancedMesh(doorGeo, doorMat, Math.max(enterables.length, 1));
        enterables.forEach((b, i) => {
          const dx = Math.sin(b.rotation) * (b.d / 2 + 0.15);
          const dz = Math.cos(b.rotation) * (b.d / 2 + 0.15);
          quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rotation);
          matrix.compose(new THREE.Vector3(b.x + dx, 1.3, b.z + dz), quat, new THREE.Vector3(1, 1, 1));
          doors.setMatrixAt(i, matrix);
        });
        doors.count = enterables.length;
        doors.instanceMatrix.needsUpdate = true;
        scene.add(doors);

        // ---- trees: two instanced meshes, trunk and canopy
        const treeCount = 150;
        const trunks = new THREE.InstancedMesh(
          new THREE.CylinderGeometry(0.45, 0.6, 3.4, 6),
          new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 }),
          treeCount,
        );
        const canopies = new THREE.InstancedMesh(
          new THREE.ConeGeometry(3.4, 7, 8),
          new THREE.MeshStandardMaterial({ color: 0x3f6b34, roughness: 1 }),
          treeCount,
        );
        let placed = 0;
        let guard = 0;
        while (placed < treeCount && guard < 4000) {
          guard += 1;
          const angle = Math.random() * Math.PI * 2;
          const radius = 190 + Math.random() * 220;
          const x = Math.cos(angle) * radius;
          const z = Math.sin(angle) * radius;
          if (Math.hypot(x, z) < 175) continue;
          matrix.compose(new THREE.Vector3(x, 1.7, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
          trunks.setMatrixAt(placed, matrix);
          matrix.compose(new THREE.Vector3(x, 5.5, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
          canopies.setMatrixAt(placed, matrix);
          placed += 1;
        }
        trunks.count = placed;
        canopies.count = placed;
        trunks.instanceMatrix.needsUpdate = true;
        canopies.instanceMatrix.needsUpdate = true;
        scene.add(trunks, canopies);

        // ---- royal banners on the palace towers
        const bannerMat = new THREE.MeshStandardMaterial({ color: 0xc8a24a, roughness: 0.6, side: THREE.DoubleSide });
        for (let i = 0; i < 4; i += 1) {
          const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const flag = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.4), bannerMat);
          flag.position.set(Math.cos(angle) * 20, 22, Math.sin(angle) * 20);
          flag.rotation.y = -angle;
          scene.add(flag);
        }

        setStatus('ready');
      })
      .catch(() => setStatus('error'));

    // ---- websocket
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${proto}://${window.location.host}/ws`);
    socketRef.current = socket;
    socket.onmessage = (event) => {
      let msg: any;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === 'welcome') {
        position.set(Number(msg.self.x), 0, Number(msg.self.z));
      } else if (msg.type === 'players') {
        setOnline(msg.online || 1);
        const seen = new Set<string>();
        for (const p of msg.players as { userId: string; name: string; x: number; z: number; rotation: number }[]) {
          seen.add(p.userId);
          let entry = others.get(p.userId);
          if (!entry) {
            const group = avatar(0x6fa8dc, p.name);
            scene.add(group);
            entry = { group, target: new THREE.Vector3(p.x, 0, p.z), targetRot: p.rotation };
            entry.group.position.set(p.x, 0, p.z);
            others.set(p.userId, entry);
          }
          entry.target.set(p.x, 0, p.z);
          entry.targetRot = p.rotation;
        }
        for (const [id, entry] of others) {
          if (!seen.has(id)) {
            scene.remove(entry.group);
            others.delete(id);
          }
        }
      } else if (msg.type === 'chat') {
        setLines((prev) => [...prev.slice(-40), { id: msg.id, channel: msg.channel, body: msg.body, name: msg.name }]);
      }
    };

    const clock = new THREE.Clock();
    let sendAcc = 0;

    const animate = () => {
      if (disposed) return;
      frame = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);

      const forward = (keys.KeyW ? 1 : 0) + (keys.ArrowUp ? 1 : 0) - ((keys.KeyS ? 1 : 0) + (keys.ArrowDown ? 1 : 0)) - move.y;
      const strafe = (keys.KeyD ? 1 : 0) + (keys.ArrowRight ? 1 : 0) - ((keys.KeyA ? 1 : 0) + (keys.ArrowLeft ? 1 : 0)) + move.x;
      const speed = keys.ShiftLeft || keys.ShiftRight ? 11 : 6.2;

      if (forward !== 0 || strafe !== 0) {
        const dirX = Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
        const dirZ = Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
        const len = Math.hypot(dirX, dirZ) || 1;
        position.x += (dirX / len) * speed * dt;
        position.z += (dirZ / len) * speed * dt;
        const radius = Math.hypot(position.x, position.z);
        if (radius > 250) {
          position.x = (position.x / radius) * 250;
          position.z = (position.z / radius) * 250;
        }
        const targetRot = Math.atan2(dirX, dirZ);
        player.rotation.y = targetRot;
        sendAcc += dt;
        if (sendAcc > 0.1 && socket.readyState === 1) {
          sendAcc = 0;
          socket.send(JSON.stringify({ type: 'move', x: position.x, z: position.z, rotation: player.rotation.y }));
        }
      }

      player.position.set(position.x, 0, position.z);
      const data = (player as any).userData;
      if (data?.parts) {
        const moving = forward !== 0 || strafe !== 0;
        data.phase += dt * (moving ? 9 : 0);
        const swing = Math.sin(data.phase) * (moving ? 0.6 : 0);
        data.parts.legL.rotation.x = swing;
        data.parts.legR.rotation.x = -swing;
        data.parts.armL.rotation.x = -swing * 0.8;
        data.parts.armR.rotation.x = swing * 0.8;
      }

      for (const entry of others.values()) {
        entry.group.position.lerp(entry.target, Math.min(1, dt * 8));
        entry.group.rotation.y += (entry.targetRot - entry.group.rotation.y) * Math.min(1, dt * 8);
      }

      const circles = ((scene as any).userData?.circles || []) as { x: number; z: number; r: number }[];
      let effective = distance;
      for (let t = 3; t <= distance; t += 1.5) {
        const px = position.x + Math.sin(yaw) * t * Math.cos(pitch);
        const pz = position.z + Math.cos(yaw) * t * Math.cos(pitch);
        if (circles.some((c) => Math.hypot(px - c.x, pz - c.z) < c.r)) {
          effective = Math.max(5, t - 2);
          break;
        }
      }
      const camX = position.x + Math.sin(yaw) * effective * Math.cos(pitch);
      const camZ = position.z + Math.cos(yaw) * effective * Math.cos(pitch);
      const camY = 4 + effective * Math.sin(pitch);
      camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 10));
      camera.lookAt(position.x, 2.2, position.z);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      socket.close();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
      window.removeEventListener('resize', onResize);
      mount.removeEventListener('pointerdown', pointerDown);
      mount.removeEventListener('wheel', onWheel);
      if (joyEl) {
        joyEl.removeEventListener('touchstart', joyStart);
        joyEl.removeEventListener('touchmove', joyMove);
        joyEl.removeEventListener('touchend', joyEnd);
        joyEl.removeEventListener('touchcancel', joyEnd);
      }
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, [identity, pick]);

  function send() {
    const body = draft.trim();
    if (!body || !socketRef.current || socketRef.current.readyState !== 1) return;
    socketRef.current.send(JSON.stringify({ type: 'chat', channel, body }));
    setDraft('');
  }

  return (
    <div className="world-shell">
      <div className="world-canvas" ref={mountRef} />

      <div className="world-ui world-top">
        <button className="btn ghost sm" type="button" onClick={() => navigate('/dashboard')}>
          ⟵
        </button>
        <span className="world-title">{cityName || t('worldTitle')}</span>
        <span className="world-online">● {online}</span>
      </div>

      {status === 'loading' && <div className="world-overlay">{t('loading')}</div>}
      {status === 'error' && <div className="world-overlay">{t('error_generic')}</div>}

      <div id="joy" className="world-joystick" aria-hidden="true">
        <span />
      </div>

      <div className="world-ui world-chat">
        <div className="chat-head">
          <button type="button" className={channel === 'local' ? 'on' : ''} onClick={() => setChannel('local')}>
            {t('chatLocal')}
          </button>
          <button type="button" className={channel === 'global' ? 'on' : ''} onClick={() => setChannel('global')}>
            {t('chatGlobal')}
          </button>
        </div>
        <ul className="chat-lines">
          {lines
            .filter((l) => l.channel === channel)
            .slice(-8)
            .map((l) => (
              <li key={l.id}>
                <strong>{l.name}</strong>: {l.body}
              </li>
            ))}
        </ul>
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={300} placeholder={t('chatPlaceholder')} />
          <button className="btn gold sm" type="submit">
            {t('chatSend')}
          </button>
        </form>
      </div>

      <div className="world-hint">{lang === 'ar' ? 'WASD أو الأسهم للحركة · Shift للجري · اسحب بالماوس لتدوير الكاميرا' : 'WASD or arrows to move · Shift to run · drag to look around'}</div>
    </div>
  );
}
