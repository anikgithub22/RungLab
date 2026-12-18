import type { ArtifactFile, UploadedImage } from '../types/workbench';

/**
 * Computes a deterministic SHA-256 hex digest of the currently loaded input
 * text/files and attached image metadata using the browser Web Crypto API.
 */
export async function computeInputSha256(
  files: ArtifactFile[],
  images: UploadedImage[]
): Promise<string> {
  const payload = JSON.stringify({
    files: files.map((f) => ({
      name: f.name,
      role: f.role || 'logic',
      content: f.content,
    })),
    images: images.map((img) => ({
      name: img.name,
      mimeType: img.mimeType,
      base64Prefix: img.base64Data.slice(0, 256),
      length: img.base64Data.length,
    })),
  });

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(payload);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Deterministic fallback if SubtleCrypto is unavailable in non-secure context
  let h1 = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    h1 ^= payload.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(64, '0');
}
