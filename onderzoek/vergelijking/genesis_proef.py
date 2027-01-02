# Genesis headless CPU-proef (Claude r78; gebruikersopdracht: gratis engines als basis). Genesis 1.4.5, torch 2.16 (PyPI), CPU.
# Gebruik: python genesis_proef.py water|zand|elastisch|star|bol  [deeltjesgrootte] [simtijd]
# 'bol' (r79, ChatGPT r65/r66): zwaartekracht uit, geen wanden in bereik; vrije waterbol + starre bol die er met 1 m/s in schiet.
# Meet totale impuls Σ m_i v_i + M V vóór stap 1 en erna (m_i = ρ0·0,8·ps³, zie sph_solver.py); moet behouden blijven.
# Meet: aantal deeltjes, massa, simulatietijd zonder rendering (wandtijd per gesimuleerde seconde), eenvoudige macro's
# (zwaartepunt, v_max, bodemhoogte), en voor 'star' de impuls van het starre lichaam tegen het water.
import sys, time, numpy as np, genesis as gs
case = sys.argv[1] if len(sys.argv) > 1 else 'water'
ps = float(sys.argv[2]) if len(sys.argv) > 2 else 0.02
T = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
gs.init(backend=gs.cpu, logging_level='warning', seed=0)
dt = 2e-3
def to_np(x): return x.detach().cpu().numpy() if hasattr(x, 'detach') else np.asarray(x)
if case == 'bol':
  import os
  scene = gs.Scene(sim_options=gs.options.SimOptions(dt=dt, substeps=int(os.environ.get('SUB', 10)), gravity=(0.0, 0.0, 0.0)),
                   sph_options=gs.options.SPHOptions(lower_bound=(-1.0, -1.0, -1.0), upper_bound=(2.0, 2.0, 2.0), particle_size=ps, **({'pressure_solver': 'DFSPH'} if 'pressure_solver' in gs.options.SPHOptions.model_fields else {})),
                   rigid_options=gs.options.RigidOptions(gravity=(0.0, 0.0, 0.0)) if hasattr(gs.options, 'RigidOptions') else None, show_viewer=False)
  fluid = scene.add_entity(morph=gs.morphs.Sphere(pos=(0.5, 0.5, 0.5), radius=0.15), material=gs.materials.SPH.Liquid())
  body = scene.add_entity(morph=gs.morphs.Sphere(pos=(0.5, 0.5, 0.25), radius=0.05), material=gs.materials.Rigid(rho=1000))
elif case == 'mpmsph':  # r80 (ChatGPT r66): g = 0, geen wanden; elastische MPM-kubus met 1 m/s in een vrije waterbol. Totale impuls SPH + MPM.
  import os
  scene = gs.Scene(sim_options=gs.options.SimOptions(dt=dt, substeps=int(os.environ.get('SUB', 10)), gravity=(0.0, 0.0, 0.0)),
                   sph_options=gs.options.SPHOptions(lower_bound=(0.0, 0.0, 0.0), upper_bound=(1.0, 1.0, 1.0), particle_size=ps),
                   mpm_options=gs.options.MPMOptions(lower_bound=(0.0, 0.0, 0.0), upper_bound=(1.0, 1.0, 1.0), particle_size=ps / 2, grid_density=1 / ps),
                   coupler_options=gs.options.LegacyCouplerOptions(mpm_sph=os.environ.get('KOPPEL', '1') == '1'), show_viewer=False)
  fluid = scene.add_entity(morph=gs.morphs.Sphere(pos=(0.5, 0.5, 0.5), radius=0.15), material=gs.materials.SPH.Liquid())
  solid = scene.add_entity(morph=gs.morphs.Box(pos=(0.5, 0.5, 0.27), size=(0.08, 0.08, 0.08)), material=gs.materials.MPM.Elastic(rho=1000))
  body = None
elif case in ('water', 'star'):
  scene = gs.Scene(sim_options=gs.options.SimOptions(dt=dt, substeps=int(__import__('os').environ.get('SUB', 1 if case == 'water' else 10))),
                   sph_options=gs.options.SPHOptions(lower_bound=(-0.2, -0.2, -0.2) if __import__('os').environ.get('TANK') == 'star' else (0.0, 0.0, 0.0), upper_bound=(1.2, 0.6, 1.0) if __import__('os').environ.get('TANK') == 'star' else (1.0, 0.4, 0.8), particle_size=ps, **({'pressure_solver': __import__('os').environ.get('PSOLVER', 'DFSPH')} if 'pressure_solver' in gs.options.SPHOptions.model_fields else {})),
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
import torch
V0 = float(scene.sim.sph_solver._particle_volume) if case in ('water', 'star', 'bol', 'mpmsph') else ps ** 3  # r79: 0,8·ps³ in 1.4.5, ps³ in 1.7.0
VF = V0 / ps ** 3
print(f'  Python {sys.version.split()[0]}, torch {torch.__version__}, torch-threads {torch.get_num_threads()}, backend {gs.backend}', flush=True)
x0, v0 = stats(); z0 = x0[:, 2].mean()
def impuls(v):
  P = 1000.0 * V0 * v.sum(0)
  if body is not None: P = P + float(to_np(body.get_mass())) * to_np(body.get_vel()).ravel()[:3]
  return P
if case == 'mpmsph':
  ns = solid.n_particles; vs = np.zeros((ns, 3)); vs[:, 2] = 1.0; solid.set_particles_vel(vs)
  ms = 1000.0 * float(getattr(scene.sim.mpm_solver, '_particle_volume_real', (ps / 2) ** 3))  # r80-correctie: SI-massa per MPM-deeltje = ρ·(ps_mpm)³ uit de solver (was ρ·0,08³/N, 7% te laag)
  def impuls2(vw): return 1000.0 * V0 * vw.sum(0) + ms * to_np(solid.get_particles_vel()).reshape(-1, 3).sum(0)
  Pin = impuls2(v0); print(f'  impuls vóór stap 1: {np.round(Pin, 5)} (water {1000 * V0 * n:.3f} kg, MPM-kubus {ms * ns:.3f} kg, {ns} deeltjes)')
if case == 'bol':
  body.set_dofs_velocity(np.array([0.0, 0.0, 1.0, 0.0, 0.0, 0.0]))
  Pin = impuls(v0); print(f'  impuls vóór stap 1: {np.round(Pin, 5)} kg·m/s (water {1000 * V0 * n:.3f} kg, bol {float(to_np(body.get_mass())):.3f} kg)')
steps = int(round(T / dt)); t1 = time.time(); P0 = None
for k in range(steps):
  scene.step()
  if body is not None and k == 0: P0 = to_np(body.get_vel()).ravel()
wall = time.time() - t1
if __import__('os').environ.get('CKPT') == '1':  # r80: checkpoint-herstart; vergelijk 50 stappen vanaf de checkpoint tegen 50 doorlopende stappen
  import tempfile, os
  ck = os.path.join(tempfile.mkdtemp(), 'ck.pkl'); scene.save_checkpoint(ck)
  for _ in range(50): scene.step()
  xa = to_np(fluid.get_particles_pos()).reshape(-1, 3).copy()
  scene.load_checkpoint(ck)
  for _ in range(50): scene.step()
  xb = to_np(fluid.get_particles_pos()).reshape(-1, 3)
  xb = xb.copy(); scene.load_checkpoint(ck)
  for _ in range(50): scene.step()
  xc = to_np(fluid.get_particles_pos()).reshape(-1, 3)
  print(f'  herstart 1 tegen herstart 2: max {np.abs(xb - xc).max():.2e} m, gem. {np.abs(xb - xc).mean():.2e} m; na 1 stap vanaf checkpoint: zie hieronder')
  scene.load_checkpoint(ck); scene.step(); x1 = to_np(fluid.get_particles_pos()).reshape(-1, 3).copy(); scene.load_checkpoint(ck); scene.step(); x2 = to_np(fluid.get_particles_pos()).reshape(-1, 3)
  print(f'  1 stap, twee keer vanaf checkpoint: max {np.abs(x1 - x2).max():.2e} m')
  print(f'  checkpoint: max |x_door − x_herstart| na 50 stappen = {np.abs(xa - xb).max():.2e} m (bestand {os.path.getsize(ck) / 1e6:.1f} MB)')
x, v = stats(); sp = np.linalg.norm(v, axis=1)
print(f'  {T} s sim in {wall:.1f} s wandtijd = {wall / T:.1f} s per sim-s ({1000 * wall / steps:.1f} ms/stap, {1000 * wall / (T * 60):.0f} ms per frame van 1/60 s)')
print(f'  zwaartepunt z {z0:.3f} → {x[:, 2].mean():.3f} m, x-bereik {x[:, 0].min():.3f}–{x[:, 0].max():.3f}, v p50/p95/max {np.median(sp):.3f}/{np.percentile(sp, 95):.3f}/{sp.max():.3f} m/s, NaN/inf x,v {int((~np.isfinite(x)).sum() + (~np.isfinite(v)).sum())}')
if case == 'mpmsph':
  Pe = impuls2(v); vsol = to_np(solid.get_particles_vel()).reshape(-1, 3).mean(0)
  dPs = ms * ns * (vsol - np.array([0, 0, 1.0])); print(f'  r67-maat |ΔP_tot| / |ΔP_vast| = {100 * np.linalg.norm(Pe - Pin) / max(np.linalg.norm(dPs), 1e-9):.0f}%')
  print(f'  impuls na {T} s: {np.round(Pe, 5)}; verschil {np.round(Pe - Pin, 5)} = {100 * np.linalg.norm(Pe - Pin) / np.linalg.norm(Pin):.1f}% van de ingebrachte impuls; gem. kubussnelheid {np.round(vsol, 3)}')
if case == 'bol':
  Vb = to_np(body.get_vel()).ravel()[:3]; dPb = float(to_np(body.get_mass())) * (Vb - np.array([0, 0, 1.0]))
  Pe = impuls(v); M = 1000 * V0 * n + float(to_np(body.get_mass()))
  print(f'  impuls na {T} s: {np.round(Pe, 5)}; verschil {np.round(Pe - Pin, 5)} = {100 * np.linalg.norm(Pe - Pin) / (M * 1.0):.2f}% van M·U (U = 1 m/s); bolsnelheid {np.round(to_np(body.get_vel()).ravel(), 3)}; r67-maat |ΔP_tot| / |ΔP_bol| = {100 * np.linalg.norm(Pe - Pin) / max(np.linalg.norm(dPb), 1e-9):.0f}%')
if case == 'water':  # r78: volumecontrole na bezinken: waterdiepte in het midden (x 0,4–0,6) tegen de verwachte diepte N·ps³ / bodemoppervlak
  m = (x[:, 0] > 0.4) & (x[:, 0] < 0.6); top = np.percentile(x[m, 2], 99) + ps / 2 if m.any() else float('nan')
  print(f'  volume: N·ps³ = {n * ps ** 3:.4f} m³; verwachte diepte over 1,0 × 0,4 m (V0 = {VF:.2f}·ps³) {VF * n * ps ** 3 / 0.4:.3f} m; gemeten diepte (p99 + ps/2, x 0,4–0,6) {top:.3f} m ({100 * top / (VF * n * ps ** 3 / 0.4):.0f}%)')
if case == 'water':  # r78: diagnose van het volumeverlies: z-kwantielen, deeltjes op de bodem, kleinste onderlinge afstand
  from scipy.spatial import cKDTree
  dd, _ = cKDTree(x).query(x, k=2)
  print(f'  z p1/p50/p99 {np.percentile(x[:, 2], 1):.4f}/{np.median(x[:, 2]):.4f}/{np.percentile(x[:, 2], 99):.4f} m; z < ps/2: {int((x[:, 2] < ps / 2).sum())}; y-bereik {x[:, 1].min():.3f}–{x[:, 1].max():.3f}; dichtste buur p1/p50 {np.percentile(dd[:, 1], 1) / ps:.2f}/{np.median(dd[:, 1]) / ps:.2f} ps')
if case == 'star':
  print(f'  star lichaam: positie {np.round(to_np(body.get_pos()).ravel(), 3)}, snelheid {np.round(to_np(body.get_vel()).ravel(), 3)}')
