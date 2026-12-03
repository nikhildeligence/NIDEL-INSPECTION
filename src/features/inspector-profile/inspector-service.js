/*
INSPECTOR DATA ACCESS: Called by InspectorProfile.jsx.
Profile records and documents use separate Supabase APIs.
Deployed database functions and storage policies must enforce ownership; browser checks alone cannot.
*/
import { supabase } from "../../lib/supabase.js";
import { safeDocumentName, validateDocument } from "./inspector-model.js";
import { uuid } from "../../lib/uuid.js";
// This name must match the configured Supabase storage bucket.
const bucket = "inspector-documents";
// Credential documents open through links that expire after 60 seconds.
const DOCUMENT_LINK_SECONDS = 60;
// Turn missing table/function/bucket errors into a message for the page.
export function profileError(error) {
  if (
    ["42P01", "PGRST205", "PGRST202"].includes(error?.code) ||
    /schema cache|does not exist|Bucket not found/i.test(error?.message || "")
  )
    return "Profile storage is not configured correctly. Please contact support. Your changes have not been saved.";
  return error?.message || "Could not reach Supabase. Please try again.";
}
export const inspectorService = {
  // Load this user's saved profile. maybeSingle permits no saved profile yet.
  async load(id) {
    const { data, error } = await supabase
      .from("inspector_profiles")
      .select("*")
      .eq("user_id", id)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
  // RPC calls a database function. expected_version lets it detect competing edits; finish requests completion.
  // Check that the returned row belongs to the expected user.
  async save(id, data, version, finish) {
    const { data: result, error } = await supabase.rpc(
      "save_inspector_profile",
      { payload: data, expected_version: version, finish },
    );
    if (error) throw error;
    if (!result?.[0] || result[0].user_id !== id)
      throw Error("Save could not be confirmed.");
    return result[0];
  },
  // List up to 100 documents in the user folder, newest first.
  async documents(id) {
    const { data, error } = await supabase.storage.from(bucket).list(id, {
      limit: 100,
      sortBy: { column: "created_at", order: "desc" },
    });
    if (error) throw error;
    return (data || [])
      .filter((x) => x.id)
      .map((x) => ({ ...x, path: id + "/" + x.name }));
  },
  // Validate size/type, add a random ID to avoid name collisions, and upload without overwriting.
  async upload(id, file, kind) {
    await validateDocument(file);
    const path = `${id}/${kind}__${uuid()}__${safeDocumentName(file.name)}`;
    const { error } = await supabase.storage
      .from(bucket)
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    return path;
  },
  // Delete the specified file; the page requests confirmation before calling this.
  async remove(path) {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) throw error;
  },
  // Create a temporary viewing link valid for 60 seconds, rather than a permanent public URL.
  async link(path) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, DOCUMENT_LINK_SECONDS);
    if (error) throw error;
    return data.signedUrl;
  },
};
