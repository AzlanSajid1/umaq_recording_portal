import { validateRequest } from '../../../lib/validation.js';
export const runtime = 'nodejs';
export const maxDuration = 60;
export async function GET() {
  return Response.json({ configured: !!(process.env.GOOGLE_SCRIPT_URL && process.env.PORTAL_SECRET) }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function POST(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return Response.json({ error: 'Origin rejected.' }, { status: 403 });
  const url = process.env.GOOGLE_SCRIPT_URL;
  const secret = process.env.PORTAL_SECRET;
  if (!url || !secret) return Response.json({ error: 'The team has not connected Google storage yet. You can still try recording below.' }, { status: 503 });
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) return Response.json({ error: 'The backend URL is not configured correctly.' }, { status: 503 });
  let p;
  try {
    if (Number(request.headers.get('content-length')) > 3_500_000) throw new Error('Recording too large.');
    const raw = await request.text();
    if (raw.length > 3_500_000) throw new Error('Recording too large.');
    p = validateRequest(JSON.parse(raw));
  } catch (e) { return Response.json({ error: e.message || 'Invalid request.' }, { status: 400 }); }
  try {
    const upstream = await fetch(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...p, secret }), signal: AbortSignal.timeout(50_000), cache: 'no-store' });
    if (!upstream.ok) throw new Error('upstream');
    const result = await upstream.json();
    if (!result.ok) return Response.json({ error: result.error || 'Submission failed. Your draft is kept on this device.' }, { status: 400 });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return Response.json({ error: 'Google did not confirm the request. Your draft is kept. Retry with the same recording to avoid duplicates.' }, { status: 502 }); }
}
