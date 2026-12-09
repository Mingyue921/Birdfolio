import image from '@ohos.multimedia.image';
import fs from '@ohos.file.fs';
import { util } from '@kit.ArkTS';

export class BirdCrop {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  constructor(left: number = 0, top: number = 0, right: number = 1, bottom: number = 1) {
    this.left = left;
    this.top = top;
    this.right = right;
    this.bottom = bottom;
  }
}

export interface PreparedPhoto {
  dataUrl: string;
  aspect: number;
}

// Both preview and inference use the same upright pixel coordinate system.
export async function preparePhoto(uri: string, crop: BirdCrop, preview: boolean): Promise<PreparedPhoto> {
  const file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  let source: image.ImageSource | undefined;
  let pixels: image.PixelMap | undefined;
  let packer: image.ImagePacker | undefined;
  try {
    source = image.createImageSource(file.fd);
    const info = await source.getImageInfo();
    const ratio = Math.min(1, (preview ? 1000 : 2560) / Math.max(info.size.width, info.size.height));
    pixels = await source.createPixelMap({ editable: true, desiredSize: {
      width: Math.max(1, Math.round(info.size.width * ratio)), height: Math.max(1, Math.round(info.size.height * ratio)) } });
    let orientation = '';
    try { orientation = await source.getImageProperty(image.PropertyKey.ORIENTATION); } catch (_) {}
    const names = ['Top-left', 'Top-right', 'Bottom-right', 'Bottom-left', 'Left-top', 'Right-top', 'Right-bottom', 'Left-bottom'];
    const mode = names.indexOf(orientation) + 1 || Number(orientation);
    if (mode === 2 || mode === 5 || mode === 7) await pixels.flip(true, false);
    if (mode === 4) await pixels.flip(false, true);
    if (mode === 3) await pixels.rotate(180);
    if (mode === 6 || mode === 7) await pixels.rotate(90);
    if (mode === 5 || mode === 8) await pixels.rotate(270);
    const size = (await pixels.getImageInfo()).size;
    const x = Math.floor(crop.left * size.width);
    const y = Math.floor(crop.top * size.height);
    const width = Math.ceil(crop.right * size.width) - x;
    const height = Math.ceil(crop.bottom * size.height) - y;
    if (width !== size.width || height !== size.height) await pixels.crop({ x, y, size: { width, height } });
    const scale = 1280 / Math.max(width, height);
    if (scale < 1) await pixels.scale(scale, scale);
    packer = image.createImagePacker();
    const bytes = await packer.packToData(pixels, { format: 'image/jpeg', quality: 85 });
    return { dataUrl: 'data:image/jpeg;base64,' + new util.Base64Helper().encodeToStringSync(new Uint8Array(bytes)),
      aspect: width / height };
  } finally {
    try { await packer?.release(); } finally {
      try { await pixels?.release(); } finally {
        try { await source?.release(); } finally { fs.closeSync(file); }
      }
    }
  }
}
