// Partes automáticos del Secretario (José Carrizo e Hijos).
// - Semanal: pg_cron los lunes 8:00 → queda en Tu Secretario (coordinación y administración).
// - Cierre de semana ({"tipo":"cierre_semana"}): sábados 18:00 → mensaje del Secretario al chat del equipo, sin plata ({"aviso": false} = sin notificación).
// - Mensual ({"tipo":"mensual"}): pg_cron el día 1 a las 8:00 → cierre del mes anterior en Tu Secretario
//   (completo, con plata) y además en el chat del equipo como mensaje del Secretario, con una tarjeta SIN montos.
// Se autentica con el header x-cron = secretario_config.clave_cron.
// {"prueba": true} = queda marcado como prueba, no avisa al celular y no publica en el chat (salvo "chat": true).
// {"mes": "AAAA-MM"} = elegir el mes del cierre (por defecto, el mes anterior).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const URL_SB = Deno.env.get("SUPABASE_URL")!, SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const sb = createClient(URL_SB, SRK, { auth: { persistSession: false } });
const TZ = "America/Argentina/Buenos_Aires";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const dia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const mas = (k: string, n: number) => { const d = new Date(k + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mesAnt = (m: string) => { const [y, n] = m.split("-").map(Number); return n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, "0")}`; };
const finDeMes = (m: string) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n, 0)).toISOString().slice(0, 10); };
const dm = (k: string) => { const d = new Date(k + "T12:00:00Z"); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
const pesos = (n: number) => "$" + Math.round(+n || 0).toLocaleString("es-AR");

async function herramienta(nombre: string, args: any, actor: string | null) {
  const r = await fetch(URL_SB + "/functions/v1/secretario/interno", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + SRK, "x-secretario": SRK, "x-actor": actor || "" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: nombre, arguments: args } }) });
  const j = await r.json().catch(() => null);
  const t = j?.result?.content?.[0]?.text || "";
  try { return JSON.parse(t); } catch { return t; }
}
async function claude(key: string, system: string, pedido: string) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: Deno.env.get("PARTE_MODELO") || "claude-haiku-5-5", max_tokens: 4000, thinking: { type: "disabled" }, system, messages: [{ role: "user", content: pedido }] }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("Error de Claude: " + (j?.error?.message || r.status));
  const texto = (j.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim().slice(0, 7900);
  if (!texto) throw new Error("Claude no devolvió texto (" + j.stop_reason + ")");
  return { texto, uso: j.usage };
}
const SISTEMA = (que: string) => `Sos el secretario de José Carrizo e Hijos (mantenimiento de piletas, Mar del Plata). Escribís ${que} para la administración (José, Nico y la administradora). Español rioplatense, claro y concreto, sin tecnicismos. Usá SOLO los datos que te pasan; si algo no está, no lo inventes. Formato: títulos en **negrita** y guiones, montos en pesos con punto de miles.`;
const puntos = (texto: string, titulo: string) => (texto.split(new RegExp("\\*\\*(?:\\d+\\.\\s*)?" + titulo + "[^*]*\\*\\*", "i"))[1] || "").split("\n").map((l) => l.replace(/^[-•*\d.\s]+/, "").replace(/\*\*/g, "").trim()).filter((l) => l && !/^\*\*/.test(l)).slice(0, 5);
const rendirDe = (cuentas: any) => (Array.isArray(cuentas) ? cuentas : []).map((c: any) => ({ t: lindo(c.persona), v: Math.round((+c.visitas_a_rendir || 0) + (+c.ventas_a_rendir || 0) + (+c.abonos_a_rendir || 0)) })).filter((x: any) => x.v > 0).sort((a: any, b: any) => b.v - a.v);
// Nombre lindo para mostrar ("carrizojose1965" → "José", "sofiacarrizovillarreal" → "Sofía").
const NOMBRES: Record<string, string> = { jose: "José", sofia: "Sofía", nico: "Nico", nicolas: "Nicolás", lucas: "Lucas", luks: "Luks", mariano: "Mariano", viviana: "Viviana", maria: "María", juan: "Juan", pablo: "Pablo", martin: "Martín" };
const lindo = (n: string) => { const s0 = String(n || "").trim(); if (/\s/.test(s0) || (!/\d/.test(s0) && s0.length <= 10)) return s0.split(/\s+/)[0]; const b = s0.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\d_.]/g, ""); for (const [k, v] of Object.entries(NOMBRES)) if (b.startsWith(k) || b.endsWith(k) || b.includes(k)) return v; return s0.replace(/\d+/g, ""); };
const porPiletero = (m: any) => Object.entries(m?.visitas_realizadas?.por_piletero || {}).map(([t, x]: any) => ({ t: lindo(t), v: x.visitas })).sort((a: any, b: any) => b.v - a.v);
const stockLista = (alertas: any) => (alertas?.stock_por_reponer || []).length ? [{ titulo: "Stock por reponer", rojo: true, items: alertas.stock_por_reponer.map((x: any) => `${x.producto}: ${x.stock} (mín. ${x.minimo})`) }] : [];

async function semanal(key: string, actor: string | null) {
  const hoy = dia(new Date()), lunesPasado = mas(hoy, -7), domingo = mas(hoy, -1), mes = hoy.slice(0, 8) + "01";
  const [semana, delMes, agenda, alertas, cuentas, farina, pedidos, trabajos] = await Promise.all([
    herramienta("metricas", { desde: lunesPasado, hasta: domingo }, actor), herramienta("metricas", { desde: mes, hasta: hoy }, actor),
    herramienta("agenda", { dias_atras: 7, dias_adelante: 7 }, actor), herramienta("alertas", { dias_sin_visita: 14 }, actor),
    sb.rpc("cuentas_equipo").then((r) => r.data), herramienta("farina", {}, actor), herramienta("pedidos", {}, actor),
    herramienta("trabajos", { desde: lunesPasado, hasta: mas(hoy, 14) }, actor),
  ]);
  const datos = { semana: { desde: lunesPasado, hasta: domingo, metricas: semana }, mes_en_curso: delMes, agenda, alertas, cuentas_del_equipo: cuentas, deuda_farina: farina, pedidos_abiertos: pedidos, trabajos };
  const { texto, uso } = await claude(key, SISTEMA("el parte semanal") + " Máximo unas 35 líneas.", `Armá el parte de la semana del ${lunesPasado} al ${domingo} con estas secciones:\n1. **Resumen** en 2 o 3 líneas (lo más importante).\n2. **Visitas**: cuántas y por piletero, comparado con lo programado si se puede.\n3. **Facturación y cobros**: lo de la semana y cómo viene el mes; ventas sin cobrar.\n4. **Cuentas del equipo**: quién tiene para rendir y cuánto; deuda con Farina.\n5. **Pedidos y trabajos**: pedidos abiertos, trabajos hechos y los que vienen.\n6. **Stock**: lo que está por reponer.\n7. **Para atender esta semana**: 3 a 5 puntos concretos.\n\nDatos:\n${JSON.stringify(datos).slice(0, 60000)}`);
  const fs: any = semana?.facturacion || {}, fm: any = delMes?.facturacion || {}, cp: any = semana?.cobros_pendientes || {}, rendir = rendirDe(cuentas), atender = puntos(texto, "Para atender");
  const tarjeta = {
    titulo: "Parte semanal", subtitulo: `Semana del ${dm(lunesPasado)} al ${dm(domingo)}`,
    kpis: [{ t: "Visitas", v: semana?.visitas_realizadas?.total || 0 }, { t: "Facturado semana", v: fs.total || 0, dinero: true }, { t: "Para la empresa", v: fs.para_la_empresa_aprox || 0, dinero: true }, { t: "Mes en curso", v: fm.total || 0, dinero: true }, { t: "Sin cobrar", v: (cp.ventas_sin_cobrar || 0) + (cp.trabajos_sin_cobrar || 0), dinero: true, alerta: true }, { t: "Para rendir", v: rendir.reduce((t: number, x: any) => t + x.v, 0), dinero: true }],
    barras: [{ titulo: "Visitas por piletero", items: porPiletero(semana) }, { titulo: "Facturación de la semana", dinero: true, items: [{ t: "Visitas", v: fs.visitas || 0 }, { t: "Productos", v: fs.productos_vendidos || 0 }, { t: "Trabajos", v: fs.trabajos || 0 }, { t: "Abonos", v: fs.abonos_de_edificios || 0 }].filter((x) => x.v > 0) }, ...(rendir.length ? [{ titulo: "Para rendir a la empresa", dinero: true, items: rendir }] : [])],
    listas: [...stockLista(alertas), ...(atender.length ? [{ titulo: "Para atender esta semana", items: atender }] : [])],
  };
  return { titulo: `Parte semanal · semana del ${dm(lunesPasado)}`, agente: "Parte semanal", texto, tarjeta, uso, equipo: null };
}

async function mensual(key: string, actor: string | null, mesPedido?: string) {
  const m = /^\d{4}-\d{2}$/.test(mesPedido || "") ? mesPedido! : mesAnt(dia(new Date()).slice(0, 7)), desde = m + "-01", hasta = finDeMes(m);
  const mp = mesAnt(m), nombreMes = MESES[+m.slice(5) - 1], NombreMes = nombreMes[0].toUpperCase() + nombreMes.slice(1);
  const [delMes, anterior, alertas, cuentas, farina, trabajos, abonos] = await Promise.all([
    herramienta("metricas", { desde, hasta }, actor), herramienta("metricas", { desde: mp + "-01", hasta: finDeMes(mp) }, actor),
    herramienta("alertas", { dias_sin_visita: 14 }, actor), sb.rpc("cuentas_equipo").then((r) => r.data), herramienta("farina", {}, actor),
    herramienta("trabajos", { desde, hasta }, actor), herramienta("abonos", { mes: m }, actor),
  ]);
  const datos = { mes: { desde, hasta, metricas: delMes }, mes_anterior: { mes: mp, metricas: anterior }, trabajos_del_mes: trabajos, abonos_del_mes: abonos, cuentas_del_equipo: cuentas, deuda_farina: farina, alertas };
  const { texto, uso } = await claude(key, SISTEMA("el cierre mensual") + " Máximo unas 45 líneas.", `Armá el cierre de ${nombreMes} ${m.slice(0, 4)} con estas secciones:\n1. **Resumen del mes** en 3 líneas, comparando con ${MESES[+mp.slice(5) - 1]}.\n2. **Visitas**: total, por piletero y contra los objetivos si los hay.\n3. **Facturación**: total y por rubro (visitas, productos, trabajos, abonos), lo que queda para la empresa, y la variación contra el mes anterior.\n4. **Cobros pendientes**: ventas, trabajos y abonos sin cobrar.\n5. **Cuentas del equipo**: quién tiene para rendir y cuánto; deuda con Farina.\n6. **Clientes**: nuevos del mes, los que más facturaron.\n7. **Trabajos del mes**.\n8. **Para el mes que empieza**: 3 a 5 puntos concretos.\n\nDatos:\n${JSON.stringify(datos).slice(0, 70000)}`);
  const f: any = delMes?.facturacion || {}, fa: any = anterior?.facturacion || {}, cp: any = delMes?.cobros_pendientes || {}, rendir = rendirDe(cuentas);
  const var_ = fa.total ? Math.round(((f.total || 0) - fa.total) / fa.total * 100) : null;
  const hechos = (Array.isArray(trabajos) ? trabajos : []).filter((t: any) => ["terminado", "pagado"].includes(t.estado));
  const nuevos = delMes?.clientes?.nuevos_en_el_periodo || [], vis = delMes?.visitas_realizadas?.total || 0, visAnt = anterior?.visitas_realizadas?.total || 0;
  const unidades = Object.values(delMes?.consumo_de_productos || {}).reduce((t: number, n: any) => t + (+n || 0), 0);
  const tarjeta = {
    titulo: `Cierre de ${nombreMes}`, subtitulo: `${NombreMes} ${m.slice(0, 4)}${var_ !== null ? ` · ${var_ >= 0 ? "+" : ""}${var_}% de facturación vs. ${MESES[+mp.slice(5) - 1]}` : ""}`,
    kpis: [{ t: "Visitas", v: vis }, { t: "Facturado", v: f.total || 0, dinero: true }, { t: "Para la empresa", v: f.para_la_empresa_aprox || 0, dinero: true }, { t: "Trabajos", v: hechos.length }, { t: "Sin cobrar", v: (cp.ventas_sin_cobrar || 0) + (cp.trabajos_sin_cobrar || 0), dinero: true, alerta: true }, { t: "Para rendir", v: rendir.reduce((t: number, x: any) => t + x.v, 0), dinero: true }],
    barras: [{ titulo: "Visitas por piletero", items: porPiletero(delMes) }, { titulo: "Facturación por rubro", dinero: true, items: [{ t: "Visitas", v: f.visitas || 0 }, { t: "Productos", v: f.productos_vendidos || 0 }, { t: "Trabajos", v: f.trabajos || 0 }, { t: "Abonos", v: f.abonos_de_edificios || 0 }].filter((x) => x.v > 0) }, { titulo: "Clientes que más facturaron", dinero: true, items: (delMes?.clientes_que_mas_facturan || []).slice(0, 5).map((c: any) => ({ t: c.cliente, v: c.facturado })) }, ...(rendir.length ? [{ titulo: "Para rendir a la empresa", dinero: true, items: rendir }] : [])],
    listas: [...stockLista(alertas), ...(puntos(texto, "Para el mes").length ? [{ titulo: "Para el mes que empieza", items: puntos(texto, "Para el mes") }] : [])],
  };
  // Versión para el chat del equipo: sin plata.
  const equipo = {
    texto: `📊 Cierre de ${nombreMes}: ${vis} visitas${visAnt ? ` (${vis >= visAnt ? "+" : ""}${vis - visAnt} vs. ${MESES[+mp.slice(5) - 1]})` : ""}, ${hechos.length} trabajos terminados${nuevos.length ? ` y ${nuevos.length} cliente${nuevos.length === 1 ? "" : "s"} nuevo${nuevos.length === 1 ? "" : "s"}` : ""}. ¡Gracias a todos por el laburo! 💪`,
    tarjeta: {
      titulo: `Cierre de ${nombreMes}`, subtitulo: "Resumen del equipo",
      kpis: [{ t: "Visitas", v: vis }, { t: "Trabajos terminados", v: hechos.length }, { t: "Clientes nuevos", v: nuevos.length }, { t: "Productos entregados", v: unidades }],
      barras: [{ titulo: "Visitas por piletero", items: porPiletero(delMes) }],
      listas: [...(hechos.length ? [{ titulo: "Trabajos del mes", items: hechos.slice(0, 6).map((t: any) => `${t.titulo || t.tipo} · ${t.cliente || ""}`) }] : []), ...(nuevos.length ? [{ titulo: "Bienvenidos", items: [nuevos.slice(0, 8).join(", ")] }] : [])],
    },
  };
  return { titulo: `Cierre de ${nombreMes} ${m.slice(0, 4)}`, agente: "Cierre mensual", texto, tarjeta, uso, equipo };
}

// Cierre de semana para el grupo (sábados): sin plata, con saludo de fin de semana y agradecimiento a administración.
async function cierreSemana(key: string, actor: string | null) {
  const hoy = dia(new Date()), lunes = mas(hoy, -((new Date(hoy + "T12:00:00Z").getUTCDay() + 6) % 7));
  const [sem, agenda, trabajos, adm] = await Promise.all([
    herramienta("metricas", { desde: lunes, hasta: hoy }, actor), herramienta("agenda", { dias_atras: 0, dias_adelante: 7 }, actor),
    herramienta("trabajos", { desde: lunes, hasta: mas(hoy, 14) }, actor),
    sb.from("perfiles").select("nombre").eq("rol", "administrador").eq("activo", true).order("nombre").limit(1).maybeSingle().then((r) => r.data?.nombre || null),
  ]);
  const pp = porPiletero(sem), vis = sem?.visitas_realizadas?.total || 0, nuevos = sem?.clientes?.nuevos_en_el_periodo || [];
  const tl = Array.isArray(trabajos) ? trabajos : [], hechos = tl.filter((t: any) => ["terminado", "pagado"].includes(t.estado) && t.fecha >= lunes && t.fecha <= hoy), vienen = tl.filter((t: any) => t.estado === "programado" && t.fecha > hoy);
  const unidades = Object.values(sem?.consumo_de_productos || {}).reduce((t: number, n: any) => t + (+n || 0), 0);
  const prox = (agenda?.lo_que_viene || []).filter((d: any) => d.fecha > hoy).reduce((t: number, d: any) => t + (+d.visitas || 0), 0);
  const datos = { semana: `${dm(lunes)} al ${dm(hoy)}`, visitas: vis, por_piletero: pp, nota_nombres: "Usá estos nombres tal cual (ya están lindos).", trabajos_terminados: hechos.map((t: any) => `${t.titulo || t.tipo} · ${t.cliente || ""}`), clientes_nuevos: nuevos, productos_entregados: unidades, visitas_semana_que_viene: prox, trabajos_que_vienen: vienen.slice(0, 4).map((t: any) => `${t.titulo || t.tipo} · ${t.cliente || ""} (${dm(t.fecha)})`), preparo_el_reporte: adm };
  const { texto, uso } = await claude(key, "Sos el Secretario virtual de José Carrizo e Hijos (mantenimiento de piletas, Mar del Plata). Escribís en el chat grupal del equipo (pileteros, coordinación y administración). Tono cálido, rioplatense, motivador y breve. NUNCA menciones plata, montos, facturación, cobros ni deudas. Usá solo los datos que te pasan.",
    `Escribí el mensaje de cierre de semana para el grupo, de 4 a 6 líneas cortas con 2 a 4 emojis, sin títulos ni negritas:\n- Arrancá deseando buen fin de semana.\n- Contá lo que se logró: visitas, quién hizo más visitas (felicitalo por nombre), trabajos terminados y clientes nuevos si hay.\n- Una línea de lo que se viene la semana próxima.\n- ${adm ? `Cerrá agradeciendo a ${adm}, que preparó este reporte desde administración, y al equipo por el laburo.` : "Cerrá agradeciendo al equipo por el laburo."}\n\nDatos:\n${JSON.stringify(datos)}`);
  const tarjeta = {
    titulo: "Cierre de semana", subtitulo: `Del ${dm(lunes)} al ${dm(hoy)} · ¡Buen finde! 🌞`,
    kpis: [{ t: "Visitas", v: vis }, { t: "Trabajos terminados", v: hechos.length }, { t: "Clientes nuevos", v: nuevos.length }, { t: "Productos entregados", v: unidades }],
    barras: pp.length ? [{ titulo: "Visitas por piletero", items: pp }] : [],
    listas: [
      ...(pp.length ? [{ titulo: "Destacado de la semana", items: [`🏆 ${pp.filter((x: any) => x.v === pp[0].v).map((x: any) => x.t).join(" y ")}: ${pp[0].v} visitas`] }] : []),
      ...(prox || vienen.length ? [{ titulo: "La semana que viene", items: [...(prox ? [`${prox} visitas programadas`] : []), ...vienen.slice(0, 3).map((t: any) => `${t.titulo || t.tipo} · ${t.cliente || ""} (${dm(t.fecha)})`)] }] : []),
      ...(adm ? [{ titulo: "Reporte preparado por", items: [`${adm} · Administración 🙌`] }] : []),
    ],
  };
  return { texto: texto.slice(0, 1900), tarjeta, uso };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const cfg = await sb.from("secretario_config").select("clave_cron,actor_id").eq("id", 1).maybeSingle();
  if (!cfg.data?.clave_cron || req.headers.get("x-cron") !== cfg.data.clave_cron) return new Response("No encontrado", { status: 404 });
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return new Response("Falta ANTHROPIC_API_KEY", { status: 503 });
  const body = await req.json().catch(() => ({})), prueba = body?.prueba === true;
  try {
    if (body?.tipo === "cierre_semana") {
      const conf = await sb.from("secretario_config").select("cierre_semana_grupo").eq("id", 1).maybeSingle();
      if (conf.data?.cierre_semana_grupo === false && !body?.forzar) return new Response(JSON.stringify({ ok: true, salteado: "cierre_semana_grupo apagado" }), { headers: { "content-type": "application/json" } });
      const cs = await cierreSemana(key, cfg.data.actor_id);
      if (body?.vista === true) return new Response(JSON.stringify({ ok: true, vista: true, texto: cs.texto, tarjeta: cs.tarjeta, uso: cs.uso }), { headers: { "content-type": "application/json" } });
      const c = await sb.from("chat_equipo").insert({ autor_id: null, bot: "secretario", texto: cs.texto, tarjeta: cs.tarjeta }).select("id").single();
      if (c.error) throw new Error(c.error.message);
      if (body?.aviso !== false) await sb.rpc("avisar_equipo", { p_titulo: "🌞 El Secretario: cierre de la semana", p_cuerpo: cs.texto, p_url: "index.html#equipo=1" });
      return new Response(JSON.stringify({ ok: true, chat: c.data.id, uso: cs.uso }), { headers: { "content-type": "application/json" } });
    }
    const p = body?.tipo === "mensual" ? await mensual(key, cfg.data.actor_id, body?.mes) : await semanal(key, cfg.data.actor_id);
    const ins = await sb.from("secretario_mensajes").insert({ titulo: p.titulo, texto: p.texto, tipo: "reporte", agente: p.agente, prueba, datos: { tarjeta: p.tarjeta } }).select("id").single();
    if (ins.error) throw new Error(ins.error.message);
    let chat = null;
    if (p.equipo && (!prueba || body?.chat === true)) {
      const c = await sb.from("chat_equipo").insert({ autor_id: null, bot: "secretario", texto: p.equipo.texto, tarjeta: p.equipo.tarjeta }).select("id").single();
      if (c.error) throw new Error(c.error.message);
      chat = c.data.id;
      if (!prueba) await sb.rpc("avisar_equipo", { p_titulo: "📊 El Secretario publicó el " + p.titulo.toLowerCase(), p_cuerpo: p.equipo.texto, p_url: "index.html#equipo=1" });
    }
    return new Response(JSON.stringify({ ok: true, id: ins.data.id, chat, uso: p.uso }), { headers: { "content-type": "application/json" } });
  } catch (e: any) { return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { "content-type": "application/json" } }); }
});
