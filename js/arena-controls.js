/* ==========================================================================
   ARENA-CONTROLS.JS — Clavier / souris / tactile + visee fantassin
   ========================================================================== */
console.log("[TankArena] chargement : arena-controls.js");

const Input = { up: false, down: false, left: false, right: false, brake: false, fire: false, firePrev: false, repair: false, repairPrev: false, sprint: false, crouch: false, jump: false, joy: { active: false, x: 0, y: 0, id: null }, look: { id: null, x: 0, y: 0 } };
const Game = { paused: true, started: false, canvas: null };

function setPaused(p) {
  if (p === Game.paused) return;
  if (p && typeof Net !== "undefined" && Net.on) return;
  Game.paused = p; if (typeof HUD !== "undefined") HUD.showPause(p);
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
      case "ShiftLeft": case "ShiftRight": Input.sprint = v; break;
      case "ControlLeft": case "ControlRight": Input.crouch = v; break;
    }
  };
  window.addEventListener("keydown", e => {
    if (typeof audioCtx !== "undefined" && audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    if (e.code === "Escape" || e.code === "KeyH") {
      if (typeof gameOver !== "undefined" && !gameOver && Game.started) setPaused(!Game.paused);
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (Game.paused) return;
    setKey(e.code, true);
    if (e.repeat) return;

    if (typeof Infantry !== "undefined" && Infantry.enabled) {
      if (e.code === "Space") Input.jump = true;
      else if (e.code === "KeyC") Infantry.toggleCamera();
      else if (e.code === "KeyR" && !Infantry.inVehicle) Infantry.reload();
      else if (e.code === "Digit1" || e.code === "Numpad1") Infantry.switchWeapon(0);
      else if (e.code === "Digit2" || e.code === "Numpad2") Infantry.switchWeapon(1);
    }
    if (e.code === "KeyE" && !e.repeat && typeof Infantry !== "undefined" && Infantry.enabled) {
      if (Infantry.isInVehicle()) Infantry.exitVehicle();
      else if (typeof localTank !== "undefined" && localTank && !localTank.destroyed && Infantry.soldier) {
        const dist = Math.hypot(localTank.x - Infantry.soldier.x, localTank.y - Infantry.soldier.y);
        if (dist < 6) Infantry.enterVehicle(localTank);
      }
      return;
    }
    if (typeof localTank === "undefined" || !localTank) return;
    if (e.code === "KeyV") Cam.setSniper(!Cam.sniper);
    else if (e.code === "KeyM") { const m = document.getElementById("mini"); if (m) m.classList.toggle("big"); }
  });
  window.addEventListener("keyup", e => {
    setKey(e.code, false);
    if (e.code === "Space") Input.jump = false;
  });
  window.addEventListener("blur", () => {
    Input.up = Input.down = Input.left = Input.right = Input.brake = Input.fire = Input.repair = false;
    Input.sprint = false; Input.crouch = false; Input.jump = false;
  });

  document.addEventListener("pointerlockchange", () => {
    Cam.locked = document.pointerLockElement === canvas;
    if (!Cam.locked && Game.started && typeof gameOver !== "undefined" && !gameOver && !(typeof mobileMode !== "undefined" && mobileMode) && !Game.paused) setPaused(true);
  });
  document.addEventListener("mousemove", e => { if (Cam.locked && !Game.paused) Cam.look(e.movementX || 0, e.movementY || 0); });
  canvas.addEventListener("mousedown", e => {
    if (typeof audioCtx !== "undefined" && audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    if (Game.paused || (typeof mobileMode !== "undefined" && mobileMode)) return;
    if (!Cam.locked) { lockPointer(); return; }
    if (typeof Infantry !== "undefined" && Infantry.enabled && !Infantry.inVehicle && !Infantry.dead) {
      if (e.button === 0) Infantry.fire();
      else if (e.button === 2 && typeof Infantry.setAim === "function") Infantry.setAim(!Infantry.aiming);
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
  if (typeof setupTouch === "function") setupTouch();
  else {
    // setupTouch minimal null-safe
    const joy = document.getElementById("joy");
    if (joy && joy.firstElementChild) {
      /* laisse le setupTouch complet si present plus bas dans le fichier original */
    }
  }
}

function setupTouch() {
  const joy = document.getElementById("joy");
  if (!joy) return;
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
  hit("t-repair", v => { Input.repair = !!v; });
  hit("t-ammo", v => { });
  hit("t-pause", v => { if (v && Game.started) setPaused(!Game.paused); });
  const upd = t => {
    const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = t.clientX - cx, dy = t.clientY - cy; const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
    Input.joy.x = dx / R; Input.joy.y = dy / R; knob.style.transform = "translate(" + dx + "px," + dy + "px)";
  };
  joy.addEventListener("touchstart", e => { e.preventDefault(); const t = e.changedTouches[0]; Input.joy.active = true; Input.joy.id = t.identifier; upd(t); }, { passive: false });
  joy.addEventListener("touchmove", e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === Input.joy.id) upd(t); }, { passive: false });
  const endJoy = e => { for (const t of e.changedTouches) if (t.identifier === Input.joy.id) { Input.joy.active = false; Input.joy.x = Input.joy.y = 0; knob.style.transform = ""; } };
  joy.addEventListener("touchend", endJoy); joy.addEventListener("touchcancel", endJoy);
}

function applyPlayerInput() {
  if (typeof Infantry !== "undefined" && Infantry.enabled && !Infantry.inVehicle) {
    Infantry.update(typeof STEP !== "undefined" ? STEP : 1/60, Input);
    if (Input.fire && !Input.firePrev) Infantry.fire();
    Input.firePrev = Input.fire;
    return;
  }
  const t = typeof localTank !== "undefined" ? localTank : null;
  if (!t || t.destroyed || (typeof gameOver !== "undefined" && gameOver) || Game.paused) return;
  if (Input.up) t.move(1);
  if (Input.down) { if (t.speed > 0.05) t.brake(); else t.move(-1); }
  if (Input.brake) t.brake();
  if (Input.left) t.rotate(-1);
  if (Input.right) t.rotate(1);
  if (Input.fire) t.fire();
}
