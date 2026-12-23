/**
 * Validation & 7:9 crop utilities for Employee Registration Passport-Size Photograph.
 *
 * BEZENT proposed upload standards:
 * - Format: JPG, JPEG or PNG
 * - File size: 20 KB – 200 KB
 * - Recommended dimensions: 350 × 450 px (7:9 aspect ratio)
 */

export const PASSPORT_PHOTO_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png'] as const;

export const PASSPORT_PHOTO_ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png'] as const;

export const PASSPORT_PHOTO_MIN_BYTES = 20 * 1024; // 20 KB
export const PASSPORT_PHOTO_MAX_BYTES = 200 * 1024; // 200 KB

export const PASSPORT_PHOTO_RECOMMENDED_WIDTH = 350;
export const PASSPORT_PHOTO_RECOMMENDED_HEIGHT = 450;
export const PASSPORT_PHOTO_ASPECT_RATIO = 7 / 9;

export const PASSPORT_PHOTO_MIN_WIDTH = 200;
export const PASSPORT_PHOTO_MIN_HEIGHT = 250;

export interface PassportPhotoValidationResult {
  valid: boolean;
  error?: string;
}

export function formatPhotoFileSize(bytes: number): string {
  if (bytes === 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Validates file format (JPG, JPEG, PNG) and file size (20 KB – 200 KB).
 */
export function validatePassportPhotoFile(file: {
  name: string;
  type: string;
  size: number;
}): PassportPhotoValidationResult {
  const lowerName = file.name.toLowerCase();
  const hasValidExt = PASSPORT_PHOTO_ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasValidMime =
    !file.type ||
    (PASSPORT_PHOTO_ALLOWED_MIME_TYPES as readonly string[]).includes(file.type.toLowerCase());

  if (!hasValidExt || !hasValidMime) {
    return {
      valid: false,
      error: 'Invalid file format. Please upload a JPG, JPEG, or PNG photograph.',
    };
  }

  if (file.size < PASSPORT_PHOTO_MIN_BYTES) {
    return {
      valid: false,
      error: `File size (${formatPhotoFileSize(file.size)}) is below the minimum 20 KB requirement.`,
    };
  }

  if (file.size > PASSPORT_PHOTO_MAX_BYTES) {
    return {
      valid: false,
      error: `File size (${formatPhotoFileSize(file.size)}) exceeds the maximum 200 KB limit.`,
    };
  }

  return { valid: true };
}

/**
 * Validates image dimensions against BEZENT's passport-photo standards.
 */
export function validatePassportPhotoDimensions(
  width: number,
  height: number,
): PassportPhotoValidationResult {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return {
      valid: false,
      error: 'Unable to read image dimensions. Please select a valid photograph.',
    };
  }

  if (width < PASSPORT_PHOTO_MIN_WIDTH || height < PASSPORT_PHOTO_MIN_HEIGHT) {
    return {
      valid: false,
      error: `Image dimensions (${width} × ${height} px) are too small. Recommended dimensions are 350 × 450 pixels (7:9 aspect ratio).`,
    };
  }

  return { valid: true };
}

/**
 * Reads an image file into a persistent data URL and validates its natural dimensions.
 */
export async function loadAndValidatePassportPhoto(
  file: File,
): Promise<
  { valid: true; dataUrl: string; width: number; height: number } | { valid: false; error: string }
> {
  const fileCheck = validatePassportPhotoFile(file);
  if (!fileCheck.valid) {
    return { valid: false, error: fileCheck.error! };
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read photograph file.'));
    reader.readAsDataURL(file);
  }).catch(() => '');

  if (!dataUrl) {
    return { valid: false, error: 'Unable to read the selected photograph.' };
  }

  const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Invalid image file.'));
    img.src = dataUrl;
  }).catch(() => null);

  if (!dims) {
    return {
      valid: false,
      error: 'Unable to decode the selected image. Please choose a valid JPG or PNG file.',
    };
  }

  const dimCheck = validatePassportPhotoDimensions(dims.width, dims.height);
  if (!dimCheck.valid) {
    return { valid: false, error: dimCheck.error! };
  }

  return {
    valid: true,
    dataUrl,
    width: dims.width,
    height: dims.height,
  };
}

export interface CropParams {
  zoom: number;
  offsetX: number; // normalized [-1, 1] relative to pan range
  offsetY: number; // normalized [-1, 1] relative to pan range
}

/**
 * Renders the source image onto a 350 × 450 (7:9) canvas with cover-fit, zoom, and pan,
 * returning a data URL encoded within the 20 KB – 200 KB range without distortion.
 */
export function drawPassportCropToCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  params: CropParams,
  targetWidth = PASSPORT_PHOTO_RECOMMENDED_WIDTH,
  targetHeight = PASSPORT_PHOTO_RECOMMENDED_HEIGHT,
): void {
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const imgAspect = img.naturalWidth / img.naturalHeight;
  const targetAspect = targetWidth / targetHeight;

  let baseDrawWidth: number;
  let baseDrawHeight: number;
  if (imgAspect > targetAspect) {
    baseDrawHeight = targetHeight;
    baseDrawWidth = targetHeight * imgAspect;
  } else {
    baseDrawWidth = targetWidth;
    baseDrawHeight = targetWidth / imgAspect;
  }

  const zoom = Math.max(1, Math.min(3, params.zoom));
  const drawWidth = baseDrawWidth * zoom;
  const drawHeight = baseDrawHeight * zoom;

  const maxShiftX = Math.max(0, (drawWidth - targetWidth) / 2);
  const maxShiftY = Math.max(0, (drawHeight - targetHeight) / 2);

  const clampedX = Math.max(-1, Math.min(1, params.offsetX));
  const clampedY = Math.max(-1, Math.min(1, params.offsetY));

  const dx = (targetWidth - drawWidth) / 2 + clampedX * maxShiftX;
  const dy = (targetHeight - drawHeight) / 2 + clampedY * maxShiftY;

  ctx.drawImage(img, dx, dy, drawWidth, drawHeight);
}

export async function exportCroppedPassportPhoto(
  dataUrl: string,
  params: CropParams,
): Promise<{ dataUrl: string; sizeBytes: number; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load image for cropping.'));
    image.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  drawPassportCropToCanvas(canvas, img, params);

  // Encode as JPEG starting at high quality and step down only if > 200 KB
  let quality = 0.92;
  let outUrl = canvas.toDataURL('image/jpeg', quality);
  let sizeBytes = estimateDataUrlBytes(outUrl);

  while (sizeBytes > PASSPORT_PHOTO_MAX_BYTES && quality > 0.5) {
    quality = Math.max(0.5, quality - 0.08);
    outUrl = canvas.toDataURL('image/jpeg', quality);
    sizeBytes = estimateDataUrlBytes(outUrl);
  }

  return {
    dataUrl: outUrl,
    sizeBytes,
    width: PASSPORT_PHOTO_RECOMMENDED_WIDTH,
    height: PASSPORT_PHOTO_RECOMMENDED_HEIGHT,
  };
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] ?? '';
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}
