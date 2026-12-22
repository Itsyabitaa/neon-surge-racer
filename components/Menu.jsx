"use client";

import { useMemo, useState } from "react";
import { TRACKS, CARS, DIFFICULTIES } from "@/lib/game/tracks";
import { POWERUPS } from "@/lib/game/powerups";
import { Track } from "@/lib/game/world";
import { formatTime } from "@/lib/game/state";

const hex = (n) => `#${n.toString(16).padStart(6, "0")}`;

// Pre-compute track stats and an SVG outline for every track card.
function useTrackInfo() {
  return useMemo(
    () =>
      TRACKS.map((def) => {
        const track = new Track(def);
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let i = 0; i < track.N; i += 16) {
          minX = Math.min(minX, track.px[i]);
          maxX = Math.max(maxX, track.px[i]);
          minZ = Math.min(minZ, track.pz[i]);
          maxZ = Math.max(maxZ, track.pz[i]);
        }
        const scale = Math.min(180 / (maxX - minX), 100 / (maxZ - minZ));
        const pts = [];
        for (let i = 0; i < track.N; i += 32) {
          pts.push(`${(100 + (track.px[i] - (minX + maxX) / 2) * scale).toFixed(1)},${(60 + (track.pz[i] - (minZ + maxZ) / 2) * scale).toFixed(1)}`);
        }
        // Count distinct corners: runs of samples with high curvature.
        let corners = 0;
        let inCorner = false;
        for (let i = 0; i < track.N; i += 4) {
          const sharp = Math.abs(track.cv[i]) > 0.012;
          if (sharp && !inCorner) corners += 1;
          inCorner = sharp;
        }
        const start = pts[0].split(",");
        return {
          def,
          length: track.length,
          elevation: track.elevation,
          corners,
          path: `M${pts.join("L")}Z`,
          start,
        };
      }),
    [],
  );
}

function StatBar({ label, value, max, color }) {
  return (
    <div className="stat-bar">
      <span>{label}</span>
      <div className="stat-track">
        <div style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />
      </div>
    </div>
  );
}

function TrackCard({ info, selected, record, onSelect }) {
  const { def } = info;
  const t = def.theme;
  return (
    <button
      type="button"
      className={`card track-card-select${selected ? " selected" : ""}`}
      style={{ "--accent": hex(t.edgeLeft), "--accent2": hex(t.edgeRight), "--sky": hex(t.skyHorizon) }}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <svg viewBox="0 0 200 120" className="track-svg" aria-hidden="true">
        <defs>
          <linearGradient id={`g-${def.id}`} x1="0" x2="1">
            <stop offset="0" stopColor={hex(t.edgeLeft)} />
            <stop offset="1" stopColor={hex(t.edgeRight)} />
          </linearGradient>
        </defs>
        <path d={info.path} fill="none" stroke={`url(#g-${def.id})`} strokeWidth="7" strokeLinejoin="round" opacity="0.35" />
        <path d={info.path} fill="none" stroke={`url(#g-${def.id})`} strokeWidth="2.5" strokeLinejoin="round" />
        <circle cx={info.start[0]} cy={info.start[1]} r="4" fill="#fff" />
      </svg>
      <div className="card-body">
        <div className="card-head">
          <strong>{def.name}</strong>
          {selected && <span className="check">✓</span>}
        </div>
        <p className="card-blurb">{def.blurb}</p>
        <div className="chips">
          {def.tags.map((tag) => <span key={tag}>{tag}</span>)}
        </div>
        <dl className="spec-grid">
          <div><dt>Length</dt><dd>{(info.length / 1000).toFixed(2)} km</dd></div>
          <div><dt>Laps</dt><dd>{def.laps}</dd></div>
          <div><dt>Corners</dt><dd>{info.corners}</dd></div>
          <div><dt>Elevation</dt><dd>{info.elevation.toFixed(0)} m</dd></div>
        </dl>
        <div className="record-row">
          <span>Best time <b>{formatTime(record?.time)}</b></span>
          <span>Best lap <b>{formatTime(record?.lap)}</b></span>
          <span>Best finish <b>{record?.bestPosition ? `P${record.bestPosition}` : "--"}</b></span>
        </div>
      </div>
    </button>
  );
}

function CarCard({ car, selected, onSelect }) {
  return (
    <button type="button" className={`card car-card${selected ? " selected" : ""}`} onClick={onSelect} aria-pressed={selected}>
      <div className="card-head">
        <strong>{car.name}</strong>
        {selected && <span className="check">✓</span>}
      </div>
      <CarSilhouette car={car} />
      <p className="card-blurb">{car.blurb}</p>
      <div className="stats">
        <StatBar label="Top speed" value={car.topSpeed - 45} max={14} color="var(--cyan)" />
        <StatBar label="Accel" value={car.accel - 12} max={12} color="#7cffb2" />
        <StatBar label="Grip" value={car.grip - 0.7} max={0.5} color="var(--yellow)" />
        <StatBar label="Armor" value={car.armor} max={150} color="var(--pink)" />
      </div>
      <dl className="spec-grid three">
        <div><dt>Top</dt><dd>{Math.round(car.topSpeed * 3.6)} km/h</dd></div>
        <div><dt>Armor</dt><dd>{car.armor}</dd></div>
        <div><dt>Mass</dt><dd>{car.mass.toFixed(2)}×</dd></div>
      </dl>
    </button>
  );
}

function CarSilhouette({ car }) {
  const s = car.shape;
  const w = s.length * 30;
  const h = s.height * 60;
  const x = (200 - w) / 2;
  return (
    <svg viewBox="0 0 200 70" className="car-svg" aria-hidden="true">
      <rect x={x} y={48 - h} width={w} height={h} rx="6" fill="url(#carPaint)" />
      <path d={`M${x + w * 0.3} ${48 - h} L${x + w * 0.38} ${48 - h - 14 * s.cabin} L${x + w * 0.66} ${48 - h - 14 * s.cabin} L${x + w * 0.78} ${48 - h} Z`} fill="#8fdcff" opacity="0.8" />
      <rect x={x - 4} y={48 - h - 8 * s.spoiler} width={18} height={4} fill="#0b1030" />
      <rect x={x + 3} y={48 - h - 8 * s.spoiler} width={3} height={8 * s.spoiler} fill="#0b1030" />
      <circle cx={x + w * 0.2} cy="50" r="9" fill="#05070f" stroke="#7cffb2" strokeWidth="2" />
      <circle cx={x + w * 0.8} cy="50" r="9" fill="#05070f" stroke="#7cffb2" strokeWidth="2" />
      <rect x={x + w - 6} y={48 - h + 4} width="6" height="4" fill="#d8fbff" />
      <defs>
        <linearGradient id="carPaint" x1="0" x2="1">
          <stop offset="0" stopColor="#0077cc" />
          <stop offset="1" stopColor="#00d4ff" />
        </linearGradient>
      </defs>
    </svg>
  );
}

const DIFF_DETAIL = {
  rookie: "Relaxed pace, slower reactions, gentle with weapons.",
  pro: "Competitive rivals who fight back and take smart lines.",
  elite: "Fast, aggressive and quick to punish mistakes.",
};

function WeaponCard({ id, def }) {
  return (
    <article className="weapon-card" style={{ "--chip": def.color }}>
      <div className="weapon-head">
        <span className="weapon-icon">{def.icon}</span>
        <div>
          <strong>{def.name}</strong>
          <small>{def.kind}{def.damage ? ` · ${def.damage} dmg` : ""}</small>
        </div>
      </div>
      <p><kbd>F</kbd> {def.forward}</p>
      <p><kbd>G</kbd> {def.backward}</p>
    </article>
  );
}

export default function Menu({ settings, onChange, onStart, records }) {
  const tracks = useTrackInfo();
  const [tab, setTab] = useState("race");

  return (
    <main className="menu">
      <div className="menu-card wide">
        <div className="menu-topline">
          <p className="eyebrow">Browser · 3D · Arcade combat racing</p>
          <span className="version-badge">v1.0 · Next.js</span>
        </div>
        <h1>NEON <span>SURGE</span></h1>
        <p className="tagline">
          Eight racers, eight weapons, three cities. Drift through corners, chain style combos and
          unleash Overdrive.
        </p>

        <nav className="tabs" role="tablist">
          {[["race", "Race setup"], ["weapons", "Weapons"], ["controls", "How to play"]].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>

        {tab === "race" && (
          <>
            <section className="select-group">
              <div className="select-label">Track</div>
              <div className="select-cards tracks">
                {tracks.map((info) => (
                  <TrackCard
                    key={info.def.id}
                    info={info}
                    record={records[info.def.id]}
                    selected={settings.trackId === info.def.id}
                    onSelect={() => onChange({ trackId: info.def.id })}
                  />
                ))}
              </div>
            </section>

            <section className="select-group">
              <div className="select-label">Car</div>
              <div className="select-cards cars">
                {CARS.map((car) => (
                  <CarCard key={car.id} car={car} selected={settings.carId === car.id} onSelect={() => onChange({ carId: car.id })} />
                ))}
              </div>
            </section>

            <div className="option-row">
              <section className="select-group">
                <div className="select-label">Rivals</div>
                <div className="segmented">
                  {Object.entries(DIFFICULTIES).map(([id, d]) => (
                    <button key={id} type="button" className={settings.difficulty === id ? "active" : ""} onClick={() => onChange({ difficulty: id })}>
                      {d.label}
                    </button>
                  ))}
                </div>
                <p className="hint">{DIFF_DETAIL[settings.difficulty]}</p>
              </section>
              <section className="select-group">
                <div className="select-label">Graphics</div>
                <div className="segmented">
                  {[["high", "High"], ["low", "Low"]].map(([id, label]) => (
                    <button key={id} type="button" className={settings.quality === id ? "active" : ""} onClick={() => onChange({ quality: id })}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="hint">{settings.quality === "high" ? "Bloom glow and shadows." : "No bloom or shadows, for slower devices."}</p>
              </section>
            </div>
          </>
        )}

        {tab === "weapons" && (
          <section className="weapon-grid">
            {Object.entries(POWERUPS).map(([id, def]) => <WeaponCard key={id} id={id} def={def} />)}
            <p className="hint full">
              Side pads give the weapon shown. The rainbow <b>?</b> pad in the middle lane gives a
              random weapon, and racers further back get stronger ones.
            </p>
          </section>
        )}

        {tab === "controls" && (
          <section className="howto-grid">
            <article className="info-card">
              <h3>Drive</h3>
              <p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows</p>
              <p>Corners push you outward, so steer through them. The inside line is shorter.</p>
            </article>
            <article className="info-card">
              <h3>Drift</h3>
              <p>Hold <kbd>Space</kbd> while steering at speed. Sparks go blue → orange → pink; release for a mini-boost.</p>
            </article>
            <article className="info-card">
              <h3>Fight</h3>
              <p><kbd>F</kbd> fire forward · <kbd>G</kbd> fire back · <kbd>Q</kbd> cycle. Carry up to three weapons.</p>
            </article>
            <article className="info-card">
              <h3>Style &amp; Overdrive</h3>
              <p>Hits, wrecks, drifts, close passes and dodges score style. Chain them for up to x5. A full meter lets you press <kbd>E</kbd> for Overdrive.</p>
            </article>
            <article className="info-card">
              <h3>Launch</h3>
              <p>Press throttle as the last light comes on for a perfect launch. Too early gives you wheelspin.</p>
            </article>
            <article className="info-card">
              <h3>Other</h3>
              <p><kbd>C</kbd> camera · <kbd>X</kbd> look back · <kbd>R</kbd> reset · <kbd>Esc</kbd> pause · <kbd>M</kbd> mute · <kbd>N</kbd> music. Gamepads are supported.</p>
            </article>
          </section>
        )}

        <button type="button" className="start-button" onClick={onStart}>
          <span>Start race</span>
        </button>
        <p className="note">Press Enter to start. Best on desktop with a keyboard or gamepad.</p>
      </div>
      <div className="menu-footer">Original game · Built with Next.js + Three.js</div>
    </main>
  );
}
