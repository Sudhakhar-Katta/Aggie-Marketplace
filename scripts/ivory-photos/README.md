# Cleaned sample photos

`clean_samples.py` made `public/images/listings/clean/*.jpg` from the Pixabay sample photos: rembg
(`birefnet-general-lite`) removes the background, then `ivory.py` keeps the main item (and anything resting on it),
places it on an ivory 4:5 tile at a shared baseline with a faint contact shadow, and refuses cutouts that touch the
photo edge, fill the frame, find too little, or have soft edges. Item pixels are copied, never retouched.

```sh
python -m venv .venv && .venv/bin/pip install "rembg[cpu]" pillow scipy numpy
.venv/bin/python -I scripts/ivory-photos/clean_samples.py   # ~7 s a photo on CPU; downloads a 224 MB model once
```

The script's own checks passed 40 of 60 photos. 16 of those were then dropped by eye because rembg picked the wrong
object (a laptop instead of the desk, a vase instead of the chair) or cut the item badly. Those listings fall back to
the seller's photo, which is the designed behaviour. Only the 23 kept files are listed in `src/lib/clean-photos.json`,
and `report.json` is not kept. Live uploads need the server-side pipeline plus a seller preview with
"use my photo instead" (follow-up).
