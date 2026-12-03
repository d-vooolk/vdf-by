import decode from "heic-decode";
import sharp from "sharp";

const HEIC_EXTENSIONS = new Set(["heic", "heif", "hif"]);
const HEIC_TYPES = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"]);
const GENERIC_BRANDS = new Set(["mif1", "msf1"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

function ftypBrands(buffer: Buffer): string[] {
  if (buffer.length < 16 || buffer.toString("latin1", 4, 8) !== "ftyp") return [];
  const end = Math.min(buffer.readUInt32BE(0), buffer.length);
  const brands = [buffer.toString("latin1", 8, 12)];
  for (let offset = 16; offset + 4 <= end; offset += 4) brands.push(buffer.toString("latin1", offset, offset + 4));
  return brands;
}

export function looksLikeHeic(buffer: Buffer): boolean {
  const brands = ftypBrands(buffer);
  if (!brands.length || brands.some((brand) => AVIF_BRANDS.has(brand))) return false;
  return brands.some((brand) => HEIC_BRANDS.has(brand)) || GENERIC_BRANDS.has(brands[0]);
}

export function isHeicUpload(extension: string, type: string): boolean {
  return HEIC_EXTENSIONS.has(extension) || HEIC_TYPES.has(type.toLowerCase());
}

export async function heicToJpeg(buffer: Buffer): Promise<Buffer> {
  const { width, height, data } = await decode({ buffer });
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
    raw: { width, height, channels: 4 },
  })
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer();
}

export function jpegName(filename: string): string {
  const base = filename.replace(/\.[^./\\]*$/, "");
  return `${base || "photo"}.jpg`;
}
