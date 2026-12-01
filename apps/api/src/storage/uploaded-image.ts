import sharp from 'sharp';

export const uploadedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const imageFormats = ['jpeg', 'png', 'webp'];

export async function normalizeUploadedImage(input: Buffer, maxSide: number) {
  const source = sharp(input, { limitInputPixels: 16_777_216 });
  const { format } = await source.metadata();
  if (!format || !imageFormats.includes(format)) throw new Error('Unsupported image format');
  return source.rotate().resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85 }).toBuffer();
}
