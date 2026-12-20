// Transcribir audio para el asistente (José Carrizo e Hijos).
// En el iPhone con la app instalada no hay dictado del navegador: la app graba el audio
// mientras mantenés apretada la gota y lo manda acá para pasarlo a texto.
// Usa GROQ_API_KEY (Whisper large v3 turbo, tiene plan gratis) o, si no está, OPENAI_API_KEY (gpt-4o-mini-transcribe).
// Body: {"audio": base64, "tipo": "audio/mp4"} con el token del usuario. Respuesta: {"texto": "..."}
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info" };
const json = (o: any, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "content-type": "application/json" } });
const EXT: Record<string, string> = { "audio/mp4": "m4a", "audio/aac": "m4a", "audio/x-m4a": "m4a", "audio/webm": "webm", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav" };
const VOCAB = "Mantenimiento de piletas en Mar del Plata. Visita, cliente, cloro granulado, pastillas, clarificador, regulador de pH, alguicida, floculante, kit básico, Farina, abono, edificio, retrolavado, barrefondo, aspiradora, agendá, anotá, registrá, pedido.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const u = tok ? await sb.auth.getUser(tok) : null;
    if (!u?.data?.user) return json({ error: "no autorizado" }, 401);
    const p = await sb.from("perfiles").select("activo").eq("id", u.data.user.id).maybeSingle();
    if (!p.data || p.data.activo === false) return json({ error: "no sos del equipo" }, 403);

    const body = await req.json().catch(() => ({}));
    const b64 = String(body?.audio || "");
    if (!b64 || b64.length > 14_000_000) return json({ error: "audio vacío o muy largo" }, 400);
    const tipo = String(body?.tipo || "audio/mp4").split(";")[0];
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (bytes.length < 1500) return json({ texto: "" });

    const groq = Deno.env.get("GROQ_API_KEY"), openai = Deno.env.get("OPENAI_API_KEY");
    if (!groq && !openai) return json({ error: "falta_clave" }, 503);
    const fd = new FormData();
    fd.append("file", new Blob([bytes], { type: tipo }), "audio." + (EXT[tipo] || "m4a"));
    fd.append("model", groq ? "whisper-large-v3-turbo" : "gpt-4o-mini-transcribe");
    fd.append("language", "es");
    fd.append("prompt", VOCAB);
    fd.append("response_format", "json");
    const r = await fetch(groq ? "https://api.groq.com/openai/v1/audio/transcriptions" : "https://api.openai.com/v1/audio/transcriptions", {
      method: "POST", headers: { authorization: "Bearer " + (groq || openai) }, body: fd,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return json({ error: "No se pudo transcribir: " + (j?.error?.message || r.status) }, 502);
    let texto = String(j.text || "").trim();
    if (texto === VOCAB || /^(gracias\.?|subtítulos.*)$/i.test(texto)) texto = "";   // Whisper a veces "inventa" con silencio
    return json({ texto, motor: groq ? "groq" : "openai" });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
