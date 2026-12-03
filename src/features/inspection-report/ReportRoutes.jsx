// Connects the report page and the camera flow to Supabase for signed-in inspectors.
import React from "react";
import ReportBuilder from "./pages/ReportBuilder.jsx";
import CapturePage from "./pages/CapturePage.jsx";
import { createReportService } from "./services/report-service.js";
import { createBookingService } from "../bookings/services/booking-service.js";
import { supabase } from "../../lib/supabase.js";

const bookingApi = createBookingService(supabase);
const reportApi = createReportService(supabase);

export default function ReportPage({ id, user, navigate }) {
  return (
    <ReportBuilder
      requestId={id}
      user={user}
      bookingApi={bookingApi}
      reportApi={reportApi}
      navigate={navigate}
    />
  );
}

export function CaptureRoute({ id, user, navigate }) {
  return (
    <CapturePage
      requestId={id}
      user={user}
      bookingApi={bookingApi}
      reportApi={reportApi}
      navigate={navigate}
    />
  );
}
