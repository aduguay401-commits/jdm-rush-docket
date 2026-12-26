// Older open Garage tabs may still try to submit a message.
export function POST() {
  return Response.json(
    { error: "Garage messages are read-only. Please reply by email or contact us on WhatsApp." },
    { status: 410 }
  );
}
