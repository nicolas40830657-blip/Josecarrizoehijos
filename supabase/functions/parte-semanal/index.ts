// Parte semanal automático (José Carrizo e Hijos).
// Lo llama pg_cron los lunes a la mañana con el header x-cron = secretario_config.clave_cron.
// Junta los números de la semana con el conector "secretario", le pide a Claude un resumen claro
// y lo deja en Tu Secretario (tipo reporte). El aviso al celular de coordinación y administración sale solo.
// Con body {"prueba": true} queda marcado como prueba y no avisa al celular.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const URL_SB = Deno.env.get("SUPABASE_URL")!, SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const sb = createClient(URL_SB, SRK, { auth: { persistSession: false } });
const TZ = "America/Argentina/Buenos_Aires";
const dia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const mas = (k: string, n: number) => { const d = new Date(k + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function herramienta(nombre: string, args: any, actor: string | null) {
  const r = await fetch(URL_SB + "/functions/v1/secretario/interno", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + SRK, "x-secretario": SRK, "x-actor": actor || "" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: nombre, arguments: args } }) });
  const j = await r.json().catch(() => null);
  const t = j?.result?.content?.[0]?.text || "";
  try { return JSON.parse(t); } catch { return t; }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const cfg = await sb.from("secretario_config").select("clave_cron,actor_id").eq("id", 1).maybeSingle();
  if (!cfg.data?.clave_cron || req.headers.get("x-cron") !== cfg.data.clave_cron) return new Response("No encontrado", { status: 404 });
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return new Response("Falta ANTHROPIC_API_KEY", { status: 503 });

  const body = await req.json().catch(() => ({})), prueba = body?.prueba === true;
  const hoy = dia(new Date()), lunesPasado = mas(hoy, -7), domingo = mas(hoy, -1), mes = hoy.slice(0, 8) + "01";
  const actor = cfg.data.actor_id;
  const [semana, delMes, agenda, alertas, cuentas, farina, pedidos, trabajos] = await Promise.all([
    herramienta("metricas", { desde: lunesPasado, hasta: domingo }, actor),
    herramienta("metricas", { desde: mes, hasta: hoy }, actor),
    herramienta("agenda", { dias_atras: 7, dias_adelante: 7 }, actor),
    herramienta("alertas", { dias_sin_visita: 14 }, actor),
    sb.rpc("cuentas_equipo").then((r) => r.data),
    herramienta("farina", {}, actor),
    herramienta("pedidos", {}, actor),
    herramienta("trabajos", { desde: lunesPasado, hasta: mas(hoy, 14) }, actor),
  ]);
  const datos = { semana: { desde: lunesPasado, hasta: domingo, metricas: semana }, mes_en_curso: delMes, agenda, alertas, cuentas_del_equipo: cuentas, deuda_farina: farina, pedidos_abiertos: pedidos, trabajos };

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: Deno.env.get("PARTE_MODELO") || "claude-haiku-5-5", max_tokens: 4000, thinking: { type: "disabled" },
      system: "Sos el secretario de José Carrizo e Hijos (mantenimiento de piletas, Mar del Plata). Escribís el parte semanal para la administración (José, Nico y la administradora). Español rioplatense, claro y concreto, sin tecnicismos. Usá SOLO los datos que te pasan; si algo no está, no lo inventes. Formato: títulos en **negrita** y guiones, máximo unas 35 líneas, montos en pesos con punto de miles.",
      messages: [{ role: "user", content: `Armá el parte de la semana del ${lunesPasado} al ${domingo} con estas secciones:\n1. **Resumen** en 2 o 3 líneas (lo más importante).\n2. **Visitas**: cuántas y por piletero, comparado con lo programado si se puede.\n3. **Facturación y cobros**: lo de la semana y cómo viene el mes; ventas sin cobrar.\n4. **Cuentas del equipo**: quién tiene para rendir y cuánto; deuda con Farina.\n5. **Pedidos y trabajos**: pedidos abiertos, trabajos hechos y los que vienen.\n6. **Stock**: lo que está por reponer.\n7. **Para atender esta semana**: 3 a 5 puntos concretos.\n\nDatos:\n${JSON.stringify(datos).slice(0, 60000)}` }],
    }),
  });
  const j = await r.json();
  if (!r.ok) return new Response("Error de Claude: " + (j?.error?.message || r.status), { status: 502 });
  const texto = (j.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim().slice(0, 7900);
  if (!texto) return new Response(JSON.stringify({ error: "Claude no devolvió texto", stop: j.stop_reason, bloques: (j.content || []).map((b: any) => b.type), uso: j.usage }), { status: 502, headers: { "content-type": "application/json" } });
  const f = new Date(lunesPasado + "T12:00:00Z");
  // Tarjeta visual (la dibuja la app con estos números)
  const dm = (k: string) => { const d = new Date(k + "T12:00:00Z"); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
  const fs: any = semana?.facturacion || {}, fm: any = delMes?.facturacion || {}, cp: any = semana?.cobros_pendientes || {};
  const rendir = (Array.isArray(cuentas) ? cuentas : []).map((c: any) => ({ t: c.persona, v: Math.round((+c.visitas_a_rendir || 0) + (+c.ventas_a_rendir || 0) + (+c.abonos_a_rendir || 0)) })).filter((x: any) => x.v > 0).sort((a: any, b: any) => b.v - a.v);
  const atender = (texto.split(/\*\*Para atender[^*]*\*\*/i)[1] || "").split("\n").map((l) => l.replace(/^[-•*\d.\s]+/, "").replace(/\*\*/g, "").trim()).filter(Boolean).slice(0, 5);
  const datos_tarjeta = {
    titulo: "Parte semanal", subtitulo: `Semana del ${dm(lunesPasado)} al ${dm(domingo)}`,
    kpis: [
      { t: "Visitas", v: semana?.visitas_realizadas?.total || 0 },
      { t: "Facturado semana", v: fs.total || 0, dinero: true },
      { t: "Para la empresa", v: fs.para_la_empresa_aprox || 0, dinero: true },
      { t: "Mes en curso", v: fm.total || 0, dinero: true },
      { t: "Sin cobrar", v: (cp.ventas_sin_cobrar || 0) + (cp.trabajos_sin_cobrar || 0), dinero: true, alerta: true },
      { t: "Para rendir", v: rendir.reduce((t: number, x: any) => t + x.v, 0), dinero: true },
    ],
    barras: [
      { titulo: "Visitas por piletero", items: Object.entries(semana?.visitas_realizadas?.por_piletero || {}).map(([t, x]: any) => ({ t, v: x.visitas })).sort((a: any, b: any) => b.v - a.v) },
      { titulo: "Facturación de la semana", dinero: true, items: [{ t: "Visitas", v: fs.visitas || 0 }, { t: "Productos", v: fs.productos_vendidos || 0 }, { t: "Trabajos", v: fs.trabajos || 0 }, { t: "Abonos", v: fs.abonos_de_edificios || 0 }].filter((x) => x.v > 0) },
      ...(rendir.length ? [{ titulo: "Para rendir a la empresa", dinero: true, items: rendir }] : []),
    ],
    listas: [
      ...((alertas?.stock_por_reponer || []).length ? [{ titulo: "Stock por reponer", rojo: true, items: alertas.stock_por_reponer.map((x: any) => `${x.producto}: ${x.stock} (mín. ${x.minimo})`) }] : []),
      ...(atender.length ? [{ titulo: "Para atender esta semana", items: atender }] : []),
    ],
  };
  const ins = await sb.from("secretario_mensajes").insert({ titulo: `Parte semanal · semana del ${String(f.getUTCDate()).padStart(2, "0")}/${String(f.getUTCMonth() + 1).padStart(2, "0")}`, texto, tipo: "reporte", agente: "Parte semanal", prueba, datos: { tarjeta: datos_tarjeta } }).select("id").single();
  if (ins.error) return new Response(ins.error.message, { status: 500 });
  return new Response(JSON.stringify({ ok: true, id: ins.data.id, uso: j.usage }), { headers: { "content-type": "application/json" } });
});
