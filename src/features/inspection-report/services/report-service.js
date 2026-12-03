/*
REPORT DATA ACCESS: the plan, each section, photos and saved options in Supabase.
Writes go through permission-checked database functions (supabase/02-inspection-reports.sql).
Each section saves separately and merges only the keys sent, so a phone taking
photos and a computer writing descriptions can work on the same report at once.
Media is private; the inspector sees it through links that expire after an hour.
*/
import { validateMediaFile } from "../model/report-media.js";
import { uuid } from "../../../lib/uuid.js";
import { quietly } from "../../../lib/logger.js";

const BUCKET = "inspection-media";
// Private photo links: an hour for the inspector's own screens (refreshed
// before they expire), 10 minutes for photos sent to the AI description.
const PHOTO_LINK_SECONDS = 60 * 60;
const AI_PHOTO_LINK_SECONDS = 10 * 60;
// n8n webhook for "Generate AI description" (n8n/README.md). Set
// VITE_AI_DESCRIPTION_URL in .env.local; development falls back to a local n8n.
const AI_URL =
  import.meta.env?.VITE_AI_DESCRIPTION_URL ||
  (import.meta.env?.DEV
    ? "http://localhost:5678/webhook/nidel-ai-description"
    : "");

export function reportError(e) {
  return /schema cache|does not exist|Could not find|Bucket not found/i.test(
    e?.message || "",
  )
    ? "Report storage is not set up yet. Run supabase/02-inspection-reports.sql in your project. Nothing was saved."
    : e?.message || "Could not reach the server. Please try again.";
}

// Database media row → the shape the screens use.
export const toMedia = (row) => ({
  id: row.id,
  sectionId: row.section_id,
  path: row.object_path,
  name: row.file_name,
  type: row.content_type,
  size: row.byte_size,
  caption: row.caption || "",
  createdAt: row.created_at,
});

export function createReportService(client) {
  const result = async (promise) => {
    if (!client) throw Error("Supabase is not connected.");
    const { data, error } = await promise;
    if (error) throw error;
    return data;
  };
  return {
    async load(requestId) {
      const [draft, sections, media] = await Promise.all([
        result(
          client
            .from("inspection_report_drafts")
            .select("*")
            .eq("request_id", requestId)
            .maybeSingle(),
        ),
        result(
          client
            .from("inspection_report_sections")
            .select("*")
            .eq("request_id", requestId),
        ),
        result(
          client
            .from("inspection_report_media")
            .select("*")
            .eq("request_id", requestId)
            .order("created_at"),
        ),
      ]);
      return { draft, sections: sections || [], media: media || [] };
    },
    saveDraft: (requestId, version, data) =>
      result(
        client.rpc("save_report_draft", {
          request_id: requestId,
          expected_version: version,
          payload: data,
        }),
      ),
    saveSection: (requestId, sectionId, patch) =>
      result(
        client.rpc("save_report_section", {
          request_id: requestId,
          section_id: sectionId,
          patch,
        }),
      ),
    library: async (userId) =>
      (
        await result(
          client
            .from("inspector_report_library")
            .select("data")
            .eq("user_id", userId)
            .maybeSingle(),
        )
      )?.data || {},
    saveLibrary: (data) =>
      result(client.rpc("save_report_library", { payload: data })),
    // Upload the file, then record it. Repeating with the same id is safe.
    async uploadMedia(requestId, sectionId, file, id = uuid()) {
      const ext = await validateMediaFile(file);
      const path = `${requestId}/${id}.${ext}`;
      const { error } = await client.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error && !/already exists|duplicate/i.test(error.message || ""))
        throw error;
      return toMedia(
        await result(
          client.rpc("add_report_media", {
            request_id: requestId,
            media_id: id,
            section_id: sectionId,
            object_path: path,
            file_name: file.name.slice(0, 200),
            content_type: file.type,
            byte_size: file.size,
          }),
        ),
      );
    },
    caption: async (mediaId, caption) =>
      toMedia(
        await result(
          client.rpc("caption_report_media", {
            media_id: mediaId,
            caption_text: caption,
          }),
        ),
      ),
    async removeMedia(mediaId) {
      const path = await result(
        client.rpc("remove_report_media", { media_id: mediaId }),
      );
      if (path)
        await client.storage
          .from(BUCKET)
          .remove([path])
          .catch(quietly("removing a deleted photo's file"));
    },
    async mediaLinks(paths) {
      if (!paths.length) return {};
      const rows = await result(
        client.storage.from(BUCKET).createSignedUrls(paths, PHOTO_LINK_SECONDS),
      );
      return Object.fromEntries(
        rows.filter((r) => r.signedUrl).map((r) => [r.path, r.signedUrl]),
      );
    },
    mediaBlob: (path) => result(client.storage.from(BUCKET).download(path)),
    // Asks the n8n workflow to draft one section's description. The inspector's
    // login proves who is asking; photos go as links that expire in 10 minutes.
    async aiDescription(requestId, request, photoPaths = [], url = AI_URL) {
      if (!url)
        throw Error(
          "AI descriptions are not set up. Add VITE_AI_DESCRIPTION_URL to .env.local.",
        );
      if (!client) throw Error("Supabase is not connected.");
      const { data } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) throw Error("Your login has expired. Please sign in again.");
      const photos = photoPaths.length
        ? (
            await result(
              client.storage
                .from(BUCKET)
                .createSignedUrls(photoPaths, AI_PHOTO_LINK_SECONDS),
            )
          )
            .filter((r) => r.signedUrl)
            .map((r) => r.signedUrl)
        : [];
      let response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({ ...request, requestId, photos }),
        });
      } catch {
        throw Error(
          "Couldn't reach the AI service. Check that n8n is running, the workflow is published and its Allowed Origins include this site.",
        );
      }
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.description)
        return { description: body.description, model: body.model || "" };
      if (response.status === 404)
        throw Error(
          "The AI workflow isn't switched on. Publish (activate) it in n8n.",
        );
      throw Error(
        body.error ||
          "The AI could not write a description right now. Please try again.",
      );
    },
    // Live changes from other devices. Returns a function that stops listening.
    subscribe(requestId, { onSection, onMedia, onDraft }) {
      if (!client?.channel) return () => {};
      const filter = `request_id=eq.${requestId}`;
      const channel = client
        .channel("report-" + requestId)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "inspection_report_sections",
            filter,
          },
          (p) => onSection?.(p.new),
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "inspection_report_media",
            filter,
          },
          (p) => onMedia?.("add", toMedia(p.new)),
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "inspection_report_media",
            filter,
          },
          (p) => onMedia?.("update", toMedia(p.new)),
        )
        // Delete events can't be filtered by request; unknown ids are ignored.
        .on(
          "postgres_changes",
          {
            event: "DELETE",
            schema: "public",
            table: "inspection_report_media",
          },
          (p) => p.old?.id && onMedia?.("remove", { id: p.old.id }),
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "inspection_report_drafts",
            filter,
          },
          (p) => onDraft?.(p.new),
        )
        .subscribe();
      return () => client.removeChannel(channel);
    },
  };
}
