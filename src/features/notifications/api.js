/*
SHARED CONNECTION for email alert settings (tests and previews pass their own).
*/
import { supabase } from "../../lib/supabase.js";
import { createAlertService } from "./alert-groups.js";

export const alertService = createAlertService(supabase);
