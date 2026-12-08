const FRAME_BLOCKING_HEADERS = new Set([
  'content-security-policy',
  'content-security-policy-report-only',
  'x-frame-options',
]);

// Strips frame-ancestors restrictions during local recording so strict apps mount inside the Studio iframe.
export function stripFrameBlockingHeaders(headers: Record<string, string>): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [headerName, headerValue] of Object.entries(headers)) {
    if (!FRAME_BLOCKING_HEADERS.has(headerName.toLowerCase())) {
      cleaned[headerName] = headerValue;
    }
  }
  return cleaned;
}
