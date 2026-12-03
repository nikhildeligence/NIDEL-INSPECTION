/*
SHARED CONNECTIONS used by the booking screens by default (tests and previews
pass their own). One booking service and one report service for the whole app.
*/
import { supabase } from "../../../lib/supabase.js";
import { createBookingService } from "./booking-service.js";
import { createReportService } from "../../inspection-report/services/report-service.js";

export const service = createBookingService(supabase);
export const reportService = createReportService(supabase);
