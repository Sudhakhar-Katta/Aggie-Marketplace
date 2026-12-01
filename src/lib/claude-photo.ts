/**
 * Makes a smaller JPEG copy for Claude and returns it as base64. The listing's original photo isn't changed.
 * Redrawing the photo removes its location data. Keep this function self-contained: the photo test also runs it in Chrome.
 */
export async function claudePhoto(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency, so without this, transparent areas would turn black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return url.slice(url.indexOf(",") + 1);
}
