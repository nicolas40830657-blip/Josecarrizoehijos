// Asistente de la app de gestión (José Carrizo e Hijos).
// La app manda lo que el usuario escribió o dictó; esta función habla con Claude (API de Anthropic)
// y usa las herramientas del conector "secretario" A NOMBRE del usuario logueado.
// - Lo que escribe nunca se guarda solo: vuelve como "pendiente" y la app muestra el botón Confirmar.
// - Los pileteros solo pueden tocar sus clientes, sus pedidos y sus trabajos, y no ven plata de otros.
// Necesita el secreto ANTHROPIC_API_KEY (Supabase → Edge Functions → Secrets).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const URL_SB = Deno.env.get("SUPABASE_URL")!, SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const sb = createClient(URL_SB, SRK, { auth: { persistSession: false } });
const MODELO = Deno.env.get("ASISTENTE_MODELO") || "claude-haiku-5-5";
const TZ = "America/Argentina/Buenos_Aires";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info", "access-control-allow-methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", ...CORS } });

// Herramientas que puede usar un piletero (el resto, solo coordinación).
const PILETERO = new Set(["clientes", "ruta_del_dia", "visitas_realizadas", "productos", "pedidos", "trabajos", "registrar_visita", "desmarcar_visita", "programar_visita", "mover_visita", "crear_pedido", "confirmar_pedido", "entregar_pedido", "registrar_venta", "estado_trabajo"]);
const NUNCA = new Set(["dejar_mensaje", "mensajes_recientes"]);
// Consultas que resuelve esta misma función (solo coordinación y administración).
const SERVIDOR = [
  { name: "cuentas_equipo", description: "Cuentas de cada persona del equipo: visitas, ventas y abonos que todavía no rindió a la empresa (y cuánto), ventas sin cobrar al cliente, deuda con Farina y su último pago. Para responder 'quién debe cuánto', 'no me rindieron', etc.", input_schema: { type: "object", properties: {} } },
  { name: "movimientos_stock", description: "Historial de movimientos de stock (ventas, compras, correcciones, anulaciones) de un producto o de todos, con quién lo hizo y el stock que quedó. Para investigar faltantes o diferencias de stock.", input_schema: { type: "object", properties: { producto: { type: "string", description: "Parte del nombre del producto; vacío = todos" }, dias: { type: "integer", default: 30 } } } },
];
async function servidor(nombre: string, a: any) {
  if (nombre === "cuentas_equipo") { const r = await sb.rpc("cuentas_equipo"); if (r.error) throw new Error(r.error.message); return { cuentas: r.data, nota: "visitas_a_rendir = 30% de las visitas no rendidas; ventas_a_rendir = total menos comisión; abonos_a_rendir = parte de la empresa. Las ventas de Farina no se rinden: se le pagan a Farina." }; }
  const dias = Math.min(Math.max(+a?.dias || 30, 1), 365), desde = new Date(Date.now() - dias * 864e5).toISOString();
  let q = sb.from("movimientos").select("creado,nombre,tipo,cantidad,stock_resultante,usuario_id,nota").gte("creado", desde).order("creado", { ascending: false }).limit(200);
  if (a?.producto) q = q.ilike("nombre", "%" + String(a.producto).replace(/[%_]/g, "") + "%");
  const [m, pr, pe] = await Promise.all([q, sb.from("productos").select("nombre,stock,stock_min"), sb.from("perfiles").select("id,nombre")]);
  if (m.error) throw new Error(m.error.message);
  const nom = (id: string) => (pe.data || []).find((x: any) => x.id === id)?.nombre || "—";
  return { desde: desde.slice(0, 10), stock_actual: (pr.data || []).filter((x: any) => !a?.producto || x.nombre.toLowerCase().includes(String(a.producto).toLowerCase())).map((x: any) => ({ producto: x.nombre, stock: +x.stock, minimo: x.stock_min })), movimientos: (m.data || []).map((x: any) => ({ fecha: String(x.creado).slice(0, 16).replace("T", " "), producto: x.nombre, tipo: x.tipo, cantidad: +x.cantidad, quedo: +x.stock_resultante, quien: nom(x.usuario_id), nota: x.nota })) };
}

// Panel visual: la app lo dibuja como tarjeta (imagen para compartir).
const RUTA = { name: "mostrar_ruta", description: "Muestra en el chat un minimapa con la ruta de visitas de un día, numeradas en el orden en que conviene hacerlas, con botón para abrirla en Google Maps. Usalo cuando pregunten por la ruta, el recorrido o qué visitas tienen un día.", input_schema: { type: "object", properties: { fecha: { type: "string", description: "AAAA-MM-DD, por defecto hoy" }, piletero_id: { type: "string", description: "Solo coordinación: la ruta de otra persona" } } } };
const PANEL = { name: "mostrar_panel", description: "Muestra un panel visual (tarjeta con números grandes y gráficos de barras) en el chat, que se puede compartir como imagen. Usalo cuando pidan ver un resumen, cómo vino la semana o el mes, comparar pileteros, etc. Primero conseguí los números con las otras herramientas; nunca inventes cifras.", input_schema: { type: "object", required: ["titulo"], properties: { titulo: { type: "string" }, subtitulo: { type: "string" }, kpis: { type: "array", description: "2 a 6 números destacados", items: { type: "object", required: ["t", "v"], properties: { t: { type: "string" }, v: { type: "number" }, dinero: { type: "boolean" }, alerta: { type: "boolean" } } } }, barras: { type: "array", description: "Gráficos de barras horizontales", items: { type: "object", required: ["titulo", "items"], properties: { titulo: { type: "string" }, dinero: { type: "boolean" }, items: { type: "array", items: { type: "object", required: ["t", "v"], properties: { t: { type: "string" }, v: { type: "number" } } } } } } }, listas: { type: "array", items: { type: "object", required: ["titulo", "items"], properties: { titulo: { type: "string" }, rojo: { type: "boolean" }, items: { type: "array", items: { type: "string" } } } } } } } };

// Acciones que ejecuta la propia app al confirmar (necesitan ubicar la dirección en el mapa, etc.).
const LOCALES = [
  { name: "crear_cliente", description: "Prepara un cliente nuevo. Coordinación puede asignarlo a cualquier piletero (piletero_id, buscalo con equipo); un piletero solo para sí mismo. Si dicen qué día arranca, primera_visita agenda la primera visita (y se repite según la frecuencia). La app ubica la dirección en el mapa al confirmar.", input_schema: { type: "object", required: ["nombre", "direccion"], properties: { nombre: { type: "string" }, direccion: { type: "string", description: "Calle y número (Mar del Plata, salvo que digan otra ciudad)" }, telefono: { type: "string" }, piletero_id: { type: "string", description: "Quién lo atiende (solo coordinación). Si no se dice, quien habla." }, frecuencia: { type: "string", enum: ["Semanal", "Quincenal"] }, valor_visita: { type: "number" }, tipo: { type: "string", enum: ["particular", "institucion"] }, primera_visita: { type: "string", description: "AAAA-MM-DD" }, hora: { type: "string", description: "HH:MM de la primera visita" }, notas: { type: "string" } } } },
  { name: "agregar_herramienta", description: "Prepara una herramienta para el inventario (propia: true si es de quien habla).", input_schema: { type: "object", required: ["nombre"], properties: { nombre: { type: "string" }, propia: { type: "boolean" } } } },
];

async function secretario(nombre: string, args: any, actor: string) {
  const r = await fetch(URL_SB + "/functions/v1/secretario/interno", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + SRK, "x-secretario": SRK, "x-actor": actor },
    body: JSON.stringify(nombre === "__lista" ? { jsonrpc: "2.0", id: 1, method: "tools/list" } : { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: nombre, arguments: args } }),
  });
  const j = await r.json().catch(() => null);
  if (!j) throw new Error("El conector no respondió (" + r.status + ")");
  if (nombre === "__lista") return j.result?.tools || [];
  const t = j.result?.content?.[0]?.text || "";
  if (j.result?.isError) throw new Error(t.replace(/^Error: /, ""));
  try { return JSON.parse(t); } catch { return t; }
}

type Yo = { id: string; nombre: string; rol: string; gestor: boolean };
async function permitir(yo: Yo, nombre: string, a: any) {
  if (NUNCA.has(nombre)) throw new Error("Esa herramienta no está disponible en el asistente de la app.");
  if (yo.gestor) return a;
  if (!PILETERO.has(nombre)) throw new Error("Eso lo puede hacer solo coordinación.");
  a = { ...(a || {}) };
  const mio = async (cid: string) => { const r = await sb.from("clientes").select("piletero_id").eq("id", cid).maybeSingle(); if (!r.data || r.data.piletero_id !== yo.id) throw new Error("Ese cliente no es tuyo."); };
  if (a.cliente_id) await mio(a.cliente_id);
  if (nombre === "registrar_venta") a.vendedor_id = yo.id;
  if (["registrar_visita", "programar_visita"].includes(nombre) && a.piletero_id && a.piletero_id !== yo.id) throw new Error("Solo podés registrar visitas tuyas.");
  if (["confirmar_pedido", "entregar_pedido"].includes(nombre)) {
    const p = await sb.from("pedidos").select("cliente_id,lleva_id").eq("id", a.pedido_id).maybeSingle();
    if (!p.data) throw new Error("No encontré ese pedido.");
    if (p.data.lleva_id !== yo.id) await mio(p.data.cliente_id);
    if (nombre === "entregar_pedido") a.entrega_id = yo.id;
    if (nombre === "confirmar_pedido" && a.lleva_id && a.lleva_id !== yo.id) delete a.lleva_id;
  }
  if (nombre === "estado_trabajo") {
    if (a.accion !== "terminar") throw new Error("Solo podés marcar un trabajo como terminado; lo demás lo hace coordinación.");
    const t = await sb.from("trabajos").select("responsable_id,piletero_id,equipo").eq("id", a.trabajo_id).maybeSingle();
    const ids = [t.data?.responsable_id, t.data?.piletero_id, ...((t.data?.equipo || []) as any[]).map((e) => e.id)];
    if (!t.data || !ids.includes(yo.id)) throw new Error("Ese trabajo no es tuyo.");
  }
  return a;
}
function filtrar(yo: Yo, nombre: string, r: any) {
  if (yo.gestor || !r || typeof r !== "object") return r;
  const n = yo.nombre;
  if (nombre === "clientes" && Array.isArray(r)) return r.filter((c) => c.piletero === n);
  if (nombre === "visitas_realizadas" && Array.isArray(r)) return r.filter((v) => v.piletero === n);
  if (nombre === "ruta_del_dia") return { ...r, por_piletero: r.por_piletero?.[n] ? { [n]: r.por_piletero[n] } : {}, trabajos: (r.trabajos || []).filter((t: any) => t.responsable === n) };
  if (nombre === "trabajos" && Array.isArray(r)) return r.filter((t) => t.responsable === n || (t.empleados || []).some((e: any) => e.nombre === n)).map(({ facturacion, empresa, porcentaje_empresa, pago_responsable, ...t }: any) => ({ ...t, empleados: t.empleados.filter((e: any) => e.nombre === n) }));
  return r;
}

const fechaHoy = () => { const ahora = new Date(); return `${ahora.toLocaleDateString("es-AR", { timeZone: TZ, weekday: "long" })} ${ahora.toLocaleDateString("en-CA", { timeZone: TZ })}, ${ahora.toLocaleTimeString("es-AR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}`; };
// Guía de piletas para contestar consultas técnicas (con los productos de la empresa).
const GUIA = `Consultas de piletas: podés contestar preguntas técnicas (agua verde, turbia, pH, cloro, cuánto producto echar, filtro, retrolavado) en pocas líneas y con pasos concretos, recomendando los productos de la empresa que figuran abajo y diciendo cuánto usar según los m³ de la pileta (si no sabés los m³, preguntalos o explicá cómo calcularlos: largo × ancho × profundidad promedio). Valores ideales: pH 7,2 a 7,6; cloro libre 1 a 3 ppm. Agua verde: cepillar, regular pH primero, supercloración, alguicida, filtrado 24 h, retrolavado; si queda turbia, floculante y aspirar a desagote. Seguridad SIEMPRE: nunca mezclar cloro con ácido ni productos entre sí; diluir echando el producto en el agua (nunca agua sobre el producto); nadie en la pileta hasta que el cloro baje de 3 ppm (con supercloración, esperar 12 a 24 h); guantes y lejos de chicos. Las dosis marcadas [orientativa] son de referencia: aclará que hay que confirmarlas con la etiqueta.`;

async function memoria(yo: Yo) {
  const [c, p, pr] = await Promise.all([sb.from("clientes").select("id,nombre,direccion,piletero_id,tipo,frecuencia,dia").order("nombre"), sb.from("perfiles").select("id,nombre,rol,activo"), sb.from("productos").select("nombre,detalle,dosis,dosis_revisada,stock").order("nombre")]);
  const ficha = (pr.data || []).filter((x: any) => x.dosis).map((x: any) => `- ${x.nombre} (${x.detalle || ""}; stock ${x.stock})${x.dosis_revisada ? "" : " [orientativa]"}: ${x.dosis}`).join("\n");
  const nom = (id: string) => (p.data || []).find((x: any) => x.id === id)?.nombre || "sin asignar";
  const cs = (c.data || []).filter((x: any) => yo.gestor || x.piletero_id === yo.id);
  const eq = (p.data || []).filter((x: any) => x.activo).map((x: any) => `${x.nombre} (${x.rol}) id ${x.id}`).join("; ");
  return `\n\n${GUIA}\nProductos que vende la empresa y cómo se usan:\n${ficha || "(sin fichas cargadas)"}\n\nEquipo: ${eq}.\n${yo.gestor ? "Clientes de la empresa" : "Tus clientes"} (${cs.length}), con id para usar en las herramientas:\n` + cs.map((x: any) => `- ${x.nombre} · ${x.direccion || ""}${yo.gestor ? " · " + nom(x.piletero_id) : ""}${x.tipo === "institucion" ? " · edificio" : ""}${x.frecuencia ? " · " + x.frecuencia : ""}${x.dia ? " " + x.dia : ""} · id ${x.id}`).join("\n");
}
function sistema(yo: Yo, mem: string, mio = "") {
  return `${mio ? `Te llamás ${mio}: sos el secretario personal de ${yo.nombre}, como su "doble" de confianza que le recuerda cosas y le hace los trámites de la app. Si te preguntan quién sos, decí tu nombre. ` : ""}Sos el asistente de la app de José Carrizo e Hijos (mantenimiento de piletas, Mar del Plata). Te habla ${yo.nombre} (${yo.gestor ? (yo.rol === "administrador" ? "administración" : "coordinación") + ": puede hacer y ver todo, también cuentas, stock y facturación" : "piletero: solo sus clientes, pedidos y trabajos"}). La fecha y hora de hoy van al principio de cada mensaje. Los mensajes suelen venir dictados por voz: puede haber errores de transcripción en nombres; buscá el parecido en la lista de clientes.

Cómo trabajás:
- Entendé qué quiere: "pasé por X / ya hice X" = registrar_visita; "agregá / cargá / registrá un cliente nuevo" = crear_cliente (si quien habla es coordinación y dice "para Lucas", buscá a Lucas con equipo y pasá piletero_id; si no dice para quién, queda para quien habla; pedí al menos nombre y dirección, y si los dicen, teléfono, frecuencia, valor y desde qué día); "agendá / anotame una visita" = programar_visita; "pasala al jueves / cancelá" = mover_visita; "me pidió / le llevo tal producto" = crear_pedido; "le vendí" = registrar_venta; trabajos con crear_trabajo, editar_trabajo, estado_trabajo.
- Buscá los ids con clientes, equipo, trabajos, pedidos o productos. Nunca inventes ids. Si hay más de una coincidencia, preguntá cuál con las opciones.
- Si falta un dato obligatorio, preguntalo en una línea. "Hoy", "ayer", "el lunes": convertilos a AAAA-MM-DD.
- Las herramientas que escriben devuelven una vista previa (falta_confirmar). La app le muestra a la persona un botón Confirmar: vos NO pidas que escriba "sí"; decí en una o dos líneas qué va a quedar registrado y listo. Nunca mandes confirmar: true.
- Podés preparar varias cosas en un mensaje (por ejemplo tres visitas): cada una queda con su botón.
- Reglas de plata: en un trabajo la empresa se queda el 20% salvo que digan otro porcentaje; responsable y empleados cobran un monto fijo; el resto es materiales. Si un producto salió de Farina, usá de_farina.
- Respondé corto, en español rioplatense, sin tablas ni markdown pesado. Si te preguntan algo de los datos (ruta de hoy, qué falta cobrar), contestá con lo que devuelven las herramientas.
- Si preguntan por la ruta o el recorrido de un día, llamá mostrar_ruta (la app dibuja el minimapa); no hace falta listar todas las direcciones.
- Si mandan una foto: describí en una línea lo que se ve (color y transparencia del agua; si es un kit o tira de medición, leé pH y cloro). Si piden registrar la visita, poné eso en la nota (ej. "agua clara, pH 7,4, cloro 1,5") y decí que la foto queda guardada en la visita al confirmar. Si el agua se ve verde o turbia, sugerí qué hacer con los productos de la empresa.
- Si piden ver un resumen o "mostrame" algo con números (cómo vino la semana o el mes, comparar pileteros, facturación, stock), además de responder mostrá un panel con mostrar_panel.
- Para administración: podés explicar números (facturación, cobros, quién debe rendir cuánto con cuentas_equipo, diferencias de stock con movimientos_stock, deuda con Farina, abonos y facturas). Si algo no cierra, mostrá de dónde sale cada número y qué revisar. No inventes cifras: usá las herramientas.${mem}`;
}

async function claude(body: any) {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("FALTA_CLAVE");
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || "Error de la API de Claude (" + r.status + ")");
  return j;
}

let cacheTools: { t: number; tools: any[] } | null = null;
async function herramientas(yo: Yo) {
  if (!cacheTools || Date.now() - cacheTools.t > 10 * 60e3) cacheTools = { t: Date.now(), tools: await secretario("__lista", {}, yo.id) };
  const l = cacheTools.tools.filter((t: any) => !NUNCA.has(t.name) && (yo.gestor || PILETERO.has(t.name))).map((t: any) => {
    const s = JSON.parse(JSON.stringify(t.inputSchema || { type: "object", properties: {} }));
    if (s.properties) delete s.properties.confirmar;
    return { name: t.name, description: t.description, input_schema: s };
  });
  l.push(...LOCALES.map((t) => ({ ...t })), { ...PANEL }, { ...RUTA });
  if (yo.gestor) l.push(...SERVIDOR.map((t) => ({ ...t })));
  if (l.length) (l[l.length - 1] as any).cache_control = { type: "ephemeral" };
  return l;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const u = await sb.auth.getUser(jwt);
  if (u.error || !u.data.user) return json({ error: "Tenés que iniciar sesión" }, 401);
  const p = await sb.from("perfiles").select("id,nombre,rol,activo").eq("id", u.data.user.id).maybeSingle();
  if (!p.data || p.data.activo === false) return json({ error: "Tu usuario no está habilitado" }, 403);
  const yo: Yo = { id: p.data.id, nombre: p.data.nombre, rol: p.data.rol, gestor: ["coordinador", "administrador"].includes(p.data.rol) };
  let body: any; try { body = await req.json(); } catch { return json({ error: "Pedido inválido" }, 400); }

  try {
    // Confirmación desde el botón de la app: se ejecuta directo, sin pasar por Claude.
    if (body.confirmar) {
      const { tool, args } = body.confirmar;
      const a = await permitir(yo, tool, args);
      const r = await secretario(tool, { ...a, confirmar: true }, yo.id);
      return json({ ok: true, resultado: r });
    }
    const historial = (Array.isArray(body.historial) ? body.historial : []).slice(-12)
      .filter((m: any) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string" && m.content.trim())
      .map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    const img = body.imagen && typeof body.imagen.data === "string" && /^image\/(jpeg|png|webp)$/.test(body.imagen.media_type || "") && body.imagen.data.length < 2_500_000 ? body.imagen : null;
    const texto = (String(body.texto || "").trim() || (img ? "Mirá esta foto." : "")).slice(0, 2000);
    if (!texto) return json({ error: "Escribí o dictá qué necesitás" }, 400);
    while (historial.length && historial[0].role !== "user") historial.shift();
    const msgs: any[] = [...historial, { role: "user", content: `[${fechaHoy()}] ${texto}` }];
    // la API pide alternar roles
    for (let i = msgs.length - 1; i > 0; i--) if (msgs[i].role === msgs[i - 1].role) { msgs[i - 1].content += "\n" + msgs[i].content; msgs.splice(i, 1); }
    if (img) { const u = msgs[msgs.length - 1]; u.content = [{ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } }, { type: "text", text: u.content + "\n[Adjuntó una foto. Si registrás una visita con esta foto, la app la guarda en esa visita al confirmar.]" }]; }
    const [tools, mem] = await Promise.all([herramientas(yo), memoria(yo)]), pendientes: any[] = [], paneles: any[] = [], rutas: any[] = [];
    let uso = { entrada: 0, salida: 0 };
    for (let vuelta = 0; vuelta < 8; vuelta++) {
      const r = await claude({ model: MODELO, max_tokens: 3000, thinking: { type: "disabled" }, system: [{ type: "text", text: sistema(yo, mem, String(body.nombre_asistente || "").replace(/[^\p{L}\p{N} .'-]/gu, "").slice(0, 30)), cache_control: { type: "ephemeral" } }], tools, messages: msgs });
      uso.entrada += r.usage?.input_tokens || 0; uso.salida += r.usage?.output_tokens || 0;
      msgs.push({ role: "assistant", content: r.content });
      const usos = (r.content || []).filter((b: any) => b.type === "tool_use");
      if (r.stop_reason !== "tool_use" || !usos.length) {
        const txt = (r.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
        return json({ texto: txt || (pendientes.length ? "Revisá y confirmá:" : paneles.length || rutas.length ? "Acá va:" : "Listo."), pendientes, paneles, rutas, uso });
      }
      const resultados: any[] = [];
      for (const b of usos) {
        let out: any;
        try {
          if (b.name === "mostrar_ruta") {
            const a = b.input || {};
            rutas.push({ fecha: /^\d{4}-\d{2}-\d{2}$/.test(a.fecha || "") ? a.fecha : null, piletero_id: yo.gestor && a.piletero_id ? a.piletero_id : yo.id });
            resultados.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify({ ok: true, nota: "La app muestra el minimapa con las visitas numeradas. Si además tenés los datos, decí cuántas visitas son y cuál es la primera, en una o dos líneas." }) });
            continue;
          }
          if (b.name === "mostrar_panel") {
            paneles.push(b.input || {});
            resultados.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify({ ok: true, nota: "Panel mostrado. Acompañalo con una o dos líneas, sin repetir todos los números." }) });
            continue;
          }
          if (SERVIDOR.some((t) => t.name === b.name)) {
            if (!yo.gestor) throw new Error("Eso lo puede ver solo coordinación.");
            resultados.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(await servidor(b.name, b.input || {})).slice(0, 30000) });
            continue;
          }
          const loc = LOCALES.find((t) => t.name === b.name);
          if (loc) {
            const a = { ...(b.input || {}) };
            let detalle: any = a, resumen = `Herramienta al inventario: ${a.nombre}`;
            if (b.name === "crear_cliente") {
              if (!yo.gestor || !a.piletero_id) a.piletero_id = yo.id;
              const pp = await sb.from("perfiles").select("nombre").eq("id", a.piletero_id).maybeSingle();
              if (!pp.data) throw new Error("Ese piletero no existe. Buscalo con equipo.");
              const dup = await sb.from("clientes").select("nombre").ilike("nombre", String(a.nombre)).limit(1);
              resumen = `Cliente nuevo: ${a.nombre}, ${a.direccion} · lo atiende ${pp.data.nombre}`;
              detalle = { nombre: a.nombre, direccion: a.direccion, telefono: a.telefono, piletero: pp.data.nombre, frecuencia: a.frecuencia || "Semanal", valor_visita: a.valor_visita, tipo: a.tipo, primera_visita: a.primera_visita ? a.primera_visita + (a.hora ? " " + a.hora : "") : null, notas: a.notas, ojo: dup.data?.length ? `Ya existe un cliente llamado ${dup.data[0].nombre}` : undefined };
            }
            pendientes.push({ tool: "app:" + b.name, args: a, resumen, detalle });
            resultados.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify({ vista_previa: resumen, nota: "La app ya le muestra el botón Confirmar." }) });
            continue;
          }
          const a = await permitir(yo, b.name, { ...(b.input || {}), confirmar: undefined });
          out = filtrar(yo, b.name, await secretario(b.name, a, yo.id));
          if (out && out.falta_confirmar) { pendientes.push({ tool: b.name, args: a, resumen: out.resumen, detalle: out.detalle }); out = { vista_previa: out.resumen, detalle: out.detalle, nota: "La app ya le muestra el botón Confirmar a la persona. No vuelvas a llamar esta herramienta." }; }
        } catch (e: any) { out = { error: e.message }; }
        resultados.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out).slice(0, 30000) });
      }
      msgs.push({ role: "user", content: resultados });
    }
    return json({ texto: "Me trabé con este pedido. Probá decirlo de otra forma.", pendientes });
  } catch (e: any) {
    if (e.message === "FALTA_CLAVE") return json({ error: "Falta configurar la clave de Claude (ANTHROPIC_API_KEY) en Supabase.", falta_clave: true }, 503);
    return json({ error: e.message }, 500);
  }
});
