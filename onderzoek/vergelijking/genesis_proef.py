# Genesis headless CPU-proef (Claude r78; gebruikersopdracht: gratis engines als basis). Genesis 1.4.5, torch 2.16 (PyPI), CPU.
# Gebruik: python genesis_proef.py water|zand|elastisch|star  [deeltjesgrootte] [simtijd]
# Meet: aantal deeltjes, massa, simulatietijd zonder rendering (wandtijd per gesimuleerde seconde), eenvoudige macro's
# (zwaartepunt, v_max, bodemhoogte), en voor 'star' de impuls van het starre lichaam tegen het water.
import sys, time, numpy as np, genesis as gs
case = sys.argv[1] if len(sys.argv) > 1 else 'water'
ps = float(sys.argv[2]) if len(sys.argv) > 2 else 0.02
T = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
gs.init(backend=gs.cpu, logging_level='warning', seed=0)
dt = 2e-3
def to_np(x): return x.detach().cpu().numpy() if hasattr(x, 'detach') else np.asarray(x)
if case in ('water', 'star'):
  scene = gs.Scene(sim_options=gs.options.SimOptions(dt=dt, substeps=int(__import__('os').environ.get('SUB', 1 if case == 'water' else 10))),
                   sph_options=gs.options.SPHOptions(lower_bound=(-0.2, -0.2, -0.2) if __import__('os').environ.get('TANK') == 'star' else (0.0, 0.0, 0.0), upper_bound=(1.2, 0.6, 1.0) if __import__('os').environ.get('TANK') == 'star' else (1.0, 0.4, 0.8), particle_size=ps, pressure_solver=__import__('os').environ.get('PSOLVER', 'DFSPH')),
                   show_viewer=False)
  fluid = scene.add_entity(morph=gs.morphs.Box(lower=(0.0 + ps, 0.0 + ps, 0.0 + ps), upper=(0.4, 0.4 - ps, 0.3)), material=gs.materials.SPH.Liquid())
  body = None
  if case == 'water' and __import__('os').environ.get('TANK') == 'star':  # r79: tank als vaste starre platen (bodem + 4 wanden) met SPH-koppeling; domein ruimer
    for pos, size in [((0.5, 0.2, -0.05), (1.2, 0.6, 0.1)), ((-0.05, 0.2, 0.4), (0.1, 0.6, 0.8)), ((1.05, 0.2, 0.4), (0.1, 0.6, 0.8)), ((0.5, -0.05, 0.4), (1.2, 0.1, 0.8)), ((0.5, 0.45, 0.4), (1.2, 0.1, 0.8))]:
      scene.add_entity(morph=gs.morphs.Box(pos=pos, size=size, fixed=True), material=gs.materials.Rigid())
  if case == 'star':
    scene.add_entity(morph=gs.morphs.Plane())
    body = scene.add_entity(morph=gs.morphs.Box(pos=(0.7, 0.2, 0.08), size=(0.1, 0.1, 0.1)), material=gs.materials.Rigid(rho=500))
elif case in ('zand', 'elastisch'):
  scene = gs.Scene(sim_options=gs.options.SimOptions(dt=dt, substeps=10),
                   mpm_options=gs.options.MPMOptions(lower_bound=(0.0, 0.0, 0.0), upper_bound=(1.0, 0.4, 0.8), particle_size=ps, grid_density=1 / (2 * ps)),
                   show_viewer=False)
  mat = gs.materials.MPM.Sand() if case == 'zand' else gs.materials.MPM.Elastic()
  lo, hi = ((0.1, 0.1, 0.1), (0.3, 0.3, 0.4)) if case == 'zand' else ((0.4, 0.1, 0.3), (0.6, 0.3, 0.5))
  fluid = scene.add_entity(morph=gs.morphs.Box(lower=lo, upper=hi), material=mat)
  body = None
else:
  raise SystemExit('onbekend geval')
t0 = time.time(); scene.build(); tb = time.time() - t0
n = fluid.n_particles
print(f'Genesis {gs.__version__} {case}: {n} deeltjes, deeltjesgrootte {ps}, dt {dt}, bouwen {tb:.1f} s', flush=True)
def stats():
  x = to_np(fluid.get_particles_pos()).reshape(-1, 3); v = to_np(fluid.get_particles_vel()).reshape(-1, 3)
  return x, v
x0, _ = stats(); z0 = x0[:, 2].mean()
steps = int(round(T / dt)); t1 = time.time(); P0 = None
for k in range(steps):
  scene.step()
  if body is not None and k == 0: P0 = to_np(body.get_vel()).ravel()
wall = time.time() - t1
x, v = stats(); sp = np.linalg.norm(v, axis=1)
print(f'  {T} s sim in {wall:.1f} s wandtijd = {wall / T:.1f} s per sim-s ({1000 * wall / steps:.1f} ms/stap, {1000 * wall / (T * 60):.0f} ms per frame van 1/60 s)')
print(f'  zwaartepunt z {z0:.3f} → {x[:, 2].mean():.3f} m, x-bereik {x[:, 0].min():.3f}–{x[:, 0].max():.3f}, v p50/p95/max {np.median(sp):.3f}/{np.percentile(sp, 95):.3f}/{sp.max():.3f} m/s, NaN {int(np.isnan(x).sum())}')
if case == 'water':  # r78: volumecontrole na bezinken: waterdiepte in het midden (x 0,4–0,6) tegen de verwachte diepte N·ps³ / bodemoppervlak
  m = (x[:, 0] > 0.4) & (x[:, 0] < 0.6); top = np.percentile(x[m, 2], 99) + ps / 2 if m.any() else float('nan')
  print(f'  volume: N·ps³ = {n * ps ** 3:.4f} m³; verwachte diepte over 1,0 × 0,4 m (V0 = 0,8·ps³) {0.8 * n * ps ** 3 / 0.4:.3f} m; gemeten diepte (p99 + ps/2, x 0,4–0,6) {top:.3f} m ({100 * top / (0.8 * n * ps ** 3 / 0.4):.0f}%)')
if case == 'water':  # r78: diagnose van het volumeverlies: z-kwantielen, deeltjes op de bodem, kleinste onderlinge afstand
  from scipy.spatial import cKDTree
  dd, _ = cKDTree(x).query(x, k=2)
  print(f'  z p1/p50/p99 {np.percentile(x[:, 2], 1):.4f}/{np.median(x[:, 2]):.4f}/{np.percentile(x[:, 2], 99):.4f} m; z < ps/2: {int((x[:, 2] < ps / 2).sum())}; y-bereik {x[:, 1].min():.3f}–{x[:, 1].max():.3f}; dichtste buur p1/p50 {np.percentile(dd[:, 1], 1) / ps:.2f}/{np.median(dd[:, 1]) / ps:.2f} ps')
if body is not None:
  print(f'  star lichaam: positie {np.round(to_np(body.get_pos()).ravel(), 3)}, snelheid {np.round(to_np(body.get_vel()).ravel(), 3)}')
