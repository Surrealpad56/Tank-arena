/* ==========================================================================
   EDITOR-CAD.JS — Noyau de modélisation paramétrique (type Solidworks)
   • Esquisses 2D avec contraintes et cotes
   • Features : Extruder, Révolution, Percer
   • Arbre d'historique avec édition/réorganisation
   • Export vers le format géométrique de tank-models.js
   • Pas de barre de vie : chaque feature définit un volume de matière
     avec propriétés physiques (matériau, résolution, cavité)
   ========================================================================== */
(function () {
  "use strict";

  /* ───────────── Vecteurs simples ───────────── */
  const V2 = (x, y) => ({ x, y });
  const V3 = (x, y, z) => ({ x, y, z });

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
      this.entities = entities; // ids d'entités
      this.value = value;
    }
  }

  /* ───────────── Entités d'esquisse ───────────── */
  class SketchEntity {
    constructor(type, id) {
      this.id = id;
      this.type = type; // line, circle, rect, arc, point
      this.construction = false;
      this.selected = false;
    }
  }

  class SketchLine extends SketchEntity {
    constructor(id, start, end) {
      super("line", id);
      this.start = start; // {x, y}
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

  class SketchRect extends SketchEntity {
    constructor(id, p1, p2) {
      super("rect", id);
      this.p1 = p1; // coin 1
      this.p2 = p2; // coin 2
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
      this.closed = false; // si l'esquisse forme une boucle fermée
      this.solved = false;
    }

    addEntity(entity) {
      this.entities.push(entity);
      return entity;
    }

    removeEntity(id) {
      this.entities = this.entities.filter(e => e.id !== id);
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
      // Résolution simplifiée : on considère que l'esquisse est résolue
      // quand toutes ses cotes sont définies. Dans un vrai CAD, c'est un
      // solveur non linéaire. Ici, on marque juste comme résolu.
      this.solved = true;
      return {
        id: this.id,
        plane: this.plane,
        entities: this.entities.map(e => ({ id: e.id, type: e.type, data: e })),
        constraints: this.constraints.map(c => ({ id: c.id, type: c.type, entities: c.entities, value: c.value })),
        closed: this.closed
      };
    }

    getPoints() {
      // Retourne la liste ordonnée des points pour l'extrusion (si fermé)
      const pts = [];
      for (const e of this.entities) {
        if (e.type === "line") {
          pts.push(e.start);
          pts.push(e.end);
        } else if (e.type === "circle") {
          // approximer par un cercle (pas de points de contour précis ici)
        } else if (e.type === "rect") {
          pts.push({ x: e.p1.x, y: e.p1.y });
          pts.push({ x: e.p2.x, y: e.p1.y });
          pts.push({ x: e.p2.x, y: e.p2.y });
          pts.push({ x: e.p1.x, y: e.p2.y });
        }
      }
      return pts;
    }
  }

  /* ───────────── Features (historique) ───────────── */
  class Feature {
    constructor(id, type, params = {}) {
      this.id = id;
      this.type = type; // extrude, revolve, hole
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

  /* ───────────── Pièce (Part) ───────────── */
  class Part {
    constructor(id, name) {
      this.id = id;
      this.name = name;
      this.sketches = [];
      this.features = [];
      this.material = "rha";
      this.simRes = 4; // mm par particule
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

    getSketch(id) {
      return this.sketches.find(s => s.id === id);
    }

    /* Export vers le format géométrique de tank-models.js */
    exportToTankModel() {
      const parts = [];
      for (const f of this.features) {
        if (f.suppressed) continue;
        if (f.type === "extrude") {
          const sketch = this.getSketch(f.params.sketchId);
          if (!sketch) continue;
          parts.push({
            type: "extrude",
            sketchId: sketch.id,
            sketch: sketch.solve(),
            distance: f.params.distance,
            direction: f.params.direction,
            taperAngle: f.params.taperAngle,
            material: this.material,
            simRes: this.simRes,
            isCavity: this.isCavity
          });
        } else if (f.type === "revolve") {
          const sketch = this.getSketch(f.params.sketchId);
          if (!sketch) continue;
          parts.push({
            type: "revolve",
            sketchId: sketch.id,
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

    toJSON() {
      return {
        id: this.id,
        name: this.name,
        material: this.material,
        simRes: this.simRes,
        isCavity: this.isCavity,
        wallThickness: this.wallThickness,
        sketches: this.sketches.map(s => s.solve()),
        features: this.features.map(f => ({
          id: f.id,
          type: f.type,
          params: f.params,
          suppressed: f.suppressed
        }))
      };
    }

    static fromJSON(data) {
      const p = new Part(data.id, data.name);
      p.material = data.material;
      p.simRes = data.simRes;
      p.isCavity = data.isCavity;
      p.wallThickness = data.wallThickness;
      // reconstruire esquisses et features (simplifié)
      for (const f of data.features || []) {
        if (f.type === "extrude") p.addFeature(new ExtrudeFeature(f.id, f.params.sketchId, f.params.distance, f.params.direction, f.params.taperAngle));
        if (f.type === "revolve") p.addFeature(new RevolveFeature(f.id, f.params.sketchId, f.params.axisId, f.params.angle));
        if (f.type === "hole") p.addFeature(new HoleFeature(f.id, f.params.position, f.params.diameter, f.params.depth, f.params.type));
        p.features[p.features.length - 1].suppressed = f.suppressed;
      }
      return p;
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
    Sketch, SketchLine, SketchCircle, SketchRect, SketchArc, SketchPoint,
    Feature, ExtrudeFeature, RevolveFeature, HoleFeature,
    Part, Assembly, Mate,

    createSketch(id, plane) { return new Sketch(id, plane); },
    createPart(id, name) { return new Part(id, name); },
    createAssembly(id, name) { return new Assembly(id, name); },
    createLine(id, start, end) { return new SketchLine(id, start, end); },
    createCircle(id, center, radius) { return new SketchCircle(id, center, radius); },
    createRect(id, p1, p2) { return new SketchRect(id, p1, p2); },
    createArc(id, center, radius, startAngle, endAngle) { return new SketchArc(id, center, radius, startAngle, endAngle); },
    createPoint(id, x, y) { return new SketchPoint(id, x, y); },
    createExtrude(id, sketchId, distance, direction, taper) { return new ExtrudeFeature(id, sketchId, distance, direction, taper); },
    createRevolve(id, sketchId, axisId, angle) { return new RevolveFeature(id, sketchId, axisId, angle); },
    createHole(id, position, diameter, depth, type) { return new HoleFeature(id, position, diameter, depth, type); }
  };
})();
