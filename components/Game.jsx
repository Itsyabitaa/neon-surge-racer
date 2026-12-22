"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Hud from "./Hud";
import Menu from "./Menu";
import { formatTime } from "@/lib/game/state";

const DEFAULT_SETTINGS = { trackId: "harbor", carId: "comet", difficulty: "pro", quality: "high" };

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("neonSurge.settings") || "{}") };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function Results({ result, onRestart, onMenu }) {
  const titles = { 1: "VICTORY", 2: "PODIUM", 3: "PODIUM" };
  return (
    <section className="menu">
      <div className="menu-card finish-card">
        <p className="eyebrow">{result.track} · Race complete</p>
        <h2>{titles[result.position] ?? `P${result.position}`}</h2>
        <p className="tagline">
          {result.position === 1
            ? "First across the line. The city is yours."
            : `You finished P${result.position} of ${result.total}. Fire earlier, drift longer.`}
          {result.newRecord && <span className="record-badge">NEW RECORD</span>}
        </p>
        <div className="finish-stats">
          <div><b>{formatTime(result.time)}</b><span>Race time</span></div>
          <div><b>{formatTime(result.bestLap)}</b><span>Best lap</span></div>
          <div><b>{result.style.toLocaleString()}</b><span>Style</span></div>
          <div><b>{result.stats.hits}</b><span>Hits</span></div>
          <div><b>{result.stats.wrecks}</b><span>Wrecks dealt</span></div>
          <div><b>{result.stats.drifts}</b><span>Drift boosts</span></div>
          <div><b>{result.stats.closePasses}</b><span>Close passes</span></div>
          <div><b>x{result.stats.bestCombo.toFixed(1)}</b><span>Best combo</span></div>
        </div>
        <table className="results">
          <thead><tr><th>#</th><th>Racer</th><th>Car</th><th>Time</th></tr></thead>
          <tbody>
            {result.results.map((r, i) => (
              <tr key={r.name} className={r.isPlayer ? "me" : ""}>
                <td>{i + 1}</td>
                <td><span className="dot" style={{ background: r.color }} /> {r.name}</td>
                <td>{r.car}</td>
                <td>{formatTime(r.time)}{r.estimated ? "*" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="note">* still racing, projected finish time</p>
        <div className="button-stack">
          <button type="button" onClick={onRestart}><span>Race again</span></button>
          <button type="button" className="secondary" onClick={onMenu}><span>Change track / car</span></button>
        </div>
      </div>
    </section>
  );
}

function Pause({ onResume, onRestart, onQuit }) {
  return (
    <section className="menu">
      <div className="menu-card finish-card">
        <p className="eyebrow">Paused</p>
        <h2>PAUSED</h2>
        <div className="button-stack">
          <button type="button" onClick={onResume}><span>Resume</span></button>
          <button type="button" className="secondary" onClick={onRestart}><span>Restart race</span></button>
          <button type="button" className="secondary" onClick={onQuit}><span>Quit to menu</span></button>
        </div>
      </div>
    </section>
  );
}

const TOUCH_BUTTONS = {
  left: [["arrowleft", "◀"], ["arrowright", "▶"]],
  right: [["g", "↶", "small"], ["f", "✦", "small fire"], ["e", "OD", "small od"], [" ", "DRIFT", "drift"], ["arrowdown", "▼"], ["arrowup", "▲", "gas"]],
};

function TouchControls({ game }) {
  const press = (key) => (event) => {
    event.preventDefault();
    if (!game.current) return;
    game.current.keys.add(key);
    game.current.pressKey(key);
  };
  const release = (key) => (event) => {
    event.preventDefault();
    game.current?.keys.delete(key);
  };
  const render = (list) =>
    list.map(([key, label, cls]) => (
      <button key={key} type="button" className={cls ?? ""} onPointerDown={press(key)} onPointerUp={release(key)} onPointerLeave={release(key)} onPointerCancel={release(key)}>
        {label}
      </button>
    ));
  return (
    <div className="touch" aria-hidden="true">
      <div className="touch-left">{render(TOUCH_BUTTONS.left)}</div>
      <div className="touch-right">{render(TOUCH_BUTTONS.right)}</div>
    </div>
  );
}

export default function Game() {
  const canvasRef = useRef(null);
  const hudRef = useRef(null);
  const game = useRef(null);
  const [screen, setScreen] = useState("loading"); // loading | menu | race | paused | finished
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [result, setResult] = useState(null);
  const [records, setRecords] = useState({});
  const [error, setError] = useState("");
  const [touch, setTouch] = useState(false);

  useEffect(() => {
    setSettings(loadSettings());
    setTouch(window.matchMedia("(pointer: coarse)").matches);
    let disposed = false;
    import("@/lib/game/engine")
      .then(({ createGame }) => {
        if (disposed) return;
        game.current = createGame({
          canvas: canvasRef.current,
          hudRoot: hudRef.current,
          onReady: () => setScreen("menu"),
          onPauseChange: (paused) => setScreen(paused ? "paused" : "race"),
          onFinish: (r) => {
            setResult(r);
            setScreen("finished");
          },
        });
        setRecords(game.current.records());
      })
      .catch((e) => setError(String(e?.message ?? e)));
    return () => {
      disposed = true;
      game.current?.destroy();
      game.current = null;
    };
  }, []);

  const startRace = useCallback(() => {
    if (!game.current) return;
    game.current.start(settings);
    setResult(null);
    setScreen("race");
  }, [settings]);

  const toMenu = useCallback(() => {
    game.current?.quit();
    game.current?.preview(settings.trackId);
    setRecords(game.current?.records() ?? {});
    setScreen("menu");
  }, [settings.trackId]);

  // Enter starts / restarts from the menu and results screens.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Enter") return;
      if (screen === "menu") startRace();
      else if (screen === "finished") startRace();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, startRace]);

  const changeSettings = (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (patch.trackId) game.current?.preview(patch.trackId);
    if (patch.carId) game.current?.previewCar(patch.carId);
    if (patch.quality) game.current?.setQuality(patch.quality);
    try {
      localStorage.setItem("neonSurge.settings", JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const inRace = screen === "race" || screen === "paused";

  return (
    <>
      <canvas ref={canvasRef} id="gameCanvas" aria-label="Neon Surge 3D racing game" />
      <div className="vignette" aria-hidden="true" />
      <div className="speed-lines" aria-hidden="true" />
      <Hud ref={hudRef} visible={inRace} />
      {touch && screen === "race" && <TouchControls game={game} />}

      {screen === "loading" && (
        <div className="loading">
          <div className="loading-logo">NEON <span>SURGE</span></div>
          <div className="loading-bar"><div /></div>
          <p>{error ? `Could not start WebGL: ${error}` : "Building the city…"}</p>
        </div>
      )}
      {screen === "menu" && <Menu settings={settings} onChange={changeSettings} onStart={startRace} records={records} />}
      {screen === "paused" && (
        <Pause onResume={() => game.current?.resume()} onRestart={startRace} onQuit={toMenu} />
      )}
      {screen === "finished" && result && <Results result={result} onRestart={startRace} onMenu={toMenu} />}
    </>
  );
}
