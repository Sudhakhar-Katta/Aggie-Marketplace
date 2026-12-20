import json, os, sys, time
import numpy as np
from PIL import Image
from rembg import remove, new_session
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ivory import clean_mask, gate, compose
repo = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
out = repo + "/public/images/listings/clean"
os.makedirs(out, exist_ok=True)
items = json.load(open(repo + "/src/lib/pixabay-listings.json"))
s = new_session("birefnet-general-lite")
report = {}
for x in items:
    url = x["imageUrls"][0]; name = os.path.basename(url).rsplit(".", 1)[0]
    rgb = Image.open(repo + "/public" + url).convert("RGB")
    t = time.time()
    cut = remove(rgb, session=s)
    alpha = np.array(cut)[..., 3]
    a, st = clean_mask(alpha)
    reasons = gate(st) if a is not None else ["no furniture found"]
    if not reasons:
        compose(np.array(rgb), a).save(f"{out}/{name}.jpg", quality=86, optimize=True, progressive=True)
    report[url] = {"used": "fallback" if reasons else "cutout", "reasons": reasons}
    print(x["id"], report[url]["used"], reasons, round(time.time() - t, 1), flush=True)
json.dump(report, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "report.json"), "w"), indent=1)
print("ALLDONE")
