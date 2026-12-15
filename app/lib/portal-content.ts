export type PhotoEdit = { src?: string; alt?: string; size?: number; fit?: "cover" | "contain"; x?: number; y?: number };
export type PortalContent = { texts: Record<string, string>; photos: Record<string, PhotoEdit>; hidden: Record<string, boolean> };
export const emptyContent = (): PortalContent => ({ texts: {}, photos: {}, hidden: {} });
const origin = (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://epanlocaznmaydpnzomr.supabase.co").replace(/\/$/, "");
export function safePhotoUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (/^\/images\/[a-zA-Z0-9/_. -]+$/.test(value) && !value.includes("..")) return true;
  try {
    const url = new URL(value);
    return url.origin === origin && url.pathname.startsWith("/storage/v1/object/public/portal-assets/") && !url.username && !url.password;
  } catch { return false; }
}
export function normalizeContent(value: unknown): PortalContent {
  const result = emptyContent();
  if (!value || typeof value !== "object") return result;
  const raw = value as Partial<PortalContent>;
  const validKey = (key: string) => /^[a-zA-Z0-9_.-]{1,120}$/.test(key) && !["__proto__", "constructor", "prototype"].includes(key);
  for (const [key, text] of Object.entries(raw.texts || {}))
    if (validKey(key) && typeof text === "string") result.texts[key] = text.slice(0, 10000);
  for (const [key, hidden] of Object.entries(raw.hidden || {}))
    if (validKey(key) && typeof hidden === "boolean") result.hidden[key] = hidden;
  for (const [key, photo] of Object.entries(raw.photos || {})) {
    if (!validKey(key) || !photo || typeof photo !== "object") continue;
    const edit: PhotoEdit = {};
    if (safePhotoUrl(photo.src)) edit.src = photo.src;
    if (typeof photo.alt === "string") edit.alt = photo.alt.slice(0, 500);
    if (photo.fit === "cover" || photo.fit === "contain") edit.fit = photo.fit;
    for (const field of ["size", "x", "y"] as const) {
      const n = photo[field];
      if (typeof n === "number" && Number.isFinite(n))
        edit[field] = Math.max(field === "size" ? 25 : 0, Math.min(field === "size" ? 150 : 100, n));
    }
    result.photos[key] = edit;
  }
  return result;
}
