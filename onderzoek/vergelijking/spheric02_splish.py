# Eindvergelijking (Claude r70): SPHERIC 02 (Kleefsman 2005) in SPlisHSPlasH, zelfde geometrie en dezelfde
# hoogtedefinitie als code/spheric02.js (vaste footprint halve zijde 5 cm, verbonden kolom, gat > 1,5d, + d/2).
# Gebruik: python spheric02_splish.py d T methode [uitvoer.csv]   (methode: DFSPH | PBF | WCSPH)
# Vereist pysplishsplash (zie info/standaardtests.md voor de LD_PRELOAD-fix).
import sys, os, json, time, tempfile, numpy as np, pysplishsplash as sph
d, T, meth = float(sys.argv[1]), float(sys.argv[2]), sys.argv[3]
out = sys.argv[4] if len(sys.argv) > 4 else None
METH = {'WCSPH': 0, 'PCISPH': 1, 'PBF': 2, 'IISPH': 3, 'DFSPH': 4}[meth]
# r71: EPS = marge van het vloeistofblok tot de wanden; standaard d/2 (kleiner explodeert bij de start, zie resultaten.md)
EPS = float(os.environ.get('EPS', d / 2)); MAPF = float(os.environ.get('MAPF', 1));  # r72: MAPF = verfijning volumekaart
LX, box = 3.22, dict(x0=0.6635, x1=0.8245, z0=0.295, z1=0.698, y1=0.161)
models = os.path.join(os.path.dirname(sph.__file__), '..', 'bin', 'data', 'models')
models = os.environ.get('SPLISH_MODELS', models)
W = 0.2  # r72: tank als vijf massieve platen (SLABS=1) i.p.v. een omgekeerde doos; hoekfout van de volumekaart vermijden
def slab(c, sz): return {'geometryFile': os.path.join(models, 'UnitBox.obj'), 'translation': c, 'scale': sz, 'isDynamic': False, 'isWall': False, 'mapThickness': 0.0, 'mapResolution': [max(8, int(sz[0] / 0.02)), max(8, int(sz[1] / 0.02)), max(8, int(sz[2] / 0.02))]}
SLABS = [slab([LX / 2, -W / 2, 0.5], [LX + 2 * W, W, 1 + 2 * W]), slab([-W / 2, 0.5, 0.5], [W, 1, 1 + 2 * W]), slab([LX + W / 2, 0.5, 0.5], [W, 1, 1 + 2 * W]),
         slab([LX / 2, 0.5, -W / 2], [LX, 1, W]), slab([LX / 2, 0.5, 1 + W / 2], [LX, 1, W])]
scene = {
  'Configuration': {'particleRadius': d / 2, 'simulationMethod': METH, 'gravitation': [0, -9.81, 0], 'cflMethod': 1, 'cflFactor': 0.5,
    'cflMaxTimeStepSize': float(os.environ.get('DTMAX', 0.005)), 'timeStepSize': 0.0005, 'boundaryHandlingMethod': 2, 'stopAt': T,
    'DFSPH': {'minIterations': 2, 'maxIterations': 100, 'maxError': 0.05, 'maxIterationsV': 100, 'maxErrorV': 0.1, 'enableDivergenceSolver': True}},
  'Materials': [{'id': 'Fluid', 'density0': 1000, 'viscosityMethod': 1, 'Standard viscosity': {'viscosity': 0.01}}],  # r71 (ChatGPT r58): subgroep vereist
  'RigidBodies': (SLABS if os.environ.get('SLABS') else [
    {'geometryFile': os.path.join(models, 'UnitBox.obj'), 'translation': [LX / 2, 0.5, 0.5], 'scale': [LX, 1, 1], 'isDynamic': False, 'isWall': True,
     'invertSDF': True, 'mapInvert': True, 'mapThickness': 0.0, 'mapResolution': [int(60 * MAPF), int(20 * MAPF), int(20 * MAPF)]}]) + [
    {'geometryFile': os.path.join(models, 'UnitBox.obj'), 'translation': [(box['x0'] + box['x1']) / 2, box['y1'] / 2, (box['z0'] + box['z1']) / 2],
     'scale': [box['x1'] - box['x0'], box['y1'], box['z1'] - box['z0']], 'isDynamic': False, 'isWall': False, 'mapThickness': 0.0, 'mapResolution': [int(20 * MAPF), int(20 * MAPF), int(30 * MAPF)]}],
  'FluidBlocks': [{'denseMode': 0, 'start': [LX - 1.228 + EPS, EPS, EPS], 'end': [LX - EPS, 0.55 + EPS, 1.0 - EPS]}]}  # marge EPS van de wanden
if os.environ.get('PFILE'):  # r73 (ChatGPT r59): beginposities uit een deeltjesbestand (bv. het B-beginrooster), i.p.v. een FluidBlock
  del scene['FluidBlocks']; scene['FluidModels'] = [{'particleFile': os.environ['PFILE'], 'translation': [0, 0, 0], 'scale': [1, 1, 1]}]
sf = os.path.join(tempfile.mkdtemp(), 'spheric02.json'); json.dump(scene, open(sf, 'w'))
base = sph.Exec.SimulatorBase(); base.init(sceneFile=sf, useGui=False, stopAt=T, outputDir=os.path.dirname(sf))
state = {'rows': [], 'nxt': 1 / 60, 'steps': 0, 'n': None, 't0': None, 'plast': [0.0] * 4, 'imp': [0.0] * 4}
def cb():  # na elke tijdstap (binnen run(), zodat de randsimulator is opgezet)
  sim = sph.Simulation.getCurrent(); fm = sim.getFluidModel(0); tm = sph.TimeManager.getCurrent()
  if state['n'] is None:
    state['n'] = fm.numActiveParticles(); state['t0'] = time.time(); X0 = np.array([fm.getPosition(i) for i in range(state['n'])])
    print(f'SPlisHSPlasH {meth}: d {d}, {state["n"]} water (Σm/ρ0 = {state["n"] * d ** 3:.4f} m³ tegen 0,6754), x {X0[:, 0].min():.3f}–{X0[:, 0].max():.3f}, y max {X0[:, 1].max():.3f}, threads {os.environ.get("OMP_NUM_THREADS", "alle")}', flush=True)
  state['steps'] += 1
  if os.environ.get('PRESS'):  # r71 (ChatGPT r58): p = veld·ρ²/(ρ0·Δt²) (warme start ×Δt²; gekalibreerd: 2328 tegen 2337 Pa hydrostatisch); per tijdstap geïntegreerd
    n = state['n']; f = np.asarray(fm.getFieldBuffer('p / rho^2')); assert f.ndim == 1 and f.shape[0] >= n, f.shape
    dt = tm.getTimeStepSize(); assert dt > 0
    X = np.array([fm.getPosition(i) for i in range(n)]); rho = np.array([fm.getDensity(i) for i in range(n)]); p = f[:n] * rho ** 2 / (1000 * dt * dt)
    R = 2 * d; t = tm.getTime()
    for m, yy in enumerate([0.021, 0.061, 0.101, 0.141]):
      q = np.array([box['x1'] + d / 2, yy, box['z0'] + 0.176]); r2 = ((X - q) ** 2).sum(1); w = np.clip(R * R - r2, 0, None) ** 3
      pm = float((w * p).sum() / w.sum()) if w.sum() > 0 else 0.0; state['plast'][m] = pm
      state['imp'][m] += pm * max(0.0, min(t, 0.6) - max(t - dt, 0.4))  # r73 (ChatGPT r59): alleen de overlap met het venster
  if tm.getTime() >= state['nxt'] - 1e-9 and os.environ.get('NOREAD'): state['rows'].append((tm.getTime(), {'H1': 0, 'H2': 0, 'H3': 0, 'H4': 0})); state['nxt'] += 1 / 60; return  # r70: overheadmeting zonder uitlezen
  if tm.getTime() >= state['nxt'] - 1e-9:
    X = np.array([fm.getPosition(i) for i in range(state['n'])]); h = heights(X)
    if os.environ.get('PRESS'):
      for m in range(4): h[f'P{m + 1}'] = state['plast'][m]
    state['rows'].append((tm.getTime(), h)); state['nxt'] += 1 / 60
FP = 0.05
def heights(X):
  res = {}
  for k, px in {'H1': 0.496, 'H2': 0.992, 'H3': 1.488, 'H4': 2.638}.items():
    m = (np.abs(X[:, 0] - px) < FP) & (np.abs(X[:, 2] - 0.5) < FP); ys = np.sort(X[m, 1])
    if len(ys) == 0 or ys[0] > 1.5 * d: res[k] = 0.0; continue
    top = ys[0]
    for y in ys:
      if y - top > 1.5 * d: break
      top = y
    res[k] = top + d / 2
  return res
base.initSimulation()  # r74 (ChatGPT r60): echte t = 0-staat vóór de eerste stap (run() = init + simuleren + opruimen)
if os.environ.get('DUMP0'):  # beginstaat voor B: x, v (v = 0 bij t = 0), m
  fm0 = sph.Simulation.getCurrent().getFluidModel(0); n0 = fm0.numActiveParticles()
  S0 = np.array([list(fm0.getPosition(i)) + list(fm0.getVelocity(i)) + [fm0.getMass(i)] for i in range(n0)])
  assert sph.TimeManager.getCurrent().getTime() == 0.0; np.savetxt(os.environ['DUMP0'], S0[:, :3], fmt='%.9f', delimiter=',')
  print(f'DUMP0: {n0} deeltjes bij t = 0, |v|max {np.abs(S0[:, 3:6]).max():.2e}, m/ρ0 {S0[:, 6].mean() / 1000 / d ** 3:.4f} d³', flush=True)
base.setTimeStepCB(cb); base.runSimulation(); base.cleanup()
rows, steps, t0 = state['rows'], state['steps'], state['t0']
wall = time.time() - t0
print(f'klaar: {T} s sim in {wall:.1f} s wandtijd ({1000 * wall / max(1, len(rows)):.0f} ms per frame van 1/60 s, {steps} stappen, gem. dt {T / steps * 1000:.2f} ms)', flush=True)
if os.environ.get('PRESS'): print('drukimpuls 0,40–0,60 s per tijdstap (Pa·s): ' + ', '.join(f'P{m + 1} {v:.0f}' for m, v in enumerate(state['imp'])) + ' | meting 1285, 1091, 907, 790', flush=True)
if out:
  with open(out, 'w') as f:
    P = os.environ.get('PRESS'); f.write('t,H1,H2,H3,H4' + (',P1,P2,P3,P4' if P else '') + '\n')
    for t, h in rows: f.write(f"{t:.4f},{h['H1']:.4f},{h['H2']:.4f},{h['H3']:.4f},{h['H4']:.4f}" + (''.join(f",{h[f'P{m}']:.1f}" for m in range(1, 5)) if P else '') + "\n")
