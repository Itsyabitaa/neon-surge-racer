"use client";

import { forwardRef } from "react";

// Static HUD markup. The engine writes into these nodes directly every frame
// (via data-hud attributes) so React never re-renders during a race.
const Hud = forwardRef(function Hud({ visible }, ref) {
  return (
    <div ref={ref} id="hud" className={visible ? "" : "hidden"} aria-live="polite">
      <section className="hud-top-left panel">
        <div className="position-row">
          <div className="position">
            <span data-hud="position">8</span>
            <small data-hud="total">/ 8</small>
          </div>
          <div className="race-clock">
            <span>TIME</span>
            <strong data-hud="raceTime">0:00.00</strong>
            <span className="lap-times">LAP <b data-hud="lapTime">--</b></span>
            <span className="lap-times">BEST <b data-hud="bestLap">--</b></span>
          </div>
        </div>
        <div className="lap">LAP <strong data-hud="lap">1 / 3</strong></div>
        <div className="progress-track" aria-hidden="true"><div data-hud="progress" className="progress-fill" /></div>
        <div data-hud="message" className="race-message" />
      </section>

      <section className="hud-standings panel" aria-label="Race standings">
        <div className="panel-title">STANDINGS</div>
        <ol data-hud="standings" className="standings" />
      </section>

      <section className="hud-top-right panel">
        <div className="panel-title minimap-title" data-hud="minimapTitle">TRACK</div>
        <canvas data-hud="minimap" className="minimap" width="170" height="170" />
        <div className="health-row">
          <span>ARMOR</span>
          <div className="health-track"><div data-hud="healthBar" className="health-fill" /></div>
          <strong data-hud="healthValue">100</strong>
        </div>
      </section>

      <section className="hud-bottom-left panel">
        <div className="powerup-title">WEAPONS <span>Q cycle · F fire · G fire back</span></div>
        <div data-hud="powerups" className="powerups" />
      </section>

      <section className="hud-bottom-right panel speed-panel">
        <div><strong data-hud="speed">0</strong><span> km/h</span></div>
        <div className="speed-track" aria-hidden="true"><div data-hud="speedBar" className="speed-fill" /></div>
        <small data-hud="gear">READY</small>
        <div className="overdrive" data-hud="overdrive">
          <div className="overdrive-label"><span>OVERDRIVE</span><b>E</b></div>
          <div className="overdrive-track"><div data-hud="overdriveBar" className="overdrive-fill" /></div>
        </div>
      </section>

      <section className="style-meter" aria-label="Style score">
        <div className="style-score"><span data-hud="styleScore">0</span><small>STYLE</small></div>
        <div data-hud="combo" className="combo" />
        <div data-hud="driftMeter" className="drift-meter"><div /></div>
      </section>

      <div data-hud="toasts" className="toasts" />
      <div data-hud="reticle" className="lock-reticle hidden"><span /></div>
      <div data-hud="incoming" className="incoming hidden">⚠ INCOMING</div>
      <div data-hud="center" className="center-message" />
      <div data-hud="damage" className="damage-flash" />
    </div>
  );
});

export default Hud;
