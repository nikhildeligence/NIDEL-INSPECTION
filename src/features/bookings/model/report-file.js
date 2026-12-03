export async function validateReportFile(file) {
  if (
    !file ||
    file.type !== "application/pdf" ||
    !file.size ||
    file.size > 10485760
  )
    throw Error("Choose a non-empty PDF up to 10 MB.");
  if (
    new TextDecoder().decode(await file.slice(0, 5).arrayBuffer()) !== "%PDF-"
  )
    throw Error("Choose a genuine PDF file.");
}
