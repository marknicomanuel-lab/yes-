# Zelfde hoogtemaat als code/spheric02.js: per probe RMS van het ±0,025-s-gemiddelde van de sim tegen de
# meting (0,05-s-monsters), gedeeld door de gemiddelde gemeten hoogte; plus aankomst (> 2 cm, per frame).
# Gebruik: python vergelijk.py sim.csv   (kolommen t,H1,H2,H3,H4; t per frame van 1/60 s)
import sys, csv, os
sim = [list(map(float, r)) for r in list(csv.reader(open(sys.argv[1])))[1:]]
ex = [list(map(float, r)) for r in csv.reader(open(os.path.join(os.path.dirname(__file__), '..', 'code', 'spheric02_exp.csv'))) if r and r[0][0].isdigit()]
T = sim[-1][0]; COL = {'H1': (1, 4), 'H2': (2, 3), 'H3': (3, 2), 'H4': (4, 5)}  # (kolom in sim, kolom in meting): sim-H1 = x 0,496 = meting-kolom 4
X = {'H1': 0.496, 'H2': 0.992, 'H3': 1.488, 'H4': 2.638}; ARR = {1.488: 0.218, 0.992: 0.368, 0.496: 0.92}
for k, (cs, ce) in COL.items():
  se = m = n = 0
  for r in ex:
    t = r[0]
    if t > T + 1e-9 or t < 1e-9: continue
    w = [s[cs] for s in sim if abs(s[0] - t) <= 0.025 + 1e-9]
    if not w: continue
    se += (sum(w) / len(w) - r[ce]) ** 2; m += r[ce]; n += 1
  arr = next((s[0] for s in sim if s[cs] > 0.02), None)
  print(f"{k} (x {X[k]}) | RMS {1000 * (se / n) ** 0.5:.0f} mm | gem. {1000 * m / n:.0f} mm | {100 * (se / n) ** 0.5 / (m / n):.0f}% | aankomst {arr if arr is None else round(arr, 3)} / {ARR.get(X[k], '—')} s")
