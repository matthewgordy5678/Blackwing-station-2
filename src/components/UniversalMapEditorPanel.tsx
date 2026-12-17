import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  Layers,
  Plus,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  INITIAL_MAP_SCENES,
  type MapEntityType,
  type VisualMapEditorScene,
} from '../../compiler_tools/reliabilityEngine';
import { station2Fetch } from '../services/station2Session';

const ENTITY_STYLE: Record<MapEntityType, { color: string; short: string; label: string }> = {
  player_spawn: { color: '#22c55e', short: 'SP', label: 'Player Spawn' },
  zombie_spawn: { color: '#ef4444', short: 'ZS', label: 'Zombie Spawn' },
  buyable_door: { color: '#f59e0b', short: 'DR', label: 'Buyable Door' },
  perk_machine: { color: '#38bdf8', short: 'PK', label: 'Perk Machine' },
  pack_a_punch: { color: '#a855f7', short: 'PAP', label: 'Pack-a-Punch' },
  trap: { color: '#fb7185', short: 'TR', label: 'Trap' },
  nav_node: { color: '#14b8a6', short: 'NV', label: 'Nav Node' },
  light_probe: { color: '#fde047', short: 'LT', label: 'Light Probe' },
};

export const UniversalMapEditorPanel: React.FC = () => {
  const [sceneKey, setSceneKey] = useState<string>('zm_factory');
  const [scenes, setScenes] = useState<Record<string, VisualMapEditorScene>>(INITIAL_MAP_SCENES);
  const [showCollision, setShowCollision] = useState(true);
  const [showLighting, setShowLighting] = useState(true);
  const [showNavLinks, setShowNavLinks] = useState(true);
  const [placeTool, setPlaceTool] = useState<MapEntityType>('perk_machine');
  const [exportResult, setExportResult] = useState<{
    compilerCommand: string;
    honestyNotice: string;
    roomCount: number;
    navMeshNodeCount: number;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const scene = scenes[sceneKey] ?? INITIAL_MAP_SCENES.zm_factory;

  // Draw crisp 2D architectural preview of map geometry, materials, collision, lighting & entities
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, W, H);

    // Subtle blueprint grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Draw Rooms (Geometry + Material + Optional Lighting & Collision Hulls)
    for (const room of scene.rooms) {
      if (showLighting) {
        const grad = ctx.createRadialGradient(
          room.x + room.w / 2,
          room.y + room.h / 2,
          10,
          room.x + room.w / 2,
          room.y + room.h / 2,
          Math.max(room.w, room.h) * 0.75,
        );
        grad.addColorStop(0, `${room.lightTint}33`);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0.65)');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = '#131c2e';
      }
      ctx.fillRect(room.x, room.y, room.w, room.h);

      ctx.lineWidth = showCollision ? 2.5 : 1.5;
      ctx.strokeStyle = showCollision
        ? room.collisionVerified
          ? '#22c55e'
          : '#ef4444'
        : '#475569';
      ctx.strokeRect(room.x, room.y, room.w, room.h);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(room.name, room.x + 8, room.y + 18);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.fillText(room.material, room.x + 8, room.y + 32);
      if (showCollision) {
        ctx.fillStyle = room.collisionVerified ? '#4ade80' : '#f87171';
        ctx.fillText(
          room.collisionVerified ? 'COL OK' : 'COL NEEDS FIX',
          room.x + 8,
          room.y + room.h - 8,
        );
      }
    }

    // Draw Navmesh Links
    if (showNavLinks) {
      const navs = scene.entities.filter((e) => e.type === 'nav_node' || e.type === 'player_spawn');
      ctx.strokeStyle = 'rgba(20, 184, 166, 0.55)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      for (let i = 1; i < navs.length; i++) {
        ctx.beginPath();
        ctx.moveTo(navs[i - 1].x, navs[i - 1].y);
        ctx.lineTo(navs[i].x, navs[i].y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Draw Interactive Entities
    for (const ent of scene.entities) {
      const st = ENTITY_STYLE[ent.type];
      ctx.beginPath();
      ctx.arc(ent.x, ent.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = st.color;
      ctx.fill();
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(st.short, ent.x, ent.y + 3);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#f8fafc';
      ctx.font = '10px sans-serif';
      ctx.fillText(ent.label, ent.x + 14, ent.y + 4);
    }
  }, [scene, showCollision, showLighting, showNavLinks]);

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * canvas.height);
    const st = ENTITY_STYLE[placeTool];
    const nextEnt = {
      id: `ent-${Date.now().toString(36)}`,
      type: placeTool,
      label: `${st.label} #${scene.entities.filter((it) => it.type === placeTool).length + 1}`,
      x,
      y,
    };
    setScenes((prev) => ({
      ...prev,
      [sceneKey]: { ...scene, entities: [...scene.entities, nextEnt] },
    }));
  }

  async function handleExportToCompiler() {
    const res = await station2Fetch('/api/reliability/map-editor/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scene }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        exported: {
          compilerCommand: string;
          honestyNotice: string;
          roomCount: number;
          navMeshNodeCount: number;
        };
      };
      setExportResult(data.exported);
    }
  }

  return (
    <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
      {/* Unmistakable Honesty Banner */}
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-semibold">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>VISUAL PREVIEW ONLY — NOT VERIFIED NATIVE BO7 FASTFILE OUTPUT</span>
        </div>
        <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
          Exports BW-IAF/1 delta to Native Compiler • Rule 001 Safe
        </span>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
            <Layers className="h-4 w-4 text-red-500" />
            Phase 8 — Universal Visual Map Editor ({scene.sourceGame.toUpperCase()} → BO7)
          </h3>
          <p className="text-xs text-[var(--bw-muted)] mt-0.5">
            Click anywhere on the blueprint canvas to place spawns, buyable doors, perks, Pack-a-Punch, traps, or navmesh nodes before compiling.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select map scene"
            value={sceneKey}
            onChange={(e) => setSceneKey(e.target.value)}
            className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
          >
            <option value="zm_factory">BO3 — The Giant (zm_factory)</option>
            <option value="zm_mustafar">BO3 — Mustafar Custom (zm_mustafar)</option>
            <option value="mp_alien_town">Ghosts — Point of Contact (Extinction)</option>
          </select>

          <select
            aria-label="Placement entity type"
            value={placeTool}
            onChange={(e) => setPlaceTool(e.target.value as MapEntityType)}
            className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
          >
            {(Object.keys(ENTITY_STYLE) as MapEntityType[]).map((k) => (
              <option key={k} value={k}>
                Place: {ENTITY_STYLE[k].label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleExportToCompiler()}
            className="inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Send className="h-3.5 w-3.5" />
            Export to BO7 Compiler
          </button>
        </div>
      </div>

      {/* Overlay Toggles */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--bw-muted)]">
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={showCollision} onChange={(e) => setShowCollision(e.target.checked)} />
          <Eye className="h-3.5 w-3.5" />
          <span>Collision Hulls</span>
        </label>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={showLighting} onChange={(e) => setShowLighting(e.target.checked)} />
          <Sparkles className="h-3.5 w-3.5" />
          <span>Lighting &amp; Material Preview</span>
        </label>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={showNavLinks} onChange={(e) => setShowNavLinks(e.target.checked)} />
          <Plus className="h-3.5 w-3.5" />
          <span>Navmesh Connectivity</span>
        </label>
        <span className="font-mono text-[11px] ml-auto">
          {scene.rooms.length} Rooms • {scene.entities.length} Entities
        </span>
      </div>

      {/* Interactive Blueprint Canvas */}
      <div className="overflow-x-auto rounded-lg border border-[#1E283A] bg-[#090d16]">
        <canvas
          ref={canvasRef}
          width={800}
          height={420}
          data-testid="universal-map-editor-canvas"
          onClick={handleCanvasClick}
          className="w-full h-auto cursor-crosshair block"
        />
      </div>

      {exportResult && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3.5 space-y-1.5 text-xs">
          <div className="font-semibold text-emerald-700 dark:text-emerald-300">
            BW-IAF/1 Editor Delta Exported ({exportResult.roomCount} rooms, {exportResult.navMeshNodeCount} nav nodes)
          </div>
          <code className="block font-mono text-[11px] text-[var(--bw-text)] break-all">
            {exportResult.compilerCommand}
          </code>
          <p className="text-[11px] text-[var(--bw-muted)]">{exportResult.honestyNotice}</p>
        </div>
      )}
    </section>
  );
};
