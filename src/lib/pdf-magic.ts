const PDF_MAGIC_HEADER = "%PDF-";

/**
 * Checks whether a byte buffer starts with the standard PDF magic header.
 */
export function isPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < PDF_MAGIC_HEADER.length) {
    return false;
  }
  const header = String.fromCharCode(...bytes.slice(0, PDF_MAGIC_HEADER.length));
  return header === PDF_MAGIC_HEADER;
}
