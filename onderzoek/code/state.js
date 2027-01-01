// state.js — het gedeelde toestandscontract (stap 1).
// Eén geheugenindeling voor alle materialen, zodat water, zand en starre
// lichamen dezelfde buffers delen (les uit r31/ChatGPT r28: gedeelde buffers
// maakten koppeling bij Delgado Díez maar ~15% van de frame).
//
// Structure of Arrays (SoA): per grootheid één doorlopende array. Dat is wat
// een GPU-kernel (WebGPU storage buffer) efficiënt leest: buur-threads lezen
// buur-adressen. De CPU-referentie gebruikt Float64 voor een schone
// behoudstoets; de GPU-versie gebruikt later Float32 met dezelfde indeling.

export const MATERIAL = Object.freeze({ WATER: 0, SAND: 1, SOLID: 2 });

// Vaste fysieke tijdstap: 1/60 s per frame, opgedeeld in substeps.
// Vast (niet adaptief) zodat runs deterministisch en vergelijkbaar zijn.
export const FRAME_DT = 1 / 60;

export function createState(nParticles, nBodies, Float = Float64Array) {
  return {
    n: nParticles,
    // Deeltjes: positie, snelheid, massa, straal, materiaal.
    ...particleArrays(nParticles, Float),
    // Starre lichamen (stap 1: bollen zonder rotatie; oriëntatie en
    // traagheidstensor volgen in een latere stap).
    nb: nBodies,
    ...bodyArrays(nBodies, Float),
  };
}

function particleArrays(n, Float) {
  return {
    x: new Float(n), y: new Float(n), z: new Float(n),
    vx: new Float(n), vy: new Float(n), vz: new Float(n),
    mass: new Float(n),
    radius: new Float(n),
    material: new Uint8Array(n),
  };
}

function bodyArrays(nb, Float) {
  return {
    bx: new Float(nb), by: new Float(nb), bz: new Float(nb),
    bvx: new Float(nb), bvy: new Float(nb), bvz: new Float(nb),
    bmass: new Float(nb),
    bradius: new Float(nb),
  };
}
