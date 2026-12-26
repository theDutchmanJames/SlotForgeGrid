# The recordings of a voice cut to size: python cut.py <keys.json> <folder with the raw recordings> <out.bin> <out.json>
# (the raw recordings: 24 kHz, 16-bit, mono, named by the key's number in the list made by names.json). Takes the silence off both ends and
# makes every recording equally loud, so that pieces of different sentences can stand beside each other.
import json, os, sys
import numpy as np

SR, H = 24000, 120


def level_db(a):
    n = len(a) // H
    e = np.sqrt((a[: n * H].reshape(n, H) ** 2).mean(1) + 1e-9)
    return 20 * np.log10(np.convolve(e, np.ones(3) / 3, "same") + 1e-6)


def cut(a, key):
    e = level_db(a)
    loud = np.where(e > e.max() - 48)[0]
    # (a soft f or h at the start, and an s or a t that dies away at the end, need some room)
    a = a[max(0, loud[0] * H - 480) : min(len(a), loud[-1] * H + 1200)].copy()
    m = np.abs(a)
    speech = a[m > m.max() * 0.1]
    a *= 0.16 / np.sqrt((speech**2).mean())
    m = np.abs(a).max()
    if m > 0.95:
        a *= 0.95 / m
    up, down = np.linspace(0, 1, 96), np.linspace(1, 0, 480)
    a[:96] *= up
    a[-480:] *= down
    return (a * 32767).astype("<i2")


names, folder, out, index = json.load(open(sys.argv[1], encoding="utf8")), *sys.argv[2:5]
at, clips, missing = 0, {}, []
with open(out, "wb") as f:
    for key, name in names.items():
        p = os.path.join(folder, name + ".s16")
        if not os.path.exists(p):
            missing.append(key)
            continue
        a = cut(np.fromfile(p, "<i2") / 32768, key)
        f.write(a.tobytes())
        clips[key] = [at, len(a)]
        at += len(a)
json.dump({"rate": SR, "clips": clips, "missing": missing}, open(index, "w"))
print(f"{len(clips)} recordings, {at / SR / 60:.1f} minutes, {len(missing)} missing")
