// Rutinas del asistente (José Carrizo e Hijos): resúmenes personales para cada persona del equipo.
// - preparar_semana (domingo a la tarde): lo agendado para la semana que viene, clientes atrasados, pedidos y trabajos.
// - mi_semana (sábado): lo que hizo en la semana, comparado con la anterior.
// - mi_mes (día 1): cierre personal del mes (visitas, objetivo, clientes nuevos, trabajos).
// - buen_dia (lunes a sábado a la mañana): ruta del día, pedidos para llevar, trabajos y clima con un consejo.
// - cierre_dia (lunes a sábado a la noche): lo que falta registrar de hoy (sin IA). Si está todo, no manda nada.
// Cada aviso queda en asistente_avisos: la app lo muestra en el chat del asistente (con tarjeta)
// y sus "puntos" salen como mensajitos chiquitos de la gota.
// Auth: header x-cron = secretario_config.clave_cron (cron, para todos o {"para": id}),
//   o el token de un usuario del equipo (solo para sí mismo, sin notificación: el botón "Probar ahora").
// Body: {"rutina": "...", "para"?: uuid, "aviso"?: false, "vista"?: true}
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const URL_SB = Deno.env.get("SUPABASE_URL")!, SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const sb = createClient(URL_SB, SRK, { auth: { persistSession: false } });
const TZ = "America/Argentina/Buenos_Aires";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DSEM = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DLARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const hoyAR = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const mas = (k: string, n: number) => { const d = new Date(k + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const entre = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const dsem = (k: string) => new Date(k + "T12:00:00Z").getUTCDay();
const dm = (k: string) => k.slice(8, 10) + "/" + k.slice(5, 7);
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info, x-cron" };
const json = (o: any, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "content-type": "application/json" } });

const NOMBRES: Record<string, string> = { jose: "José", sofia: "Sofía", nico: "Nico", nicolas: "Nicolás", lucas: "Lucas", luks: "Luks", mariano: "Mariano", viviana: "Viviana", maria: "María", juan: "Juan", pablo: "Pablo", martin: "Martín" };
const lindo = (n: string) => { const s0 = String(n || "").trim(); if (/\s/.test(s0) || (!/\d/.test(s0) && s0.length <= 10)) return s0.split(/\s+/)[0]; const b = s0.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\d_.]/g, ""); for (const [k, v] of Object.entries(NOMBRES)) if (b.includes(k)) return v; return s0.replace(/\d+/g, ""); };

async function todo(tabla: string, cols: string, f?: (q: any) => any) {
  const out: any[] = [];
  for (let i = 0; ; i += 1000) {
    let q = sb.from(tabla).select(cols).range(i, i + 999);
    if (f) q = f(q);
    const { data, error } = await q;
    if (error) throw new Error(tabla + ": " + error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

function tocaEl(v: any, k: string) {
  if ((v.omitir || []).includes(k)) return false;
  const n = entre(v.fecha, k);
  return v.repetir === "semanal" ? n >= 0 && n % 7 === 0 : v.repetir === "quincenal" ? n >= 0 && n % 14 === 0 : n === 0;
}

async function cargar() {
  const h = hoyAR();
  const [perfiles, clientes, visitas, realizadas, pedidos, trabajos] = await Promise.all([
    todo("perfiles", "id,nombre,rol,activo,obj_visitas"),
    todo("clientes", "id,nombre,piletero_id,creado"),
    todo("visitas", "id,cliente_id,fecha,hora,repetir,omitir,piletero_id"),
    todo("realizadas", "cliente_id,piletero_id,fecha,nota", (q) => q.gte("fecha", mas(h, -120))),
    todo("pedidos", "id,cliente_id,items,estado,entrega,lleva_id", (q) => q.in("estado", ["nuevo", "confirmado"])),
    todo("trabajos", "id,tipo,titulo,cliente_id,nombre,fecha,hora,dias,estado,piletero_id,responsable_id,equipo,terminado", (q) => q.gte("fecha", mas(h, -62))),
  ]);
  const cli = new Map(clientes.map((c: any) => [c.id, c]));
  const ultima: Record<string, string> = {};
  for (const r of realizadas) if (!ultima[r.cliente_id] || r.fecha > ultima[r.cliente_id]) ultima[r.cliente_id] = r.fecha;
  return { h, perfiles, clientes, visitas, realizadas, pedidos, trabajos, cli, ultima };
}
type D = Awaited<ReturnType<typeof cargar>>;
const enTrabajo = (t: any, id: string) => t.responsable_id === id || t.piletero_id === id || (Array.isArray(t.equipo) && t.equipo.some((e: any) => (e?.id || e) === id));
const nombreTrabajo = (d: D, t: any) => `${t.titulo || t.tipo} · ${d.cli.get(t.cliente_id)?.nombre || t.nombre || ""}`.replace(/ · $/, "");

// ── Clima de Mar del Plata (Open-Meteo, gratis y sin clave) ──
const CIELO: Record<number, string> = { 0: "despejado", 1: "mayormente despejado", 2: "parcialmente nublado", 3: "nublado", 45: "niebla", 48: "niebla", 51: "llovizna", 53: "llovizna", 55: "llovizna fuerte", 61: "lluvia débil", 63: "lluvia", 65: "lluvia fuerte", 80: "chaparrones", 81: "chaparrones", 82: "chaparrones fuertes", 95: "tormenta", 96: "tormenta con granizo", 99: "tormenta con granizo" };
async function clima() {
  try {
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=-38.0055&longitude=-57.5426&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max,weather_code&timezone=America%2FArgentina%2FBuenos_Aires&forecast_days=2");
    const d = (await r.json()).daily;
    return { cielo: CIELO[d.weather_code[0]] || "variable", maxima: Math.round(d.temperature_2m_max[0]), minima: Math.round(d.temperature_2m_min[0]), lluvia_probabilidad: d.precipitation_probability_max[0], lluvia_mm: d.precipitation_sum[0], viento_kmh: Math.round(d.wind_speed_10m_max[0]), uv: d.uv_index_max[0], manana: { cielo: CIELO[d.weather_code[1]] || "variable", maxima: Math.round(d.temperature_2m_max[1]), lluvia_probabilidad: d.precipitation_probability_max[1] } };
  } catch (_) { return null; }
}

// ── Datos de cada rutina para una persona ──
const visitasDe = (d: D, p: any, k: string) => d.visitas.filter((v) => d.cli.has(v.cliente_id) && (v.piletero_id || d.cli.get(v.cliente_id)?.piletero_id) === p.id && tocaEl(v, k))
  .map((v) => ({ cliente_id: v.cliente_id, cliente: d.cli.get(v.cliente_id).nombre, hora: v.hora ? String(v.hora).slice(0, 5) : null })).sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99"));
const pedidosDe = (d: D, p: any) => d.pedidos.filter((x) => x.lleva_id === p.id || (!x.lleva_id && d.cli.get(x.cliente_id)?.piletero_id === p.id))
  .map((x) => ({ cliente: d.cli.get(x.cliente_id)?.nombre || "cliente", estado: x.estado, entrega: x.entrega, productos: (x.items || []).map((i: any) => `${i.n} × ${i.nombre}`).join(", ") }));

function buenDia(d: D, p: any, cl: any) {
  const vis = visitasDe(d, p, d.h).map(({ cliente, hora }) => ({ cliente, hora }));
  const ped = pedidosDe(d, p).filter((x) => !x.entrega || x.entrega <= d.h);
  const tra = d.trabajos.filter((t) => t.estado === "programado" && t.fecha === d.h && enTrabajo(t, p.id)).map((t) => ({ trabajo: nombreTrabajo(d, t), hora: t.hora ? String(t.hora).slice(0, 5) : null }));
  const datos = { hoy: `${DLARGO[dsem(d.h)]} ${dm(d.h)}`, visitas: vis, pedidos_para_llevar: ped, trabajos: tra, clima_mar_del_plata: cl };
  const tarjeta = {
    titulo: "Tu día", subtitulo: `${lindo(p.nombre)} · ${DLARGO[dsem(d.h)]} ${dm(d.h)}${cl ? ` · ${cl.cielo}` : ""}`,
    kpis: [{ t: "Visitas", v: vis.length }, { t: "Pedidos para llevar", v: ped.length }, ...(cl ? [{ t: "Máxima", v: `${cl.maxima}°` }, { t: "Lluvia", v: `${cl.lluvia_probabilidad}%`, alerta: cl.lluvia_probabilidad >= 70 }] : [{ t: "Trabajos", v: tra.length }])],
    barras: [],
    listas: [
      ...(vis.length ? [{ titulo: "Ruta de hoy", items: vis.map((x) => `${x.hora || "—"} · ${x.cliente}`) }] : []),
      ...(tra.length ? [{ titulo: "Trabajos", items: tra.map((x) => `${x.hora || "—"} · ${x.trabajo}`) }] : []),
      ...(ped.length ? [{ titulo: "Llevar", items: ped.map((x) => `${x.cliente}: ${x.productos}`) }] : []),
    ],
  };
  return { datos, tarjeta, hay: vis.length + ped.length + tra.length > 0, titulo: "Buen día" };
}

function cierreDia(d: D, p: any) {
  const hechos = new Set(d.realizadas.filter((r) => r.fecha === d.h).map((r) => r.cliente_id));
  const faltan = visitasDe(d, p, d.h).filter((v) => !hechos.has(v.cliente_id));
  const traT = d.trabajos.filter((t) => t.estado === "programado" && t.fecha <= d.h && t.fecha >= mas(d.h, -7) && enTrabajo(t, p.id));
  const tra = traT.map((t) => nombreTrabajo(d, t));
  const n = faltan.length + tra.length;
  // Botones para resolverlo desde la gota: registrar la visita o pasarla al día siguiente (el domingo salta al lunes)
  let sig = mas(d.h, 1); if (dsem(sig) === 0) sig = mas(sig, 1);
  const acciones = [
    ...faltan.map((v) => ({ tipo: "visita", cliente_id: v.cliente_id, cliente: v.cliente, fecha: d.h, hora: v.hora, siguiente: sig, siguiente_dia: DLARGO[dsem(sig)] })),
    ...traT.map((t) => ({ tipo: "trabajo", trabajo_id: t.id, trabajo: nombreTrabajo(d, t), fecha: t.fecha })),
  ];
  const texto = n
    ? `Antes de cerrar el día 🌙 te falta${n > 1 ? "n" : ""} registrar:\n${faltan.map((v) => `• Visita a ${v.cliente}${v.hora ? ` (${v.hora})` : ""}`).join("\n")}${faltan.length && tra.length ? "\n" : ""}${tra.map((t) => `• Trabajo: ${t}`).join("\n")}\nSi ya fuiste, tocá ✅ La hice y la registro por vos. Si no fuiste, pasala para el ${DLARGO[dsem(sig)]} así no queda colgada. ¡Gracias! 🙌`
    : "✅ ¡Tenés todo registrado hoy! Buen descanso 🌙";
  const puntos = [...faltan.slice(0, 3).map((v) => `📝 Falta registrar: ${v.cliente}`.slice(0, 50)), ...tra.slice(0, 1).map((t) => `🔧 Trabajo sin cerrar: ${t}`.slice(0, 50))].slice(0, 4);
  return { acciones, datos: { faltan, trabajos: tra }, tarjeta: null, hay: n > 0, titulo: n ? "Te falta registrar" : "Cierre del día", texto, puntos: puntos.length ? puntos : ["✅ Todo registrado hoy"] };
}

function prepararSemana(d: D, p: any) {
  const dias = Array.from({ length: 7 }, (_, i) => mas(d.h, i + 1));
  const agenda = dias.map((k) => ({
    fecha: k, dia: DLARGO[dsem(k)],
    visitas: d.visitas.filter((v) => d.cli.has(v.cliente_id) && (v.piletero_id || d.cli.get(v.cliente_id)?.piletero_id) === p.id && tocaEl(v, k))
      .map((v) => ({ cliente: d.cli.get(v.cliente_id).nombre, hora: v.hora ? String(v.hora).slice(0, 5) : null })).sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99")),
  }));
  const programados = new Map<string, any>();
  for (const v of d.visitas) if (v.repetir !== "no" || v.fecha >= d.h) programados.set(v.cliente_id, v);
  const atrasados = d.clientes.filter((c) => c.piletero_id === p.id && programados.has(c.id)).map((c) => {
    const u = d.ultima[c.id], lim = programados.get(c.id).repetir === "quincenal" ? 21 : 14;
    const n = u ? entre(u, d.h) : entre(String(c.creado).slice(0, 10), d.h);
    return { cliente: c.nombre, ultima_visita: u || "nunca", dias: n, limite: lim };
  }).filter((x) => x.dias > x.limite).sort((a, b) => b.dias - a.dias).slice(0, 8);
  const pedidos = d.pedidos.filter((x) => x.lleva_id === p.id || (!x.lleva_id && d.cli.get(x.cliente_id)?.piletero_id === p.id))
    .map((x) => ({ cliente: d.cli.get(x.cliente_id)?.nombre || "cliente", estado: x.estado, entrega: x.entrega, productos: (x.items || []).map((i: any) => `${i.n} × ${i.nombre}`).join(", ") }));
  const trabajos = d.trabajos.filter((t) => t.estado === "programado" && enTrabajo(t, p.id) && t.fecha >= dias[0] && t.fecha <= dias[6])
    .map((t) => ({ trabajo: nombreTrabajo(d, t), fecha: t.fecha, dia: DLARGO[dsem(t.fecha)], hora: t.hora ? String(t.hora).slice(0, 5) : null }));
  const total = agenda.reduce((a, x) => a + x.visitas.length, 0);
  const datos = { semana: `del ${dm(dias[0])} al ${dm(dias[6])}`, visitas_agendadas: total, agenda, clientes_atrasados: atrasados, pedidos_para_entregar: pedidos, trabajos };
  const tarjeta = {
    titulo: "Tu semana que viene", subtitulo: `${lindo(p.nombre)} · del ${dm(dias[0])} al ${dm(dias[6])}`,
    kpis: [{ t: "Visitas agendadas", v: total }, { t: "Clientes atrasados", v: atrasados.length, alerta: atrasados.length > 0 }, { t: "Pedidos para llevar", v: pedidos.length }, { t: "Trabajos", v: trabajos.length }],
    barras: total ? [{ titulo: "Visitas por día", items: agenda.map((x) => ({ t: `${DSEM[dsem(x.fecha)]} ${x.fecha.slice(8)}`, v: x.visitas.length })) }] : [],
    listas: [
      ...(atrasados.length ? [{ titulo: "Hace rato que no vas", rojo: true, items: atrasados.slice(0, 5).map((x) => `${x.cliente} · ${x.ultima_visita === "nunca" ? "sin visitas" : x.dias + " días"}`) }] : []),
      ...(pedidos.length ? [{ titulo: "Pedidos para llevar", items: pedidos.slice(0, 5).map((x) => `${x.cliente}: ${x.productos}`) }] : []),
      ...(trabajos.length ? [{ titulo: "Trabajos", items: trabajos.map((x) => `${x.dia} ${dm(x.fecha)} · ${x.trabajo}`) }] : []),
    ],
  };
  return { datos, tarjeta, hay: total + atrasados.length + pedidos.length + trabajos.length > 0, titulo: "Prepará tu semana" };
}

function miSemana(d: D, p: any) {
  const lunes = mas(d.h, -((dsem(d.h) + 6) % 7)), dias = Array.from({ length: entre(lunes, d.h) + 1 }, (_, i) => mas(lunes, i));
  const mias = d.realizadas.filter((r) => r.piletero_id === p.id);
  const sem = mias.filter((r) => r.fecha >= lunes && r.fecha <= d.h), ant = mias.filter((r) => r.fecha >= mas(lunes, -7) && r.fecha <= mas(d.h, -7));
  const mes = mias.filter((r) => r.fecha >= d.h.slice(0, 8) + "01" && r.fecha <= d.h).length;
  const notas = sem.filter((r) => r.nota).map((r) => ({ cliente: d.cli.get(r.cliente_id)?.nombre, nota: r.nota })).slice(0, 6);
  const nuevos = d.clientes.filter((c) => c.piletero_id === p.id && String(c.creado).slice(0, 10) >= lunes).map((c) => c.nombre);
  const terminados = d.trabajos.filter((t) => t.terminado && String(t.terminado).slice(0, 10) >= lunes && enTrabajo(t, p.id)).map((t) => nombreTrabajo(d, t));
  const datos = { semana: `del ${dm(lunes)} al ${dm(d.h)}`, visitas: sem.length, visitas_semana_pasada_hasta_el_mismo_dia: ant.length, clientes_distintos: new Set(sem.map((r) => r.cliente_id)).size, visitas_del_mes: mes, objetivo_mensual_de_visitas: p.obj_visitas || null, notas_que_cargo: notas, clientes_nuevos: nuevos, trabajos_terminados: terminados };
  const tarjeta = {
    titulo: "Tu semana", subtitulo: `${lindo(p.nombre)} · del ${dm(lunes)} al ${dm(d.h)} · ¡Buen finde! 🌞`,
    kpis: [{ t: "Visitas", v: sem.length }, { t: "Semana pasada", v: ant.length }, { t: "Clientes visitados", v: datos.clientes_distintos }, { t: p.obj_visitas ? `Mes (objetivo ${p.obj_visitas})` : "Visitas del mes", v: mes }],
    barras: sem.length ? [{ titulo: "Visitas por día", items: dias.map((k) => ({ t: `${DSEM[dsem(k)]} ${k.slice(8)}`, v: sem.filter((r) => r.fecha === k).length })) }] : [],
    listas: [...(nuevos.length ? [{ titulo: "Clientes nuevos", items: nuevos }] : []), ...(terminados.length ? [{ titulo: "Trabajos terminados", items: terminados }] : [])],
  };
  return { datos, tarjeta, hay: sem.length + ant.length + nuevos.length + terminados.length > 0, titulo: "Tu semana" };
}

function miMes(d: D, p: any, mesPedido?: string) {
  const mes = mesPedido || (+d.h.slice(8) <= 3 ? mas(d.h.slice(0, 8) + "01", -1).slice(0, 7) : d.h.slice(0, 7));
  const desde = mes + "-01", hasta = mas(mas(desde, 32).slice(0, 8) + "01", -1), mesA = mas(desde, -1).slice(0, 7);
  const mias = d.realizadas.filter((r) => r.piletero_id === p.id);
  const vis = mias.filter((r) => r.fecha.startsWith(mes)), ant = mias.filter((r) => r.fecha.startsWith(mesA));
  const porSem: Record<string, number> = {};
  for (const r of vis) { const l = mas(r.fecha, -((dsem(r.fecha) + 6) % 7)); porSem[l] = (porSem[l] || 0) + 1; }
  const nuevos = d.clientes.filter((c) => c.piletero_id === p.id && String(c.creado).slice(0, 7) === mes).map((c) => c.nombre);
  const terminados = d.trabajos.filter((t) => t.terminado && String(t.terminado).slice(0, 7) === mes && enTrabajo(t, p.id)).map((t) => nombreTrabajo(d, t));
  const nombreMes = MESES[+mes.slice(5) - 1];
  const datos = { mes: `${nombreMes} ${mes.slice(0, 4)}`, cerrado: hasta < d.h, visitas: vis.length, mes_anterior: ant.length, objetivo_de_visitas: p.obj_visitas || null, clientes_distintos: new Set(vis.map((r) => r.cliente_id)).size, clientes_nuevos: nuevos, trabajos_terminados: terminados };
  const tarjeta = {
    titulo: `Tu ${nombreMes}`, subtitulo: `${lindo(p.nombre)} · cierre del mes`,
    kpis: [{ t: "Visitas", v: vis.length }, { t: "Mes anterior", v: ant.length }, { t: p.obj_visitas ? "Objetivo" : "Clientes visitados", v: p.obj_visitas ? `${Math.round((vis.length / p.obj_visitas) * 100)}%` : datos.clientes_distintos }, { t: "Clientes nuevos", v: nuevos.length }],
    barras: vis.length ? [{ titulo: "Visitas por semana", items: Object.entries(porSem).sort().map(([l, n]) => ({ t: "Sem. " + dm(l), v: n })) }] : [],
    listas: [...(nuevos.length ? [{ titulo: "Bienvenidos", items: nuevos }] : []), ...(terminados.length ? [{ titulo: "Trabajos terminados", items: terminados }] : [])],
  };
  return { datos, tarjeta, hay: vis.length + ant.length + nuevos.length + terminados.length > 0, titulo: `Tu ${nombreMes}` };
}

const PEDIDO: Record<string, string> = {
  preparar_semana: "Es domingo a la tarde. Ayudalo a preparar la semana que arranca mañana: cuántas visitas tiene y qué días está más cargado, los clientes a los que hace rato no va (nombralos), los pedidos para llevar y los trabajos. Cerrá con ánimo para el lunes.",
  mi_semana: "Es sábado. Felicitalo por la semana con lo que hizo de verdad (visitas, comparación con la semana pasada a la misma altura, avance del mes contra su objetivo si tiene). Si bajó, decilo con buena onda y sin retar. Deseale buen fin de semana.",
  buen_dia: "Es la mañana. Saludalo con buena onda y en 2 a 4 líneas: cuántas visitas tiene hoy (y el orden si hay horarios), qué pedidos tiene que llevar y los trabajos. Usá el clima de Mar del Plata para UN consejo concreto de piletas: calor fuerte o UV alto = más cloro y revisar el nivel al final del día; lluvia fuerte = después medir pH y cloro y hacer retrolavado; viento fuerte = limpiar skimmer y prefiltro por las hojas; si llueve todo el día, sugerí reprogramar. Si no hay datos de clima, no lo menciones. En los puntos poné la primera visita, lo que tiene que llevar y el consejo del clima.",
  cierre_dia: "",
  mi_mes: "Es el cierre de su mes. Contale cómo le fue (visitas, comparación con el mes anterior, objetivo si tiene, clientes nuevos, trabajos) y motivalo para el mes que empieza.",
};
const SISTEMA = `Sos el asistente de la app de José Carrizo e Hijos (mantenimiento de piletas, Mar del Plata) y le escribís en privado a una persona del equipo. Español rioplatense, cálido y cercano, como un compañero que te da una mano; tuteá (vos). Nada de plata ni montos. No inventes nada que no esté en los datos; las comparaciones son siempre con la semana o el mes anterior, nunca con el año pasado.
Respondé SOLO un JSON válido, sin texto alrededor: {"texto": "...", "puntos": ["...", "..."]}
- "texto": 3 a 6 líneas cortas separadas por \\n, con algún emoji. Empezá saludando por el nombre.
- "puntos": 2 a 4 mensajitos MUY cortos (máximo 50 caracteres cada uno), cada uno empieza con un emoji y dice un dato concreto o un recordatorio (ej: "📅 Mañana tenés 6 visitas", "⏰ Hace 23 días que no vas a Pérez"). Se muestran de a uno saliendo de un ícono.`;

async function redactar(key: string | undefined, rutina: string, p: any, datos: any, hoy = hoyAR()) {
  const nombre = lindo(p.nombre);
  if (key) {
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: Deno.env.get("PARTE_MODELO") || "claude-haiku-5-5", max_tokens: 1500, thinking: { type: "disabled" }, system: SISTEMA, messages: [{ role: "user", content: `${PEDIDO[rutina]}\nSe llama ${nombre}. Hoy es ${DLARGO[dsem(hoy)]} ${dm(hoy)}.\nDatos:\n${JSON.stringify(datos)}` }] }),
      });
      const j = await r.json();
      const t = (j.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
      const o = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      const puntos = (Array.isArray(o.puntos) ? o.puntos : []).map((x: any) => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 4);
      if (o.texto) return { texto: String(o.texto).trim().slice(0, 3900), puntos, uso: j.usage };
    } catch (_) { /* si falla Claude, va el texto armado abajo */ }
  }
  // Respaldo sin IA
  if (rutina === "preparar_semana") {
    const pico = [...datos.agenda].sort((a: any, b: any) => b.visitas.length - a.visitas.length)[0];
    return { texto: `¡Hola ${nombre}! 👋 Mañana arranca la semana.\nTenés ${datos.visitas_agendadas} visitas agendadas${pico?.visitas.length ? `, el día más cargado es el ${pico.dia} (${pico.visitas.length})` : ""}.${datos.clientes_atrasados.length ? `\nHace rato que no vas a ${datos.clientes_atrasados.slice(0, 3).map((x: any) => x.cliente).join(", ")}.` : ""}${datos.pedidos_para_entregar.length ? `\nTenés ${datos.pedidos_para_entregar.length} pedido(s) para llevar.` : ""}\n¡Buena semana! 💪`,
      puntos: [`📅 ${datos.visitas_agendadas} visitas esta semana`, ...datos.clientes_atrasados.slice(0, 2).map((x: any) => `⏰ ${x.dias} días sin ir a ${x.cliente}`.slice(0, 60)), ...(datos.pedidos_para_entregar.length ? [`🛒 ${datos.pedidos_para_entregar.length} pedido(s) para llevar`] : [])].slice(0, 4), uso: null };
  }
  if (rutina === "mi_semana") return { texto: `¡Hola ${nombre}! 🌞 Esta semana hiciste ${datos.visitas} visitas (la semana pasada, a esta altura, ${datos.visitas_semana_pasada_hasta_el_mismo_dia}).\n¡Gracias por el laburo y buen finde! 🙌`, puntos: [`✅ ${datos.visitas} visitas esta semana`, `📈 ${datos.visitas_del_mes} en el mes`], uso: null };
  return { texto: `¡Hola ${nombre}! 📊 En ${datos.mes} hiciste ${datos.visitas} visitas (el mes anterior, ${datos.mes_anterior}).\n¡A por el mes que viene! 💪`, puntos: [`✅ ${datos.visitas} visitas en ${datos.mes}`], uso: null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const rutina = String(body?.rutina || "");
    if (!(rutina in PEDIDO)) return json({ error: "rutina desconocida" }, 400);
    const cfg = await sb.from("secretario_config").select("clave_cron").eq("id", 1).single();
    let soloYo: string | null = null;
    if (!(cfg.data?.clave_cron && req.headers.get("x-cron") === cfg.data.clave_cron)) {
      const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const u = tok ? await sb.auth.getUser(tok) : null;
      if (!u?.data?.user) return json({ error: "no autorizado" }, 401);
      soloYo = u.data.user.id;
    } else {
      const r = await sb.from("rutinas").select("activa").eq("tipo", rutina).single();
      if (r.data && !r.data.activa && !body?.forzar) return json({ ok: true, apagada: true });
    }
    const d = await cargar();
    if (body?.vista && /^\d{4}-\d{2}-\d{2}$/.test(String(body?.fecha || ""))) d.h = body.fecha;   // solo para probar
    const cl = rutina === "buen_dia" ? await clima() : null;
    const para = soloYo || body?.para || null;
    const gente = d.perfiles.filter((p) => p.activo !== false && (!para || p.id === para));
    if (soloYo && !gente.length) return json({ error: "no sos del equipo" }, 403);
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    const res: any[] = [];
    for (const p of gente) {
      const x: any = rutina === "preparar_semana" ? prepararSemana(d, p) : rutina === "mi_semana" ? miSemana(d, p) : rutina === "buen_dia" ? buenDia(d, p, cl) : rutina === "cierre_dia" ? cierreDia(d, p) : miMes(d, p, body?.mes);
      if (!x.hay && !soloYo) { res.push({ persona: lindo(p.nombre), salteado: "sin datos" }); continue; }
      const r = rutina === "cierre_dia" ? { texto: x.texto, puntos: x.puntos, uso: null } : await redactar(key, rutina, p, x.datos, d.h);
      if (body?.vista) { res.push({ persona: lindo(p.nombre), titulo: x.titulo, ...r, tarjeta: x.tarjeta, acciones: x.acciones }); continue; }
      const ins = await sb.from("asistente_avisos").insert({ usuario_id: p.id, rutina, titulo: x.titulo, texto: r.texto, puntos: r.puntos, tarjeta: x.tarjeta, acciones: x.acciones?.length ? x.acciones : null }).select("id").single();
      if (ins.error) { res.push({ persona: lindo(p.nombre), error: ins.error.message }); continue; }
      const cuerpo = rutina === "cierre_dia" ? `${[...x.datos.faltan.map((v: any) => v.cliente), ...x.datos.trabajos].join(", ")}. Tocá y lo registro por vos ✅` : (r.puntos[0] || r.texto.split("\n")[0]);
      if (!soloYo && body?.aviso !== false) await sb.rpc("avisar_usuario", { p_para: p.id, p_titulo: `${rutina === "cierre_dia" ? "📝" : rutina === "buen_dia" ? "☀️" : "✨"} ${x.titulo}`, p_cuerpo: cuerpo, p_url: "index.html#asistente=1" });
      res.push({ persona: lindo(p.nombre), id: ins.data.id, puntos: r.puntos });
    }
    return json({ ok: true, rutina, res });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
