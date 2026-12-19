/** AdSense seller declaration; 404 until the publisher id is configured. */
export function GET(): Response {
  const publisher = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim().replace(/^ca-/, "");
  if (!publisher) return new Response("Not Found", { status: 404 });
  return new Response(`google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
