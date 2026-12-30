/* ==========================================================================
   EDITOR-CAD-APP.JS — Application CAO principale
   Lie le noyau CAD, l'interface utilisateur et le rendu Three.js.
   Gère le chargement paresseux (lazy loading) de l'intérieur des pièces.
   ========================================================================== */
(function () {
  "use strict";
  const CAD = window.TankCAD;
  const UI = window.EditorUI;

  let scene, camera, renderer, raycaster, mouse;
  let part = null;
  let meshes = {};
  let sketchMeshes = [];
  let currentSketch = null;
  let isDragging = false;
  let lastMouse = { x: 0, y: 0 };

  let interiorLoaded = false;
  let exteriorOnly = true;

  function init() {
    const canvas = document.getElementById("cad-canvas");
    if (!canvas) return;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0d14);
    scene.fog = new THREE.Fog(0x0a0d14, 20, 200);

    camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    camera.position.set(30, 30, 30);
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

    part = CAD.createPart("part_1", "Char principal");
    let app = {
      part,
      startSketch: (plane) => startSketch(plane),
      addFeature: (type) => addFeature(type),
      openMaterialPicker: () => openMaterialPicker(),
      saveDesign: () => saveDesign(),
      exportToTankModel: () => exportToTankModel(),
      onEdit: () => onEdit()
    };

    UI.init(app);
    render();
    bindEvents();
    window.addEventListener("resize", onResize);
  }

  function startSketch(plane) {
    const id = "sketch_" + Math.random().toString(36).slice(2, 6);
    currentSketch = CAD.createSketch(id, plane);
    part.addSketch(currentSketch);
    UI.setSelected(id, "sketch");
    onEdit();
    document.getElementById("cad-context").textContent = "Esquisse créée. Cliquez pour ajouter des entités.";
  }

  function addFeature(type) {
    if (!currentSketch) {
      alert("Créez d'abord une esquisse.");
      return;
    }
    const id = "feat_" + Math.random().toString(36).slice(2, 6);
    let feature;
    if (type === "extrude") {
      feature = CAD.createExtrude(id, currentSketch.id, 10);
    } else if (type === "revolve") {
      feature = CAD.createRevolve(id, currentSketch.id, null, 360);
    } else if (type === "hole") {
      feature = CAD.createHole(id, { x: 0, y: 0 }, 5, 10);
    }
    part.addFeature(feature);
    UI.setSelected(feature.id, "feature");
    onEdit();
  }

  function openMaterialPicker() {
    document.getElementById("cad-status").textContent = "Sélecteur de matériau (à implémenter)";
  }

  function saveDesign() {
    const data = {
      name: part.name,
      material: part.material,
      simRes: part.simRes,
      isCavity: part.isCavity,
      sketches: part.sketches,
      features: part.features
    };
    localStorage.setItem("tankCAD_" + part.id, JSON.stringify(data));
    document.getElementById("cad-status").textContent = "Conception enregistrée.";
  }

  function exportToTankModel() {
    const modelParts = part.exportToTankModel();
    console.log("Export vers tank-models.js:", modelParts);
    const blob = new Blob([JSON.stringify(modelParts, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "char_modele.json";
    a.click();
    URL.revokeObjectURL(url);
    document.getElementById("cad-status").textContent = "Modèle exporté.";
  }

  function onEdit() {
    UI.renderFeatureTree();
    UI.renderProperties();
    rebuildMesh();
  }

  function rebuildMesh() {
    meshes = {};
    scene.traverse((obj) => {
      if (obj.isMesh || obj.isLine) {
        if (obj.userData.cadId) scene.remove(obj);
      }
    });

    for (const sketch of part.sketches) {
      for (const ent of sketch.entities) {
        if (ent.type === "line") {
          const geo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(ent.start.x, ent.start.y, 0),
            new THREE.Vector3(ent.end.x, ent.end.y, 0)
          ]);
          const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xff9d2b }));
          line.userData.cadId = ent.id;
          scene.add(line);
        }
        if (ent.type === "circle") {
          const geo = new THREE.RingGeometry(ent.radius, ent.radius + 0.2, 32);
          const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x4db4ff, side: THREE.DoubleSide }));
          mesh.position.set(ent.center.x, ent.center.y, 0);
          mesh.userData.cadId = ent.id;
          scene.add(mesh);
        }
      }
    }

    for (const feat of part.features) {
      if (feat.suppressed) continue;
      if (feat.type === "extrude") {
        const geo = new THREE.BoxGeometry(10, feat.params.distance, 10);
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x44525c, wireframe: true }));
        mesh.position.y = feat.params.distance / 2;
        mesh.userData.cadId = feat.id;
        scene.add(mesh);
      }
    }
  }

  function bindEvents() {
    const canvas = document.getElementById("cad-canvas");
    canvas.addEventListener("mousedown", onMouseDown);
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
  }

  function onMouseDown(e) {
    isDragging = true;
    lastMouse.x = e.clientX;
    lastMouse.y = e.clientY;
  }

  function onMouseMove(e) {
    if (isDragging) {
      const dx = e.clientX - lastMouse.x;
      const dy = e.clientY - lastMouse.y;
      camera.position.x += dx * 0.1;
      camera.position.y -= dy * 0.1;
      lastMouse.x = e.clientX;
      lastMouse.y = e.clientY;
      camera.lookAt(0, 0, 0);
    }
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
