/**
 * Client-side image optimization pipeline for resizing and compressing uploaded photos
 * before dispatching base64 payloads to AI vision endpoints.
 */

export interface ImageOptimizeOptions {
  /** Maximum width or height in pixels after scaling. Defaults to 1024. */
  maxDimension?: number;
  /** JPEG encoding quality between 0.1 and 1.0. Defaults to 0.78. */
  quality?: number;
  /** Files smaller than this threshold (bytes) skip canvas recompression. Defaults to 120 KB. */
  skipThresholdBytes?: number;
}

export interface OptimizedImageResult {
  dataUrl: string;
  base64: string;
  mimeType: string;
  originalBytes: number;
  optimizedBytes: number;
  wasCompressed: boolean;
}

const DEFAULT_MAX_DIMENSION = 1024;
const DEFAULT_QUALITY = 0.78;
const DEFAULT_SKIP_THRESHOLD_BYTES = 120 * 1024;

/**
 * Estimates raw binary size in bytes from a base64 payload string.
 */
export function estimateBase64Bytes(base64: string): number {
  if (!base64) return 0;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Calculates aspect-ratio-preserving target dimensions bounded by `maxDimension`.
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxDimension = DEFAULT_MAX_DIMENSION
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  if (width <= maxDimension && height <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(blob);
  });
}

function splitDataUrl(dataUrl: string, fallbackMime = 'image/jpeg'): { base64: string; mimeType: string } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return { base64: '', mimeType: fallbackMime };
  }
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/^data:([^;]+);/i);
  return {
    base64: dataUrl.slice(commaIdx + 1),
    mimeType: mimeMatch?.[1] || fallbackMime,
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for compression.'));
    img.src = src;
  });
}

/**
 * Compresses and scales an image Blob/File in browser memory via offscreen canvas.
 * Falls back cleanly to raw data URL encoding when canvas APIs are unavailable.
 */
export async function compressImageBlob(
  blob: Blob,
  options?: ImageOptimizeOptions
): Promise<OptimizedImageResult> {
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options?.quality ?? DEFAULT_QUALITY;
  const skipThreshold = options?.skipThresholdBytes ?? DEFAULT_SKIP_THRESHOLD_BYTES;

  const rawDataUrl = await readBlobAsDataUrl(blob);
  const rawParts = splitDataUrl(rawDataUrl, blob.type || 'image/jpeg');
  const originalBytes = blob.size || estimateBase64Bytes(rawParts.base64);

  if (
    originalBytes <= skipThreshold ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined'
  ) {
    return {
      dataUrl: rawDataUrl,
      base64: rawParts.base64,
      mimeType: rawParts.mimeType,
      originalBytes,
      optimizedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  try {
    const img = await loadHtmlImage(rawDataUrl);
    const { width, height } = computeTargetDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable.');
    }

    ctx.drawImage(img, 0, 0, width, height);
    const compressedUrl = canvas.toDataURL('image/jpeg', quality);
    const compressedParts = splitDataUrl(compressedUrl, 'image/jpeg');
    const compressedBytes = estimateBase64Bytes(compressedParts.base64);

    if (compressedParts.base64 && compressedBytes < originalBytes) {
      return {
        dataUrl: compressedUrl,
        base64: compressedParts.base64,
        mimeType: 'image/jpeg',
        originalBytes,
        optimizedBytes: compressedBytes,
        wasCompressed: true,
      };
    }
  } catch {
    // Graceful fallback to raw image bytes if canvas decoding is blocked
  }

  return {
    dataUrl: rawDataUrl,
    base64: rawParts.base64,
    mimeType: rawParts.mimeType,
    originalBytes,
    optimizedBytes: originalBytes,
    wasCompressed: false,
  };
}

/**
 * Fetches an asset URL and produces a compressed base64 representation ready for AI analysis.
 */
export async function compressImageUrl(
  url: string,
  options?: ImageOptimizeOptions
): Promise<OptimizedImageResult | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await compressImageBlob(blob, options);
  } catch {
    return null;
  }
}
