/**
 * The copy of a seller's photo that gets uploaded with a listing: a JPEG, at most 2048px on the long edge, on white.
 * Redrawing it on a canvas removes EXIF data (including GPS location) and shrinks large phone photos.
 * Separate from `claude-photo.ts`, whose function must stay self-contained for the photo test.
 */
export const MAX_PHOTOS = 4;
export const PHOTO_MAX_EDGE = 2048;
export const PHOTO_QUALITY = 0.85;
/** Types the file picker offers. HEIC/HEIF only work where the browser can decode them (e.g. Safari). */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

/** Files this module made, so saving doesn't redraw a photo that was already prepared when it was picked. */
const prepared = new WeakSet<Blob>();

export function unreadablePhotoMessage(name: string): string {
  return `Couldn’t read ${name || "this photo"}. Try a JPG or PNG.`;
}
export function tooManyPhotosMessage(names: string[]): string {
  return `You can add up to ${MAX_PHOTOS} photos, so ${new Intl.ListFormat("en").format(names)} ${names.length === 1 ? "wasn’t" : "weren’t"} added.`;
}

/** The size to draw at: the long edge is at most `max`, never upscaled, never 0. */
export function scaledSize(width: number, height: number, max = PHOTO_MAX_EDGE): { width: number; height: number } {
  const ratio = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

/** `IMG_1234.HEIC` → `IMG_1234.jpg`. */
export function jpegName(name: string): string {
  const base = name.replace(/\.[^./\\]*$/, "") || "photo";
  return `${base}.jpg`;
}

/** Adds new picks after the current ones, up to the limit. `overflow` names the files that didn't fit. */
export function addPhotos<T>(current: T[], picked: T[], max = MAX_PHOTOS): { kept: T[]; overflow: T[] } {
  const room = Math.max(0, max - current.length);
  return { kept: [...current, ...picked.slice(0, room)], overflow: picked.slice(room) };
}

/** Moves the photo at `index` to the front (the cover). */
export function makeCover<T>(items: T[], index: number): T[] {
  if (index <= 0 || index >= items.length) return items;
  return [items[index], ...items.slice(0, index), ...items.slice(index + 1)];
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  try {
    const bitmap = await createImageBitmap(file);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch {
    // Some browsers (Safari with HEIC) can show a format in <img> that createImageBitmap refuses.
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error("empty image");
      return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => undefined };
    } finally { URL.revokeObjectURL(url); }
  }
}

/**
 * The JPEG copy to upload. Throws an Error with a plain message naming the file if the browser can't read it.
 * A file this function already made is returned as it is.
 */
export async function listingPhoto(file: File): Promise<File> {
  if (prepared.has(file)) return file;
  let image: Awaited<ReturnType<typeof decode>>;
  try { image = await decode(file); } catch { throw new Error(unreadablePhotoMessage(file.name)); }
  try {
    const { width, height } = scaledSize(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error(unreadablePhotoMessage(file.name));
    // JPEG has no transparency, so without this, transparent areas would turn black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image.source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY));
    if (!blob) throw new Error(unreadablePhotoMessage(file.name));
    const result = new File([blob], jpegName(file.name), { type: "image/jpeg", lastModified: Date.now() });
    prepared.add(result);
    return result;
  } finally { image.close(); }
}
