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
// n8n webhook for "Generate professional report". Set VITE_PROFESSIONAL_REPORT_URL
// in .env.local; development falls back to a local n8n.
const PROFESSIONAL_URL =
  import.meta.env?.VITE_PROFESSIONAL_REPORT_URL ||
  (import.meta.env?.DEV
    ? "http://localhost:5678/webhook/nidel-professional-report"
    : "");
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

// Groq's free plan allows only a few requests a minute. Its "busy" reply says how
// long to wait ("Please try again in 13.5s", "7m12s"); a daily limit says "per day".
export function retrySeconds(text) {
  const m = /try again in\s+([\d.hms]+)/i.exec(String(text || ""));
  if (!m) return null;
  const units = { h: 3600, m: 60, s: 1, ms: 0.001 };
  let total = 0;
  for (const [, n, unit] of m[1].matchAll(/([\d.]+)(h|ms|m|s)/g))
    total += Number(n) * units[unit];
  return total > 0 ? total : null;
}
const roughly = (seconds) =>
  seconds < 90
    ? "a minute"
    : seconds < 90 * 60
      ? `${Math.ceil(seconds / 60)} minutes`
      : `${Math.ceil(seconds / 3600)} hours`;
export function aiBusyError(body = {}) {
  const detail = String(body.detail || "");
  const wait = retrySeconds(detail);
  const daily = /per day|\((TPD|RPD)\)/i.test(detail);
  const e = Error(
    daily
      ? `The free Groq plan has used up today's AI limit. Try again in about ${wait ? roughly(wait) : "a few hours"}.`
      : body.error || "The AI is busy right now. Please try again in a minute.",
  );
  e.status = 429;
  e.retryIn = wait;
  e.daily = daily;
  return e;
}

export function professionalError(e) {
  return /schema cache|does not exist|Could not find/i.test(e?.message || "")
    ? "Professional reports are not set up yet. Run supabase/04-professional-reports.sql in your project."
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
      if (response.status === 429) throw aiBusyError(body);
      throw Error(
        body.error ||
          "The AI could not write a description right now. Please try again.",
      );
    },
    // The inspector's working copy of the AI-written professional report.
    loadProfessional: async (requestId) =>
      result(
        client
          .from("inspection_professional_drafts")
          .select("*")
          .eq("request_id", requestId)
          .maybeSingle(),
      ),
    saveProfessional: (requestId, data) =>
      result(
        client.rpc("save_professional_draft", {
          request_id: requestId,
          payload: data,
        }),
      ),
    // Asks the n8n workflow to write the professional report from all sections.
    // On the free AI plan this takes a few minutes.
    async professionalReport(requestId, sections, url = PROFESSIONAL_URL) {
      if (!url)
        throw Error(
          "The professional report is not set up. Add VITE_PROFESSIONAL_REPORT_URL to .env.local.",
        );
      if (!client) throw Error("Supabase is not connected.");
      const { data } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) throw Error("Your login has expired. Please sign in again.");
      let response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({ requestId, sections }),
        });
      } catch {
        throw Error(
          "Couldn't reach the AI service. Check that n8n is running, the professional report workflow is active and its Allowed Origins include this site.",
        );
      }
      const body = await response.json().catch(() => ({}));
      if (response.ok && Array.isArray(body.sections)) return body;
      if (response.status === 404)
        throw Error(
          "The professional report workflow isn't switched on. Activate it in n8n.",
        );
      throw Error(
        body.error ||
          "The AI could not write the professional report right now. Please try again.",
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
