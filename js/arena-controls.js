/* ==========================================================================
   ARENA-CONTROLS.JS — Entrées clavier / souris / tactile.
   ========================================================================== */
console.log("[TankArena] chargement : arena-controls.js");

/* ───── État des entrées ───── */
const Input = { up: false, down: false, left: false, right: false, brake: false, fire: false, firePrev: false, repair: false, repairPrev: false, sprint: false, crouch: false, jump: false, joy: { active: false, x: 0, y: 0, id: null }, look: { id: null, x: 0, y: 0 } };

function setupControls(canvas) {
  const map = {
    KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down",
    KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
    Space: "brake", KeyR: "repair", ShiftLeft: "sprint", ShiftRight: "sprint",
    ControlLeft: "crouch", ControlRight: "crouch", KeyC: "crouch", KeyV: "jump"
  };
  window.addEventListener("keydown", e => {
    if (e.code === "Escape") { if (Game.started && !gameOver) setPaused(!Game.paused); return; }
    if (e.code === "KeyH") { if (Game.started && !gameOver) setPaused(!Game.paused); return; }
    if (e.code === "KeyM") { const m = document.getElementById("mini"); if (m) m.classList.toggle("big"); return; }
    if (e.code === "Digit1") { if (localTank) switchAmmo(selectedAmmos[0]); return; }
    if (e.code === "Digit2") { if (localTank) switchAmmo(selectedAmmos[1]); return; }
    if (e.code === "KeyT") { /* spot */ return; }
    if (e.code === "KeyK" && ARENA_CFG.mode === "test") { location.reload(); return; }
    const k = map[e.code]; if (k) { Input[k] = true; e.preventDefault(); }
  });
  window.addEventListener("keyup", e => { const k = map[e.code]; if (k) Input[k] = false; });

  const lockPointer = () => { if (!mobileMode && canvas.requestPointerLock) canvas.requestPointerLock(); };
  document.addEventListener("pointerlockchange", () => { Cam.locked = document.pointerLockElement === canvas; });
  canvas.addEventListener("click", () => { if (!Cam.locked && !mobileMode) lockPointer(); });
  window.addEventListener("mousemove", e => {
    if (!Cam.locked || Game.paused) return;
    Cam.look(e.movementX, e.movementY);
  });
  canvas.addEventListener("mousedown", e => {
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    if (Game.paused || mobileMode) return;
    if (!Cam.locked) { lockPointer(); return; }
    if (typeof Infantry !== "undefined" && Infantry.enabled && !Infantry.inVehicle && !Infantry.dead) {
      if (e.button === 0) Infantry.fire();
      return;
    }
    if (e.button === 0) Input.fire = true; else if (e.button === 2) Cam.setSniper(!Cam.sniper);
  });
  window.addEventListener("mouseup", e => { if (e.button === 0) Input.fire = false; });
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  canvas.addEventListener("wheel", e => { e.preventDefault(); if (!Game.paused) Cam.zoom(e.deltaY > 0 ? 1.2 : -1.2); }, { passive: false });

  document.getElementById("b-resume").onclick = () => { setPaused(false); Game.started = true; lockPointer(); if (audioCtx && audioCtx.state === "suspended") audioCtx.resume(); };
  document.getElementById("b-quit").onclick = () => { location.href = "lobby.html"; };
  setupTouch();
}

/* ───── Tactile ───── */
function setupTouch() {
  const joy = document.getElementById("joy");
  if (!joy) return; // UI tactile absente (desktop / HTML incomplet)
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
    if (v && localTank && Math.abs(localTank.speed) <= 0.3 && !localTank.destroyed && !Game.paused) Input.repair = true;
    else if (!v) Input.repair = false;
    if (b) b.setAttribute("aria-pressed", String(Input.repair));
  });
  hit("t-ammo", v => { if (v && localTank) switchAmmo(selectedAmmos[selectedAmmos.indexOf(localTank.currentAmmo) === 0 ? 1 : 0]); });
  hit("t-pause", v => { if (v && Game.started && !gameOver) setPaused(!Game.paused); });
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
    if (e.target.closest && e.target.closest("#touch")) return;
    e.preventDefault();
    const t = e.changedTouches[0]; Input.look.id = t.identifier; Input.look.x = t.clientX; Input.look.y = t.clientY;
  }, { passive: false });
  cv.addEventListener("touchmove", e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === Input.look.id) { Cam.look((t.clientX - Input.look.x) * 1.4, (t.clientY - Input.look.y) * 1.4); Input.look.x = t.clientX; Input.look.y = t.clientY; } }, { passive: false });
  const endLook = e => { for (const t of e.changedTouches) if (t.identifier === Input.look.id) Input.look.id = null; };
  cv.addEventListener("touchend", endLook); cv.addEventListener("touchcancel", endLook);
}

function applyPlayerInput() {
  if (typeof Infantry !== "undefined" && Infantry.enabled && !Infantry.inVehicle) {
    Infantry.update(STEP, Input);
    if (Input.fire && !Input.firePrev) Infantry.fire();
    Input.firePrev = Input.fire;
    return;
  }
  const t = localTank;
  if (!t || t.destroyed || gameOver || (Game.paused)) { return; }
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
    repairBtn.title = canRepair ? "Appuyez sur R pour réparer" : "Réparation indisponible pendant le mouvement";
  }
  const repairPressed = Input.repair && !Input.repairPrev;
  Input.repairPrev = Input.repair;
  if (repairPressed && canRepair) t.repair();
  if (Input.fire) {
    if (typeof VehicleMG !== "undefined" && VehicleMG.enabled && t._activeMG !== undefined && t._activeMG >= 0) VehicleMG.fire(t);
    else t.fire();
  }
}

function setPaused(on) {
  Game.paused = on;
  HUD.showPause(on);
  if (on && document.pointerLockElement) document.exitPointerLock();
}

function switchAmmo(k) {
  if (!localTank || !k) return;
  localTank.currentAmmo = k;
}
