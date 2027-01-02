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
    // Volume (m³), los van massa (ChatGPT r31, stap 4b). Massa bepaalt de
    // traagheid; het verdrongen volume bepaalt opwaartse kracht en de
    // dichtheidsbijdrage aan water (Akinci 2012: Ψ = ρ₀·V). 0 = afleiden uit
    // de straal (bol), zodat oude scènes zonder volume blijven werken.
    volume: new Float(n),
    material: new Uint8Array(n),
  };
}

function bodyArrays(nb, Float) {
  return {
    bx: new Float(nb), by: new Float(nb), bz: new Float(nb),
    bvx: new Float(nb), bvy: new Float(nb), bvz: new Float(nb),
    bmass: new Float(nb),
    bradius: new Float(nb),
    bvolume: new Float(nb),
    // 1 = vast lichaam: inverse massa 0, geen zwaartekracht (bijvoorbeeld de
    // vloer). Kinematische lichamen (voorgeschreven beweging) komen later.
    bfixed: new Uint8Array(nb),
  };
}

// Volume van object id in de uniforme indexruimte (id < n: deeltje).
// Een expliciet volume gaat voor; anders het bolvolume 4/3·π·r³.
export function volumeOf(s, id) {
  const v = id < s.n ? s.volume[id] : s.bvolume[id - s.n];
  const r = id < s.n ? s.radius[id] : s.bradius[id - s.n];
  return v > 0 ? v : (4 / 3) * Math.PI * r * r * r;
}

// Let op (ChatGPT r34): "0 = bolvolume" is bedoeld voor starre objecten en
// korrels. Een waterdeeltje op een rooster met afstand d vertegenwoordigt een
// rustvolume d³ = m/ρ₀, niet het bolvolume π·d³/6 (dat is 47,6% te weinig).
// PBF-deeltjes krijgen dus later altijd een expliciet volume.

// Verdrongen volume van een bol met straal R die z diep (0…2R, gemeten vanaf
// de onderkant) in de vloeistof steekt: het bolsegment π·z²·(R − z/3).
export function submergedSphereVolume(R, z) {
  const zz = Math.min(Math.max(z, 0), 2 * R);
  return Math.PI * zz * zz * (R - zz / 3);
}

// Opwaartse kracht (Archimedes) op een volledig ondergedompeld object in een
// vloeistof met rustdichtheid rho0: F = −ρ₀·V·g. Hangt NIET af van de massa.
// Nog zonder echt water: dit is een STATISCHE meetlat waar PBF later aan moet
// voldoen. Niet óók optellen bij een echte drukreactie: dan telt hij dubbel.
export function buoyancy(s, id, rho0, gravity) {
  return -rho0 * volumeOf(s, id) * gravity;
}
