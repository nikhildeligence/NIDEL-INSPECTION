export const SUPPORTING_FILE_TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
export async function validateSupportingFile(file) {
  if (
    !file ||
    !SUPPORTING_FILE_TYPES[file.type] ||
    !file.size ||
    file.size > 10 * 1024 * 1024
  )
    throw Error("Choose a PDF, JPG, PNG or WebP file up to 10 MB.");
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = (a, b) => String.fromCharCode(...bytes.slice(a, b));
  const valid =
    file.type === "application/pdf"
      ? ascii(0, 5) === "%PDF-"
      : file.type === "image/jpeg"
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : file.type === "image/png"
          ? bytes[0] === 137 &&
            ascii(1, 4) === "PNG" &&
            bytes[4] === 13 &&
            bytes[5] === 10 &&
            bytes[6] === 26 &&
            bytes[7] === 10
          : ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  if (!valid)
    throw Error(
      "The file content does not match its type. Choose a valid PDF or image.",
    );
  return SUPPORTING_FILE_TYPES[file.type];
}
