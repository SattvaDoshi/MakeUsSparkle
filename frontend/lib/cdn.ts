/** Cloudinary quality presets: `auto` balances size and detail, `best` keeps fine detail (product photography). */
export type CdnQuality = "auto" | "best";

const isTransformable = (url: string) =>
  url.includes("res.cloudinary.com") && url.includes("/image/upload/") && !/\/image\/upload\/[^/]*(f_auto|w_\d+)/.test(url);

/** Cloudinary: ask for an auto-format (WebP/AVIF), auto-quality, width-capped rendition of an uploaded image. */
export function cdnImage(url: string | null | undefined, width: number, quality: CdnQuality = "auto"): string {
  if (!url) return "";
  if (!isTransformable(url)) return url;
  const q = quality === "best" ? "q_auto:best" : "q_auto";
  return url.replace("/image/upload/", `/image/upload/f_auto,${q},c_limit,w_${width}/`);
}

/** A `srcSet` of Cloudinary renditions so the browser picks one sharp enough for the screen's pixel density. */
export function cdnSrcSet(url: string | null | undefined, widths: number[], quality: CdnQuality = "auto"): string | undefined {
  if (!url || !isTransformable(url)) return undefined;
  return widths.map((w) => `${cdnImage(url, w, quality)} ${w}w`).join(", ");
}
