/* ==========================================================================
   EDITOR-CAD-APP.JS — Application CAO principale
   Rendu Three.js, esquisse interactive par clic, extrusion 3D réelle,
   liaison avec l'UI et export vers tank-models.js.
   ========================================================================== */
(function () {
  "use strict";
  const CAD = window.TankCAD;
  const UI = window.EditorUI;

  /* ── État global ── */
  let scene, camera, renderer, raycaster, mouse;
  let part = null;
  let meshes = {};      // id feature -> Three.Mesh
  let sketchLines = []; // lignes d'esquisse en cours (Three.Line)
  let sketchPoints = []; // points visuels (Three.Mesh)
  let sketchCirclePreview = null;
  let currentSketch = null;
  let sketchTool = "line"; // line, circle, rect, arc, polygon
  let sketchPts = [];      // points de l'esquisse en cours (V2)
  let isDragging = false;
  let lastMouse = { x: 0, y: 0 };
  let planeHelper = null;  // plan XY visuel au sol

  /* ── Initialisation ── */
  function init() {
    const canvas = document.getElementById("cad-canvas");
    if (!canvas) return;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0d14);
    scene.fog = new THREE.Fog(0x0a0d14, 20, 200);

    camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    camera.position.set(40, 40, 40);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;

    const hemi = new THREE.HemisphereLight(0x8899aa, 0x223344, 0.6);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 0.9);
    dir.position.set(10, 20, 10);
    dir.castShadow = true;
    scene.add(dir);

    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    // Plan XY au sol (visuel pour l'esquisse)
    const planeGeo = new THREE.PlaneGeometry(1000, 1000);
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0x11151c,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    planeHelper = new THREE.Mesh(planeGeo, planeMat);
    planeHelper.rotation.x = -Math.PI / 2;
    planeHelper.position.y = 0.01;
    planeHelper.name = "sketchPlane";
    scene.add(planeHelper);

    // Grille au sol
    const grid = new THREE.GridHelper(1000, 100, 0x334455, 0x1a222c);
    grid.position.y = 0.02;
    scene.add(grid);

    part = CAD.createPart("part_1", "Char principal");
    app = {
      part,
      startSketch: (plane) => startSketch(plane),
      setSketchTool: (tool) => { sketchTool = tool; },
      extrudeSelected: () => extrudeSelected(),
      revolveSelected: () => revolveSelected(),
      holeSelected: () => holeSelected(),
      openMaterialPicker: () => openMaterialPicker(),
      saveDesign: () => saveDesign(),
      exportToTankModel: () => exportToTankModel(),
      onEdit: () => onEdit(),
      selectObject: (id, type) => { /* sélectionné dans l'UI */ }
    };

    UI.init(app);
    render();
    bindEvents();
    window.addEventListener("resize", onResize);
  }

  /* ── Esquisse ── */
  function startSketch(plane) {
    const id = "sketch_" + Math.random().toString(36).slice(2, 6);
    currentSketch = CAD.createSketch(id, plane);
    part.addSketch(currentSketch);
    sketchPts = [];
    clearSketchPreview();
    UI.setSelected(id, "sketch");
    UI.setStatus("Esquisse créée. Cliquez dans la vue pour placer des points.");
    onEdit();
  }

  function setSketchTool(tool) {
    sketchTool = tool;
  }

  function clearSketchPreview() {
    sketchLines.forEach(l => scene.remove(l));
    sketchPoints.forEach(p => scene.remove(p));
    if (sketchCirclePreview) scene.remove(sketchCirclePreview);
    sketchLines = [];
    sketchPoints = [];
    sketchCirclePreview = null;
  }

  function addSketchPoint(x, y) {
    sketchPts.push({ x, y });
    const id = "pt_" + sketchPts.length;
    const pt = CAD.createPoint(id, x, y);
    currentSketch.addEntity(pt);

    // Marqueur visuel
    const geo = new THREE.SphereGeometry(0.25, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff9d2b });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0.02, y);
    mesh.name = "sketchPt_" + id;
    scene.add(mesh);
    sketchPoints.push(mesh);

    // Ligne vers le point précédent
    if (sketchPts.length > 1) {
      const prev = sketchPts[sketchPts.length - 2];
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(prev.x, 0.02, prev.y),
        new THREE.Vector3(x, 0.02, y)
      ]);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x4db4ff }));
      line.name = "sketchLine_" + id;
      scene.add(line);
      sketchLines.push(line);

      // Entité ligne dans l'esquisse
      const lineId = "line_" + sketchPts.length;
      currentSketch.addEntity(CAD.createLine(lineId, prev, { x, y }));
    }

    UI.renderFeatureTree();
    onEdit();
  }

  function closeSketch() {
    if (!currentSketch || sketchPts.length < 3) {
      UI.setStatus("Il faut au moins 3 points pour fermer une esquisse.");
      return;
    }
    // Ligne de fermeture
    const first = sketchPts[0];
    const last = sketchPts[sketchPts.length - 1];
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(last.x, 0.02, last.y),
      new THREE.Vector3(first.x, 0.02, first.y)
    ]);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x4db4ff }));
    line.name = "sketchLine_close";
    scene.add(line);
    sketchLines.push(line);

    currentSketch.addEntity(CAD.createLine("line_close", last, first));
    currentSketch.closed = true;
    UI.setStatus("Esquisse fermée. Vous pouvez maintenant l'extruder.");
    onEdit();
  }

  function clearSketch() {
    if (!currentSketch) return;
    sketchLines.forEach(l => scene.remove(l));
    sketchPoints.forEach(p => scene.remove(p));
    if (sketchCirclePreview) scene.remove(sketchCirclePreview);
    sketchLines = [];
    sketchPoints = [];
    sketchCirclePreview = null;
    sketchPts = [];
    part.sketches = part.sketches.filter(s => s.id !== currentSketch.id);
    currentSketch = null;
    UI.renderFeatureTree();
    onEdit();
  }

  /* ── Features 3D ── */
  function extrudeSelected() {
    if (!currentSketch || !currentSketch.closed) {
      UI.setStatus("Fermez d'abord l'esquisse avant d'extruder.");
      return;
    }
    const dist = prompt("Distance d'extrusion (mm) :", "50");
    if (dist === null) return;
    const d = parseFloat(dist);
    if (isNaN(d)) return;

    const id = "feat_" + Math.random().toString(36).slice(2, 6);
    const feat = CAD.createExtrude(id, currentSketch.id, d);
    part.addFeature(feat);

    // Créer le mesh Three.js
    const shape = new THREE.Shape();
    const pts = sketchPts;
    if (pts.length > 0) {
      shape.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y);
      shape.lineTo(pts[0].x, pts[0].y); // fermer
    }
    const extrudeSettings = {
      depth: d,
      bevelEnabled: false
    };
    const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geo.translate(0, 0, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x44525c,
      metalness: 0.4,
      roughness: 0.6
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = 0;
    mesh.name = "feat_" + id;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes[id] = mesh;

    // Masquer l'esquisse 2D après extrusion (optionnel, on la garde pour référence)
    sketchLines.forEach(l => l.visible = false);
    sketchPoints.forEach(p => p.visible = false);

    UI.setSelected(id, "feature");
    UI.setStatus("Extrusion créée. Distance : " + d + " mm.");
    onEdit();
  }

  function revolveSelected() {
    UI.setStatus("Révolution : à implémenter.");
  }

  function holeSelected() {
    UI.setStatus("Percer : à implémenter.");
  }

  /* ── Sélection d'objet (depuis l'UI) ── */
  app.selectObject = function (id, type) {
    // Mise en surbrillance optionnelle
    if (meshes[id]) {
      // déjà géré par le clic dans l'UI
    }
  };

  /* ── Édition / sauvegarde / export ── */
  function onEdit() {
    UI.renderFeatureTree();
    UI.renderProperties();
  }

  function openMaterialPicker() {
    UI.setStatus("Sélecteur de matériau (à implémenter).");
  }

  function saveDesign() {
    const data = part.toJSON();
    localStorage.setItem("tankCAD_" + part.id, JSON.stringify(data));
    UI.setStatus("Conception enregistrée localement.");
  }

  function exportToTankModel() {
    const modelParts = part.exportToTankModel();
    const blob = new Blob([JSON.stringify(modelParts, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "char_modele.json";
    a.click();
    URL.revokeObjectURL(url);
    UI.setStatus("Modèle exporté vers char_modele.json.");
  }

  /* ── Interaction souris ── */
  function bindEvents() {
    const canvas = document.getElementById("cad-canvas");
    canvas.addEventListener("mousedown", onMouseDown);
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", e => e.preventDefault());
  }

  function getMouseWorldXY(e) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - rect.left) / rect.width * 2 - 1;
    mouse.y = -(e.clientY - rect.top) / rect.height * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02);
    const target = new THREE.Vector3();
    raycaster.ray.intersectPlane(plane, target);
    return target;
  }

  let canvas = null;

  function onMouseDown(e) {
    canvas = document.getElementById("cad-canvas");
    if (e.button !== 0) return;
    isDragging = true;
    lastMouse.x = e.clientX;
    lastMouse.y = e.clientY;

    if (currentSketch && sketchTool !== null) {
      const pt = getMouseWorldXY(e);
      if (sketchTool === "line") {
        addSketchPoint(pt.x, pt.z);
      } else if (sketchTool === "circle") {
        if (sketchPts.length === 0) {
          sketchPts.push({ x: pt.x, y: pt.z });
          addSketchPoint(pt.x, pt.z);
        } else {
          const c = sketchPts[0];
          const r = Math.hypot(pt.x - c.x, pt.z - c.y);
          // cercle : on ajoute un point sur la circonférence pour définir le rayon
          // mais on veut un cercle parfait. On utilise le premier point comme centre,
          // le second pour le rayon.
          // Pour simplifier, on crée le cercle directement.
          const circle = CAD.createCircle("circ_" + sketchPts.length, c, r);
          currentSketch.addEntity(circle);

          // Visuel
          const geo = new THREE.RingGeometry(r - 0.1, r + 0.1, 32);
          const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x4db4ff, side: THREE.DoubleSide }));
          mesh.position.set(c.x, 0.02, c.y);
          mesh.rotation.x = -Math.PI / 2;
          scene.add(mesh);
          sketchPoints.push(mesh);

          UI.setStatus("Cercle créé. Rayon : " + r.toFixed(1) + " mm.");
          onEdit();
        }
      } else if (sketchTool === "rect") {
        if (sketchPts.length === 0) {
          sketchPts.push({ x: pt.x, y: pt.z });
          addSketchPoint(pt.x, pt.z);
        } else {
          const c = sketchPts[0];
          const rect = CAD.createRect("rect_" + sketchPts.length, c, pt);
          currentSketch.addEntity(rect);

          // Visuel : 4 lignes
          const pts = [
            { x: c.x, y: c.y },
            { x: pt.x, y: c.y },
            { x: pt.x, y: pt.y },
            { x: c.x, y: pt.y },
            { x: c.x, y: c.y }
          ];
          for (let i = 0; i < pts.length - 1; i++) {
            const geo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(pts[i].x, 0.02, pts[i].y),
              new THREE.Vector3(pts[i + 1].x, 0.02, pts[i + 1].y)
            ]);
            const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x4db4ff }));
            scene.add(line);
            sketchLines.push(line);
          }
          UI.setStatus("Rectangle créé.");
          onEdit();
        }
      } else if (sketchTool === "polygon") {
        addSketchPoint(pt.x, pt.z);
      }
    }
  }

  function onMouseMove(e) {
    if (!isDragging) return;
    const dx = e.clientX - lastMouse.x;
    const dy = e.clientY - lastMouse.y;
    // Orbit simple si pas en train de dessiner une ligne active
    if (!currentSketch || sketchTool === "circle" || sketchTool === "rect") {
      camera.position.x += dx * 0.1;
      camera.position.y -= dy * 0.1;
      camera.lookAt(0, 0, 0);
    }
    lastMouse.x = e.clientX;
    lastMouse.y = e.clientY;
  }

  function onMouseUp() {
    isDragging = false;
  }

  function onWheel(e) {
    e.preventDefault();
    const zoom = e.deltaY > 0 ? 1.1 : 0.9;
    camera.position.multiplyScalar(zoom);
    camera.lookAt(0, 0, 0);
  }

  function onResize() {
    const canvas = document.getElementById("cad-canvas");
    if (!canvas) return;
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
  }

  function render() {
    requestAnimationFrame(render);
    renderer.render(scene, camera);
  }

  init();
})();
