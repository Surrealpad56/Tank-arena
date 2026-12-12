/* ==========================================================================
   ARENA-CONTROLS.JS — Clavier, souris, commandes tactiles.
   ========================================================================== */
console.log("[TankArena] chargement : arena-controls.js");

const Input = { up: false, down: false, left: false, right: false, brake: false, fire: false, firePrev: false, repair: false, repairPrev: false, sprint: false, crouch: false, jump: false, joy: { active: false, x: 0, y: 0, id: null }, look: { id: null, x: 0, y: 0 } };
const Game = { paused: true, started: false, canvas: null };

function setPaused(p) {
  if (p === Game.paused) return;
  if (p && typeof Net !== "undefined" && Net.on) return;
  Game.paused = p; HUD.showPause(p);
  if (p) { Input.fire = false; if (document.pointerLockElement) document.exitPointerLock(); }
}
function lockPointer() { if (typeof mobileMode !== "undefined" && mobileMode) return; try { const r = Game.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (e) { } }

function setupControls(canvas) {
  Game.canvas = canvas;
  const setKey = (code, v) => {
    switch (code) {
      case "KeyW": case "ArrowUp": Input.up = v; break;
      case "KeyS": case "ArrowDown": Input.down = v; break;
      case "KeyA": case "ArrowLeft": Input.left = v; break;
      case "KeyD": case "ArrowRight": Input.right = v; break;
      case "Space": Input.brake = v; break;
      case "KeyR": Input.repair = v; break;
    }
  };
  window.addEventListener("keydown", e => {
    if (typeof audioCtx !== "undefined" && audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    if (e.code === "Escape" || e.code === "KeyH") {
      if (typeof gameOver !== "undefined" && !gameOver && Game.started) {
        if (e.code === "KeyH" || !document.pointerLockElement) setPaused(!Game.paused);
      }
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (Game.paused) return;
    setKey(e.code, true);
    if (e.repeat) return;
    const inf = typeof Infantry !== "undefined" && Infantry.enabled;
    if (inf && e.code === "KeyF") { if (typeof InfantryFoot !== "undefined") InfantryFoot.toggle(); return; }
    if (inf && !Infantry.inVehicle) {                       // à pied : touches du fantassin uniquement
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") Input.sprint = true;
      else if (e.code === "ControlLeft" || e.code === "ControlRight") Input.crouch = true;
      else if (e.code === "Space") Input.jump = true;
      else if (e.code === "KeyR") Infantry.reload();
      else if (e.code === "KeyE") { if (typeof InfantryFoot !== "undefined") InfantryFoot.tryPickup(); }
      else if (e.code === "KeyC") Infantry.toggleCamera();
      else if (e.code === "KeyZ") { if (typeof InfantryFoot !== "undefined") InfantryFoot.toggleProne(); }
      else if (e.code === "KeyG") { if (Infantry.throwGrenade) Infantry.throwGrenade(); }
      else if (e.code === "KeyQ") { if (typeof InfantryFoot !== "undefined") InfantryFoot.heal(); }
      else if (e.code === "Digit1" || e.code === "Numpad1") Infantry.switchWeapon(0);
      else if (e.code === "Digit2" || e.code === "Numpad2") Infantry.switchWeapon(1);
      else if (e.code === "KeyV") Cam.setSniper(!(Infantry.foot && Infantry.foot.ads));
      else if (e.code === "KeyM") { const m = document.getElementById("mini"); if (m) m.classList.toggle("big"); }
      return;
    }
    if (typeof localTank === "undefined" || !localTank) return;
    if (e.code === "KeyQ") localTank.gear = Math.max(-2, localTank.gear - 1);
    else if (e.code === "KeyE") localTank.gear = Math.min(6, localTank.gear + 1);
    else if ((e.code === "Digit1" || e.code === "Numpad1") && typeof switchAmmo === "function") switchAmmo(selectedAmmos[0]);
    else if ((e.code === "Digit2" || e.code === "Numpad2") && typeof switchAmmo === "function") switchAmmo(selectedAmmos[1]);
    else if (e.code === "KeyX") { if (localTank.int && typeof Dmg !== "undefined") Dmg.extinguish(localTank); }
    else if (e.code === "KeyV") Cam.setSniper(!Cam.sniper);
    else if (e.code === "KeyM") { const m = document.getElementById("mini"); if (m) m.classList.toggle("big"); }
  });
  window.addEventListener("keyup", e => {
    setKey(e.code, false);
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") Input.sprint = false;
    if (e.code === "ControlLeft" || e.code === "ControlRight") Input.crouch = false;
  });
  window.addEventListener("blur", () => {
    Input.up = Input.down = Input.left = Input.right = Input.brake = Input.fire = Input.repair = false;
    Input.sprint = false; Input.crouch = false; Input.jump = false;
  });
  document.addEventListener("pointerlockchange", () => {
    Cam.locked = document.pointerLockElement === canvas;
    if (!Cam.locked && Game.started && typeof gameOver !== "undefined" && !gameOver && !mobileMode && !Game.paused) setPaused(true);
  });
  document.addEventListener("mousemove", e => { if (Cam.locked && !Game.paused) Cam.look(e.movementX || 0, e.movementY || 0); });
  canvas.addEventListener("mousedown", e => {
    if (typeof audioCtx !== "undefined" && audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    if (Game.paused || mobileMode) return;
    if (!Cam.locked) { lockPointer(); return; }
    if (typeof Infantry !== "undefined" && Infantry.enabled && !Infantry.inVehicle && !Infantry.dead) {
      if (e.button === 0) Input.fire = true; else if (e.button === 2) Cam.setSniper(!(Infantry.foot && Infantry.foot.ads));
      return;
    }
    if (e.button === 0) Input.fire = true; else if (e.button === 2) Cam.setSniper(!Cam.sniper);
  });
  window.addEventListener("mouseup", e => { if (e.button === 0) Input.fire = false; });
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  canvas.addEventListener("wheel", e => { e.preventDefault(); if (!Game.paused) Cam.zoom(e.deltaY > 0 ? 1.2 : -1.2); }, { passive: false });
  const br = document.getElementById("b-resume");
  if (br) br.onclick = () => { setPaused(false); Game.started = true; lockPointer(); };
  const bq = document.getElementById("b-quit");
  if (bq) bq.onclick = () => { location.href = "lobby.html"; };
  setupTouch();
}

function setupTouch() {
  const joy = document.getElementById("joy");
  if (!joy) return;
  // Afficher automatiquement les commandes tactiles sur mobile / écran tactile
  try {
    if (window.matchMedia && (matchMedia("(pointer: coarse)").matches || matchMedia("(hover: none)").matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent))) {
      mobileMode = true;
      document.body.classList.add("touch");
      const touchEl = document.getElementById("touch");
      if (touchEl) touchEl.classList.remove("hidden");
    }
  } catch (e) { }
  const knob = joy.firstElementChild, R = 55;
  if (!knob) return;
  const hit = (id, fn) => {
    const b = document.getElementById(id);
    if (!b) return;
    b.addEventListener("touchstart", e => { e.preventDefault(); fn(true); }, { passive: false });
    b.addEventListener("touchend", e => { e.preventDefault(); fn(false); }, { passive: false });
    b.addEventListener("touchcancel", e => { e.preventDefault(); fn(false); }, { passive: false });
  };
  hit("t-fire", v => Input.fire = v);
  hit("t-snipe", v => { if (v) Cam.setSniper(!Cam.sniper); });
  hit("t-repair", v => {
    const b = document.getElementById("t-repair");
    if (v && typeof localTank !== "undefined" && localTank && Math.abs(localTank.speed) <= 0.3 && !localTank.destroyed && !Game.paused) Input.repair = true;
    else if (!v) Input.repair = false;
    if (b) b.setAttribute("aria-pressed", String(Input.repair));
  });
  hit("t-ammo", v => { if (v && typeof localTank !== "undefined" && localTank && typeof switchAmmo === "function") switchAmmo(selectedAmmos[selectedAmmos.indexOf(localTank.currentAmmo) === 0 ? 1 : 0]); });
  hit("t-pause", v => { if (v && Game.started && typeof gameOver !== "undefined" && !gameOver) setPaused(!Game.paused); });
  hit("t-spot", v => { if (v && typeof Cam !== "undefined" && Cam.setSpot) Cam.setSpot(!Cam.spot); else if (v && typeof Cam !== "undefined") Cam.setSniper(!Cam.sniper); });
  hit("t-gear-up", v => { if (v && typeof localTank !== "undefined" && localTank) localTank.gear = Math.min(6, (localTank.gear || 0) + 1); });
  hit("t-gear-dn", v => { if (v && typeof localTank !== "undefined" && localTank) localTank.gear = Math.max(-2, (localTank.gear || 0) - 1); });
  hit("t-enter", v => {
    if (!v || typeof Infantry === "undefined" || !Infantry.enabled) return;
    if (Infantry.isInVehicle && Infantry.isInVehicle()) { if (typeof HUD !== "undefined") HUD.toast("Mode à pied indisponible pour l'instant"); }
    else if (typeof localTank !== "undefined" && localTank && !localTank.destroyed) {
      const s = Infantry.soldier || {};
      const dist = Math.hypot((localTank.x || 0) - (s.x || 0), (localTank.y || 0) - (s.y || 0));
      if (dist < 8) Infantry.enterVehicle(localTank);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { Input.fire = Input.brake = Input.repair = false; Input.joy.active = false; Input.joy.x = Input.joy.y = 0; }
  });
  const upd = t => {
    const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = t.clientX - cx, dy = t.clientY - cy; const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
    Input.joy.x = dx / R; Input.joy.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
  };
  joy.addEventListener("touchstart", e => { e.preventDefault(); const t = e.changedTouches[0]; Input.joy.active = true; Input.joy.id = t.identifier; upd(t); }, { passive: false });
  joy.addEventListener("touchmove", e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === Input.joy.id) upd(t); }, { passive: false });
  const endJoy = e => { for (const t of e.changedTouches) if (t.identifier === Input.joy.id) { Input.joy.active = false; Input.joy.x = Input.joy.y = 0; knob.style.transform = ""; } };
  joy.addEventListener("touchend", endJoy); joy.addEventListener("touchcancel", endJoy);
  const cv = document.getElementById("Game");
  if (!cv) return;
  cv.addEventListener("touchstart", e => {
    if (Game.paused) return;
    const t = e.changedTouches[0];
    if (Input.look.id === null) { Input.look.id = t.identifier; Input.look.x = t.clientX; Input.look.y = t.clientY; }
    if (!mobileMode) { mobileMode = true; document.body.classList.add("touch"); const touchEl = document.getElementById("touch"); if (touchEl) touchEl.classList.remove("hidden"); }
    e.preventDefault();
  }, { passive: false });
  cv.addEventListener("touchmove", e => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === Input.look.id) {
      Cam.look((t.clientX - Input.look.x) * 1.4, (t.clientY - Input.look.y) * 1.4);
      Input.look.x = t.clientX; Input.look.y = t.clientY;
    }
  }, { passive: false });
  const endLook = e => { for (const t of e.changedTouches) if (t.identifier === Input.look.id) Input.look.id = null; };
  cv.addEventListener("touchend", endLook); cv.addEventListener("touchcancel", endLook);
}

function applyPlayerInput() {
  if (typeof Infantry !== "undefined" && Infantry.enabled && !Infantry.inVehicle) {
    const pt = typeof localTank !== "undefined" ? localTank : null;
    if (pt && !pt.destroyed) pt.brake();                    // char vide : il s'immobilise
    return;
  }
  const t = typeof localTank !== "undefined" ? localTank : null;
  if (!t || t.destroyed || (typeof gameOver !== "undefined" && gameOver) || Game.paused) return;
  if (Input.joy.active && mobileMode) {
    const j = Input.joy;
    if (Math.abs(j.y) > 0.15) t.drive(-j.y, Math.abs(j.x) > 0.15 ? j.x * (j.y > 0 ? -1 : 1) : 0);
    else if (Math.abs(j.x) > 0.15) t.rotate(j.x);
  }
  if (Input.up) t.move(1);
  if (Input.down) { if (t.speed > 0.05) t.brake(); else t.move(-1); }
  if (Input.brake) t.brake();
  if (Input.left) t.rotate(-1);
  if (Input.right) t.rotate(1);
  const repairBtn = document.getElementById("t-repair");
  const canRepair = Math.abs(t.speed) <= 0.3 && !t.destroyed && !Game.paused;
  if (repairBtn) {
    repairBtn.disabled = !canRepair;
    repairBtn.classList.toggle("is-disabled", !canRepair);
    repairBtn.setAttribute("aria-disabled", String(!canRepair));
  }
  const repairPressed = Input.repair && !Input.repairPrev;
  Input.repairPrev = Input.repair;
  if (repairPressed && canRepair) t.repair();
  if (Input.fire) {
    if (typeof VehicleMG !== "undefined" && VehicleMG.enabled && t._activeMG !== undefined && t._activeMG >= 0) VehicleMG.fire(t);
    else t.fire();
  }
}
