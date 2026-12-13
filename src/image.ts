export const MAX_BILLS = 3;
// Base64 chars per bill (~90 KB of JPEG). Bills are stored in Firestore, so smaller means less storage and faster loads.
const MAX_CHARS = 120_000;

/** Shrink a photo to a JPEG data URL: at most 1024 px on the long side, small enough to keep cheaply in Firestore. */
export async function compressImage(file: Blob): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(`${(file as File).name ?? 'That file'} is not an image.`);
  const bmp = await createImageBitmap(file);
  let dim = 1024;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, dim / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const q of [0.6, 0.5, 0.4]) {
      const url = canvas.toDataURL('image/jpeg', q);
      if (url.length <= MAX_CHARS) { bmp.close(); return url; }
    }
    dim = Math.round(dim * 0.8);
  }
  bmp.close();
  throw new Error('Could not shrink that image enough. Try a smaller photo.');
}
