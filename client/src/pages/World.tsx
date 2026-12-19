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

const RING_COLORS: Record<number, number> = {
  0: 0xb8a884,
  1: 0x9c8a68,
  2: 0x7f7768,
  3: 0x6a6157,
  4: 0x6f5d3c,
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
  sprite.scale.set(6, 1.5, 1);
  sprite.position.y = 3.2;
  return sprite;
}

function avatar(color: number, name?: string) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.55, 1.2, 4, 10),
    new THREE.MeshStandardMaterial({ color, roughness: 0.7 }),
  );
  body.position.y = 1.15;
  group.add(body);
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
    scene.background = new THREE.Color(0x0a1220);
    scene.fog = new THREE.Fog(0x0a1220, 150, 430);

    const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2 });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(62, mount.clientWidth / mount.clientHeight, 0.1, 900);

    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2a1f, 0.95));
    const sun = new THREE.DirectionalLight(0xffe9c4, 1.15);
    sun.position.set(120, 200, 80);
    scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshStandardMaterial({ color: 0x24331f, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const player = avatar(0xd9b45a, identity?.profile.displayName || 'أنت');
    scene.add(player);

    const others = new Map<string, { group: THREE.Group; target: THREE.Vector3; targetRot: number }>();

    let yaw = Math.PI;
    let pitch = 0.42;
    let distance = 12;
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
        const roadMat = new THREE.MeshStandardMaterial({ color: 0x4a463c, roughness: 1 });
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
          const bodyMat = new THREE.MeshStandardMaterial({ color: RING_COLORS[ring] ?? 0x77705f, roughness: 0.9 });
          const bodies = new THREE.InstancedMesh(boxGeo, bodyMat, list.length);
          const roofs = new THREE.InstancedMesh(
            roofGeo,
            new THREE.MeshStandardMaterial({ color: 0x4a2f28, roughness: 0.85 }),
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

      for (const entry of others.values()) {
        entry.group.position.lerp(entry.target, Math.min(1, dt * 8));
        entry.group.rotation.y += (entry.targetRot - entry.group.rotation.y) * Math.min(1, dt * 8);
      }

      const camX = position.x + Math.sin(yaw) * distance * Math.cos(pitch);
      const camZ = position.z + Math.cos(yaw) * distance * Math.cos(pitch);
      const camY = 3 + distance * Math.sin(pitch) + 2;
      camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 10));
      camera.lookAt(position.x, 2.4, position.z);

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
