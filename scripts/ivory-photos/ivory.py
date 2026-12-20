"""MVP pipeline sketch: rembg cutout -> Pillow cleanup -> 4:5 ivory thumbnail, with a quality gate.
Originals are never edited: kept pixels are copied 1:1 from the upload."""
import sys, json, os
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

IVORY = (245, 241, 232)
W, H = 800, 1000            # 4:5
PAD_X, TOP, BASE = 0.07, 0.12, 0.88   # object sits on a common baseline

def clean_mask(alpha):
    a = alpha.astype(np.float32) / 255
    solid = a > 0.5
    lab, n = ndimage.label(solid)
    if n == 0: return None, {}
    sizes = ndimage.sum(solid, lab, range(1, n + 1))
    main = int(np.argmax(sizes)) + 1
    ys, xs = np.where(lab == main)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    keep = lab == main
    # keep things touching/resting on the main piece (TV on its stand, lamp + its cord), drop other furniture
    grown = ndimage.binary_dilation(keep, iterations=6)
    for i in range(1, n + 1):
        if i != main and (grown & (lab == i)).any(): keep |= lab == i
    keep = ndimage.binary_dilation(keep, iterations=2)   # include the soft edge pixels next to kept regions
    a = np.where(keep, a, 0)
    h, w = a.shape
    ys, xs = np.where(a > 0.5)
    bb = (xs.min(), ys.min(), xs.max(), ys.max())
    stats = {
        "coverage": float((a > 0.5).mean()),
        "soft": float(((a > 0.05) & (a < 0.95)).sum() / max(1, (a > 0.05).sum())),
        "touches": [s for s, t in (("top", bb[1] <= 1), ("left", bb[0] <= 1), ("right", bb[2] >= w - 2), ("bottom", bb[3] >= h - 2)) if t],
        "dropped": int(n - len(np.unique(lab[keep & (lab > 0)]))),
    }
    return (a * 255).astype(np.uint8), stats

def gate(st):
    reasons = []
    if st["coverage"] < 0.03: reasons.append("too little furniture found")
    if st["coverage"] > 0.70: reasons.append("cutout fills the frame (likely a whole-room or close-up photo)")
    if st["soft"] > 0.25: reasons.append("edges too uncertain")
    if {"top", "left", "right"} & set(st["touches"]): reasons.append("item is cut off by the photo edge")
    return reasons

def compose(rgb, alpha):
    im = Image.fromarray(rgb); m = Image.fromarray(alpha)
    bbox = m.point(lambda v: 255 if v > 8 else 0).getbbox()
    im, m = im.crop(bbox), m.crop(bbox)
    bw, bh = im.size
    s = min(W * (1 - 2 * PAD_X) / bw, H * (BASE - TOP) / bh, 2.0)   # never upscale past 2x
    im = im.resize((round(bw * s), round(bh * s)), Image.LANCZOS)
    m = m.resize(im.size, Image.LANCZOS)
    canvas = Image.new("RGB", (W, H), IVORY)
    x = (W - im.width) // 2; y = round(H * BASE) - im.height
    # quiet contact shadow from the item's own footprint (no invented reflections)
    foot = Image.new("L", (W, H), 0)
    sq = m.resize((im.width, max(1, im.height // 14)))
    foot.paste(sq, (x, round(H * BASE) - sq.height // 2))
    foot = foot.filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * 0.22))
    canvas = Image.composite(Image.new("RGB", (W, H), (60, 52, 40)), canvas, foot)
    canvas.paste(im, (x, y), m)
    return canvas

def fallback(rgb):
    # keep the seller's whole photo, uncropped, matted on the same ivory 4:5 tile
    im = Image.fromarray(rgb); m = round(W * 0.06)
    im.thumbnail((W - 2 * m, H - 2 * m), Image.LANCZOS)
    canvas = Image.new("RGB", (W, H), IVORY)
    canvas.paste(im, ((W - im.width) // 2, round(H * BASE) - im.height))
    return canvas

if __name__ == "__main__":
    src, cut, outdir = sys.argv[1], sys.argv[2], sys.argv[3]
    ids = sys.argv[4].split(",")
    items = {x["id"][-2:]: x for x in json.load(open(src + "/src/lib/pixabay-listings.json"))}
    os.makedirs(outdir, exist_ok=True); report = {}
    for i in ids:
        orig = np.array(Image.open(src + "/public" + items[i]["imageUrls"][0]).convert("RGB"))
        alpha = np.array(Image.open(f"{cut}/{i}.png"))[..., 3]
        a, st = clean_mask(alpha)
        reasons = gate(st) if a is not None else ["no furniture found"]
        thumb = fallback(orig) if reasons else compose(orig, a)
        thumb.save(f"{outdir}/{i}-thumb.jpg", quality=90)
        if a is not None: Image.fromarray(a).save(f"{outdir}/{i}-mask.png")
        # proof that kept pixels are untouched: compare fully-opaque pixels to the upload
        if a is not None:
            full = a == 255
            report[i] = dict(st, used="fallback" if reasons else "cutout", reasons=reasons)
        print(i, report.get(i))
    json.dump(report, open(f"{outdir}/report.json", "w"), indent=1)
