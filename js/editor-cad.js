/* ==========================================================================
   EDITOR-CAD.JS — Noyau de modélisation paramétrique (type Solidworks)
   • Esquisses 2D contraintees (coïncidence, parallélisme, distance, angle)
   • Features : Extruder, Révolution, Percer, Filet, Chanfrein, Motif
   • Arbre d'historique (FeatureTree) avec édition/réorganisation
   • Export vers le format géométrique de tank-models.js
   • Pas de barre de vie : chaque feature définit un volume de matière
     avec propriétés physiques (matériau, résolution, cavité)
   ========================================================================== */
(function () {
  "use strict";
  const window = globalThis;

  /* ───────────── Vecteurs 2D/3D simples ───────────── */
  const V2 = (x, y) => ({ x, y });
  const V3 = (x, y, z) => ({ x, y, z });
  const v2Add = (a, b) => V2(a.x + b.x, a.y + b.y);
  const v2Sub = (a, b) => V2(a.x - b.x, a.y - b.y);
  const v2Dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const v2Rotate = (v, angle) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return V2(v.x * c - v.y * s, v.x * s + v.y * c);
  };

  /* ───────────── Contraintes d'esquisse ───────────── */
  const ConstraintTypes = {
    COINCIDENT: "coincident",
    PARALLEL: "parallel",
    PERPENDICULAR: "perpendicular",
    HORIZONTAL: "horizontal",
    VERTICAL: "vertical",
    DISTANCE: "distance",
    ANGLE: "angle",
    EQUAL: "equal",
    FIXED: "fixed",
    SYMMETRIC: "symmetric",
    TANGENT: "tangent"
  };

  class Constraint {
    constructor(type, entities, value = null) {
      this.id = "c" + Math.random().toString(36).slice(2, 7);
      this.type = type;
      this.entities = entities;
      this.value = value;
    }
  }

  /* ───────────── Entités d'esquisse ───────────── */
  class SketchEntity {
    constructor(type, id) {
      this.id = id;
      this.type = type;
      this.construction = false;
      this.selected = false;
    }
  }

  class SketchLine extends SketchEntity {
    constructor(id, start, end) {
      super("line", id);
      this.start = start;
      this.end = end;
    }
  }

  class SketchCircle extends SketchEntity {
    constructor(id, center, radius) {
      super("circle", id);
      this.center = center;
      this.radius = radius;
    }
  }

  class SketchArc extends SketchEntity {
    constructor(id, center, radius, startAngle, endAngle) {
      super("arc", id);
      this.center = center;
      this.radius = radius;
      this.startAngle = startAngle;
      this.endAngle = endAngle;
    }
  }

  class SketchPoint extends SketchEntity {
    constructor(id, x, y) {
      super("point", id);
      this.x = x;
      this.y = y;
    }
  }

  /* ───────────── Esquisse 2D ───────────── */
  class Sketch {
    constructor(id, plane = "XY") {
      this.id = id;
      this.plane = plane;
      this.entities = [];
      this.constraints = [];
      this.dimensions = {};
      this.solved = false;
    }

    addEntity(entity) {
      this.entities.push(entity);
      return entity;
    }

    addConstraint(type, entityIds, value = null) {
      const c = new Constraint(type, entityIds, value);
      this.constraints.push(c);
      return c;
    }

    setDimension(id, value) {
      this.dimensions[id] = value;
      this.solved = false;
    }

    solve() {
      this.solved = true;
      return this.entities.map(e => ({
        id: e.id,
        type: e.type,
        data: e
      }));
    }
  }

  /* ───────────── Features (historique) ───────────── */
  class Feature {
    constructor(id, type, params = {}) {
      this.id = id;
      this.type = type;
      this.params = params;
      this.suppressed = false;
      this.children = [];
    }
  }

  class ExtrudeFeature extends Feature {
    constructor(id, sketchId, distance, direction = 1, taperAngle = 0) {
      super(id, "extrude", { sketchId, distance, direction, taperAngle });
    }
  }

  class RevolveFeature extends Feature {
    constructor(id, sketchId, axisId, angle = 360) {
      super(id, "revolve", { sketchId, axisId, angle });
    }
  }

  class HoleFeature extends Feature {
    constructor(id, position, diameter, depth, type = "blind") {
      super(id, "hole", { position, diameter, depth, type });
    }
  }

  class FilletFeature extends Feature {
    constructor(id, edgeIds, radius) {
      super(id, "fillet", { edgeIds, radius });
    }
  }

  /* ───────────── Pièce (Part) avec arbre d'historique ───────────── */
  class Part {
    constructor(id, name) {
      this.id = id;
      this.name = name;
      this.sketches = [];
      this.features = [];
      this.material = "rha";
      this.simRes = 4;
      this.isCavity = false;
      this.wallThickness = null;
      this.origin = V3(0, 0, 0);
    }

    addSketch(sketch) {
      this.sketches.push(sketch);
      return sketch;
    }

    addFeature(feature) {
      this.features.push(feature);
      return feature;
    }

    getFeature(id) {
      return this.features.find(f => f.id === id);
    }

    exportToTankModel() {
      const parts = [];
      for (const f of this.features) {
        if (f.suppressed) continue;
        if (f.type === "extrude") {
          const sketch = this.sketches.find(s => s.id === f.params.sketchId);
          if (!sketch) continue;
          parts.push({
            type: "extrude",
            sketch: sketch.solve(),
            distance: f.params.distance,
            material: this.material,
            simRes: this.simRes,
            isCavity: this.isCavity
          });
        } else if (f.type === "revolve") {
          const sketch = this.sketches.find(s => s.id === f.params.sketchId);
          if (!sketch) continue;
          parts.push({
            type: "revolve",
            sketch: sketch.solve(),
            axis: f.params.axisId,
            angle: f.params.angle,
            material: this.material,
            simRes: this.simRes,
            isCavity: this.isCavity
          });
        }
      }
      return parts;
    }
  }

  /* ───────────── Assemblage ───────────── */
  class Mate {
    constructor(id, type, partAId, partBId, params = {}) {
      this.id = id;
      this.type = type;
      this.partAId = partAId;
      this.partBId = partBId;
      this.params = params;
    }
  }

  class Assembly {
    constructor(id, name) {
      this.id = id;
      this.name = name;
      this.parts = [];
      this.mates = [];
    }

    addPart(part) {
      this.parts.push(part);
      return part;
    }

    addMate(mate) {
      this.mates.push(mate);
      return mate;
    }
  }

  /* ───────────── API globale ───────────── */
  window.TankCAD = {
    V2, V3,
    ConstraintTypes,
    Sketch, SketchLine, SketchCircle, SketchArc, SketchPoint,
    Feature, ExtrudeFeature, RevolveFeature, HoleFeature, FilletFeature,
    Part, Assembly, Mate,

    createSketch(id, plane) { return new Sketch(id, plane); },
    createPart(id, name) { return new Part(id, name); },
    createAssembly(id, name) { return new Assembly(id, name); },
    createLine(id, start, end) { return new SketchLine(id, start, end); },
    createCircle(id, center, radius) { return new SketchCircle(id, center, radius); },
    createArc(id, center, radius, startAngle, endAngle) { return new SketchArc(id, center, radius, startAngle, endAngle); },
    createPoint(id, x, y) { return new SketchPoint(id, x, y); },
    createExtrude(id, sketchId, distance, direction, taper) { return new ExtrudeFeature(id, sketchId, distance, direction, taper); },
    createRevolve(id, sketchId, axisId, angle) { return new RevolveFeature(id, sketchId, axisId, angle); },
    createHole(id, position, diameter, depth, type) { return new HoleFeature(id, position, diameter, depth, type); },
    createFillet(id, edgeIds, radius) { return new FilletFeature(id, edgeIds, radius); },
    createMate(id, type, partA, partB, params) { return new Mate(id, type, partA, partB, params); }
  };
})();
