/*
REPORT PHOTOS AND VIDEOS: file checks before upload.
The file's first bytes must match its type, so a renamed file is refused.
Storage enforces the same types and the 20 MB limit on the server.
*/
export const MEDIA_TYPES = {
  "image/jpeg": { ext: "jpg", max: 10 * 1024 * 1024 },
  "image/png": { ext: "png", max: 10 * 1024 * 1024 },
  "image/webp": { ext: "webp", max: 10 * 1024 * 1024 },
  "video/mp4": { ext: "mp4", max: 20 * 1024 * 1024 },
};
export const MEDIA_ACCEPT = Object.keys(MEDIA_TYPES).join(",");
export const MEDIA_HINT =
  "JPG, PNG or WebP up to 10 MB · MP4 video up to 20 MB";
export const MAX_MEDIA_PER_SECTION = 30;
// The house photo (cover of the professional report) is stored like any photo,
// under this name instead of a section's.
export const HOUSE_PHOTO = "report.house-photo";
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

export async function validateMediaFile(file) {
  const rule = MEDIA_TYPES[file?.type];
  if (!file || !rule)
    throw Error(
      `${file?.name || "This file"}: choose a JPG, PNG, WebP or MP4 file.`,
    );
  if (!file.size || file.size > rule.max)
    throw Error(
      `${file.name}: ${file.type.startsWith("video/") ? "videos" : "photos"} can be up to ${rule.max / 1048576} MB.`,
    );
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = (a, b) => String.fromCharCode(...bytes.slice(a, b));
  const valid =
    file.type === "image/jpeg"
      ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : file.type === "image/png"
        ? bytes[0] === 137 && ascii(1, 4) === "PNG"
        : file.type === "image/webp"
          ? ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP"
          : ascii(4, 8) === "ftyp";
  if (!valid)
    throw Error(`${file.name}: the file content does not match its type.`);
  return rule.ext;
}

export const isVideo = (media) => media?.type?.startsWith("video/");

export function fileSize(bytes) {
  return bytes < 1048576
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;
}
