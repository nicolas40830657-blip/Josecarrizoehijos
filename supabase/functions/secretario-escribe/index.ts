// Acciones que escriben del conector "Tu Secretario" (José Carrizo e Hijos).
// Solo la llama la función secretario (con la service role key). No es pública.
// Claude se conecta a https://<proyecto>.supabase.co/functions/v1/secretario/<clave>
// - Con la clave real: lee los datos reales (solo lectura) y deja mensajes en "Tu Secretario".
// - Con la clave de prueba: usa datos inventados; los mensajes quedan marcados como "prueba".
// No entrega teléfonos, emails, códigos ni datos de acceso de los clientes.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const TZ = "America/Argentina/Buenos_Aires";
const hoyAR = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const sumarDias = (k: string, n: number) => { const d = new Date(k + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const entre = (a: string, b: string) => Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 864e5);
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const diaSem = (k: string) => DIAS[new Date(k + "T12:00:00Z").getUTCDay()];
const plata = (n: number) => Math.round(+n || 0);
const PORC = 0.7;

type Datos = { clientes: any[]; perfiles: any[]; visitas: any[]; realizadas: any[]; ventas: any[]; productos: any[]; trabajos: any[]; pagos: any[]; abono_pagos: any[]; abono_cobros: any[]; administraciones: any[]; pedidos: any[]; farina: any[]; mensajes: any[] };

// ───────────── Datos reales ─────────────
async function datosReales(): Promise<Datos> {
  const desde = sumarDias(hoyAR(), -400);
  const q = (t: string, cols: string, f?: (x: any) => any) => { let r = sb.from(t).select(cols); if (f) r = f(r); return r.then((x: any) => { if (x.error) throw new Error(t + ": " + x.error.message); return x.data || []; }); };
  const [clientes, perfiles, visitas, realizadas, ventas, productos, trabajos, pagos, abono_pagos, abono_cobros, administraciones, pedidos, farina, mensajes] = await Promise.all([
    q("clientes", "id,nombre,direccion,lat,lng,piletero_id,creado,frecuencia,dia,valor_visita,usuario_id,tipo,administracion_id,abono,abono_prod,visitas_semana,contacto"),
    q("perfiles", "id,nombre,rol,activo,obj_visitas,obj_monto"),
    q("visitas", "id,cliente_id,fecha,hora,repetir,omitir,piletero_id"),
    q("realizadas", "id,visita_id,cliente_id,piletero_id,fecha,valor,nota,productos,abono,tareas,pago_id", (r) => r.gte("fecha", desde)),
    q("ventas", "id,fecha,tipo,nombre,cantidad,total,vendedor_id,cliente_id,items,anulada,cobrado,cobrado_fecha,pago_id", (r) => r.gte("fecha", desde)),
    q("productos", "id,nombre,stock,stock_min,precio"),
    q("trabajos", "id,tipo,titulo,cliente_id,nombre,direccion,fecha,hora,dias,presupuesto,estado,cobrado,empresa,responsable_id,piletero_id,resp_pago,equipo,notas,pago"),
    q("pagos", "id,piletero_id,fecha,monto,visitas,productos,abonos", (r) => r.gte("fecha", desde)),
    q("abono_pagos", "administracion_id,mes,monto,pagado,fecha"),
    q("abono_cobros", "cliente_id,mes,monto,piletero_id,fecha"),
    q("administraciones", "id,nombre,usuario_id"),
    q("pedidos", "id,cliente_id,items,total,estado,creado,entrega,origen"),
    q("farina_retiros", "id,fecha,usuario_id,cliente_id,items,total,anulado,pago_id"),
    q("secretario_mensajes", "titulo,tipo,estado,agente,creado,prueba", (r) => r.eq("prueba", false).gte("creado", new Date(Date.now() - 30 * 864e5).toISOString())),
  ]);
  return { clientes, perfiles, visitas, realizadas, ventas, productos, trabajos, pagos, abono_pagos, abono_cobros, administraciones, pedidos, farina, mensajes };
}

// ───────────── Datos de prueba (inventados, siempre iguales) ─────────────
function datosPrueba(): Datos {
  let s = 7; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const hoy = hoyAR(), lunes = sumarDias(hoy, -((new Date(hoy + "T12:00:00Z").getUTCDay() + 6) % 7));
  const perfiles = [
    { id: "p1", nombre: "José Prueba", rol: "coordinador", activo: true, obj_visitas: 60, obj_monto: 900000 },
    { id: "p2", nombre: "Mariano Prueba", rol: "piletero", activo: true, obj_visitas: 50, obj_monto: 700000 },
    { id: "p3", nombre: "Lucas Prueba", rol: "piletero", activo: true, obj_visitas: 40, obj_monto: 500000 },
  ];
  const calles = ["Av. Colón", "Güemes", "Alem", "Independencia", "Luro", "Constitución", "Bv. Marítimo", "Juan B. Justo", "Rawson", "Olavarría", "Mitre", "San Luis"];
  const nombres = ["Familia Pérez", "Laura Gómez", "Carlos Díaz", "Club Náutico Sur", "Familia Rossi", "Ana Torres", "Martín Suárez", "Hotel Las Gaviotas", "Familia Ibarra", "Sofía Benítez", "Edificio Mirador", "Edificio Torre Mar"];
  const administraciones = [{ id: "a1", nombre: "Administración Costa (prueba)", usuario_id: "u-a1" }];
  const clientes = nombres.map((n, i) => {
    const inst = n.startsWith("Edificio");
    return {
      id: "c" + (i + 1), nombre: n, direccion: `${calles[i]} ${1000 + i * 137}, Mar del Plata`, lat: -38.0 - rnd() * 0.05, lng: -57.55 - rnd() * 0.05,
      piletero_id: perfiles[1 + (i % 2)].id, creado: sumarDias(hoy, -(i < 2 ? 5 + i * 3 : 60 + i * 20)) + "T12:00:00Z",
      frecuencia: i % 3 === 0 ? "Quincenal" : "Semanal", dia: DIAS[1 + (i % 5)], valor_visita: inst ? 0 : 18000 + (i % 4) * 4000,
      usuario_id: i % 3 === 0 ? null : "u" + i, tipo: inst ? "institucion" : "particular", administracion_id: inst ? "a1" : null,
      abono: inst ? 160000 + i * 5000 : null, abono_prod: inst ? 40000 : 0, visitas_semana: inst ? 2 : null, contacto: inst ? "Coordinador de prueba" : null,
    };
  });
  const visitas = clientes.map((c, i) => ({ id: "v" + (i + 1), cliente_id: c.id, fecha: sumarDias(lunes, (i % 5) - 56), hora: `${9 + (i % 6)}:00`, repetir: c.frecuencia === "Quincenal" ? "quincenal" : "semanal", omitir: [], piletero_id: null }));
  const realizadas: any[] = [];
  const tareas = ["superficie", "fondo", "productos", "retrolavado"];
  visitas.forEach((v, i) => {
    const paso = v.repetir === "quincenal" ? 14 : 7;
    for (let d = v.fecha; d < hoy; d = sumarDias(d, paso)) {
      if (i === 4 && entre(d, hoy) < 25) continue;       // un cliente que dejó de recibir visitas (para la alerta)
      if (rnd() < 0.08) continue;
      const c = clientes.find((x) => x.id === v.cliente_id)!;
      realizadas.push({ id: "r" + realizadas.length, visita_id: v.id, cliente_id: c.id, piletero_id: c.piletero_id, fecha: d, valor: c.valor_visita, nota: rnd() < 0.15 ? "Agua algo turbia, se agregó clarificador" : null, productos: rnd() < 0.4 ? "Cloro granulado 1 kg" : null, abono: c.tipo === "institucion", tareas: tareas.slice(0, 2 + Math.floor(rnd() * 3)) });
    }
  });
  const productos = [
    { id: "pr1", nombre: "Cloro granulado 90% (1 kg)", stock: 3, stock_min: 8, precio: 9000 },
    { id: "pr2", nombre: "Regulador de pH (5 L)", stock: 6, stock_min: 4, precio: 6000 },
    { id: "pr3", nombre: "Clarificador (1 L)", stock: 1, stock_min: 3, precio: 5000 },
    { id: "pr4", nombre: "Pastillas multiacción (1 kg)", stock: 10, stock_min: 5, precio: 12000 },
  ];
  const ventas: any[] = [];
  for (let k = 0; k < 18; k++) {
    const p = productos[k % 4], c = clientes[k % 10], n = 1 + (k % 3), f = sumarDias(hoy, -Math.floor(rnd() * 55));
    const cob = rnd() > 0.25;
    ventas.push({ id: "s" + k, fecha: f, tipo: "p", nombre: p.nombre, cantidad: n, total: p.precio * n, vendedor_id: c.piletero_id, cliente_id: c.id, items: [{ p: p.id, n: 1 }], anulada: false, cobrado: cob, cobrado_fecha: cob ? f : null });
  }
  const trabajos = [
    { id: "t1", tipo: "limpieza", titulo: "Recuperación de agua verde", cliente_id: "c5", nombre: null, direccion: null, fecha: sumarDias(hoy, 2), hora: "08:30", dias: 1, presupuesto: 120000, estado: "programado", cobrado: false, empresa: 24000, responsable_id: "p1", piletero_id: "p2" },
    { id: "t2", tipo: "pintura", titulo: "Pintura de pileta", cliente_id: "c8", nombre: null, direccion: null, fecha: sumarDias(hoy, -12), hora: null, dias: 3, presupuesto: 480000, estado: "terminado", cobrado: false, empresa: 96000, responsable_id: "p1", piletero_id: "p3" },
  ];
  const mes = hoy.slice(0, 7), mesAnt = sumarDias(mes + "-01", -1).slice(0, 7);
  const abono_pagos = [{ administracion_id: "a1", mes: mesAnt, monto: 335000, pagado: true, fecha: sumarDias(hoy, -25) }];
  const pagos = [{ id: "pg1", piletero_id: "p2", fecha: sumarDias(hoy, -6), monto: 98000, visitas: 14, productos: 26000, abonos: 0 }];
  const pedidos = [{ id: "pe1", cliente_id: "c2", items: [{ nombre: "Cloro granulado 90% (1 kg)", n: 2 }], total: 18000, estado: "nuevo", creado: new Date(Date.now() - 2 * 864e5).toISOString(), entrega: null, origen: "cliente" }];
  const farina = [{ id: "f1", fecha: sumarDias(hoy, -9), usuario_id: "p2", cliente_id: "c11", items: [{ nombre: "Cloro granulado 90% (1 kg)", n: 4 }], total: 26000, anulado: false, pago_id: null }];
  return { clientes, perfiles, visitas, realizadas, ventas, productos, trabajos, pagos, abono_pagos, abono_cobros: [], administraciones, pedidos, farina, mensajes: [] };
}

// ───────────── Ayudas ─────────────
const nombreDe = (D: Datos, id?: string | null) => (D.perfiles.find((p) => p.id === id)?.nombre) || "Sin asignar";
const cliDe = (D: Datos, id?: string | null) => D.clientes.find((c) => c.id === id);
const responsable = (D: Datos, v: any) => v.piletero_id || cliDe(D, v.cliente_id)?.piletero_id;
function tocaEl(v: any, k: string) {
  if ((v.omitir || []).includes(k)) return false;
  const n = entre(v.fecha, k);
  return v.repetir === "semanal" ? n >= 0 && n % 7 === 0 : v.repetir === "quincenal" ? n >= 0 && n % 14 === 0 : n === 0;
}

// ───────────── Escritura (asistente por voz) ─────────────
// Toda acción que cambia datos pide confirmación: sin confirmar=true devuelve una vista previa.
// En modo prueba no se guarda nada (se simula). Cada cambio real queda anotado en Tu Secretario.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const okFecha = (f: any) => typeof f === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f);
const ESCRIBE = new Set(["registrar_visita", "desmarcar_visita", "crear_trabajo", "editar_trabajo", "estado_trabajo", "confirmar_pedido"]);
const pedirConfirmacion = (resumen: string, detalle: unknown) => ({ falta_confirmar: true, resumen, detalle, instruccion: "No se guardó nada todavía. Leele el resumen al usuario y, solo si lo confirma, llamá de nuevo a esta herramienta con los mismos datos y confirmar: true." });
async function anotar(titulo: string, texto: string, prueba: boolean) {
  await sb.from("secretario_mensajes").insert({ titulo: titulo.slice(0, 200), texto: texto.slice(0, 8000), tipo: "reporte", agente: "Asistente por voz", prueba });
}
function exigirId(x: any, que: string) { if (!x || !UUID.test(String(x))) throw new Error(`Falta ${que} (id). Buscalo primero con la herramienta de lista correspondiente.`); return String(x); }

function equipo(D: Datos) { return D.perfiles.filter((p) => p.activo !== false).map((p) => ({ id: p.id, nombre: p.nombre, rol: p.rol })); }

function listaTrabajos(D: Datos, a: any) {
  const h = hoyAR(), desde = a?.desde || sumarDias(h, -30), hasta = a?.hasta || sumarDias(h, 60);
  return D.trabajos.filter((t) => t.fecha >= desde && t.fecha <= hasta && (!a?.estado || t.estado === a.estado))
    .sort((x, y) => x.fecha.localeCompare(y.fecha)).map((t) => ({ id: t.id, fecha: t.fecha, dias: t.dias, tipo: t.tipo, titulo: t.titulo, cliente: cliDe(D, t.cliente_id)?.nombre || t.nombre, direccion: cliDe(D, t.cliente_id)?.direccion || t.direccion, estado: t.estado, cobrado_al_cliente: !!t.cobrado, facturacion: plata(t.presupuesto), empresa: plata(t.empresa), porcentaje_empresa: +t.presupuesto ? Math.round(+t.empresa / +t.presupuesto * 1000) / 10 : null, responsable: nombreDe(D, t.responsable_id), pago_responsable: plata(t.resp_pago), empleados: (t.equipo || []).map((e: any) => ({ nombre: nombreDe(D, e.id), pago: plata(e.pago) })), notas: t.notas }));
}

function listaPedidos(D: Datos, a: any) {
  const est = a?.estado || null;
  return D.pedidos.filter((p) => est ? p.estado === est : ["nuevo", "confirmado"].includes(p.estado)).sort((x, y) => String(y.creado).localeCompare(String(x.creado))).slice(0, 60)
    .map((p) => ({ id: p.id, cliente: cliDe(D, p.cliente_id)?.nombre, estado: p.estado, total: plata(p.total), productos: (p.items || []).map((i: any) => `${i.n} × ${i.nombre}`), entrega: p.entrega, pedido_el: String(p.creado).slice(0, 10), origen: p.origen }));
}

async function escribir(nombre: string, a: any, prueba: boolean, actor: string | null) {
  const D = prueba ? datosPrueba() : await datosReales();
  const conf = a?.confirmar === true;
  const guardar = async (titulo: string, detalle: unknown, hacer: () => Promise<any>) => {
    if (!conf) return pedirConfirmacion(titulo, detalle);
    if (prueba) { await anotar("(prueba) " + titulo, JSON.stringify(detalle, null, 1), true); return { ok: true, simulado: true, aviso: "MODO PRUEBA: no se guardó nada en la app real.", resumen: titulo }; }
    const r = await hacer();
    await anotar(titulo, JSON.stringify(detalle, null, 1), false);
    return { ok: true, resumen: titulo, ...(r && typeof r === "object" ? r : {}) };
  };

  if (nombre === "registrar_visita") {
    const c = cliDe(D, prueba ? a?.cliente_id : exigirId(a?.cliente_id, "cliente_id"));
    if (!c) throw new Error("No encontré ese cliente.");
    const fecha = a?.fecha || hoyAR(); if (!okFecha(fecha)) throw new Error("fecha tiene que ser AAAA-MM-DD");
    if (fecha > hoyAR()) throw new Error("No se puede registrar una visita en una fecha futura.");
    if (D.realizadas.some((r) => r.cliente_id === c.id && r.fecha === fecha)) throw new Error(`${c.nombre} ya tiene una visita registrada el ${fecha}.`);
    const vs = D.visitas.filter((v) => v.cliente_id === c.id), v = vs.find((x) => tocaEl(x, fecha)) || vs[0] || null;
    const pil = a?.piletero_id || v?.piletero_id || c.piletero_id || actor;
    if (a?.piletero_id && !D.perfiles.some((p) => p.id === a.piletero_id)) throw new Error("Ese piletero no existe. Usá la herramienta equipo.");
    const abono = c.tipo === "institucion" && +c.abono > 0;
    const row = { visita_id: v?.id || null, cliente_id: c.id, piletero_id: pil, abono, fecha, valor: plata(c.valor_visita), nota: a?.nota ? String(a.nota).slice(0, 2000) : null, productos: a?.productos ? String(a.productos).slice(0, 1000) : null, tareas: Array.isArray(a?.tareas) && a.tareas.length ? a.tareas.map(String).slice(0, 30) : null };
    return guardar(`Visita de mantenimiento en ${c.nombre} el ${fecha} (${nombreDe(D, pil)})`, { cliente: c.nombre, fecha, piletero: nombreDe(D, pil), valor: abono ? "incluida en el abono" : plata(c.valor_visita), nota: row.nota, productos: row.productos, tareas: row.tareas, programada: !!v }, async () => {
      const r = await sb.from("realizadas").insert(row).select("id").single(); if (r.error) throw new Error(r.error.message); return { id: r.data.id };
    });
  }

  if (nombre === "desmarcar_visita") {
    const cid = prueba ? a?.cliente_id : exigirId(a?.cliente_id, "cliente_id"), fecha = a?.fecha;
    if (!okFecha(fecha)) throw new Error("fecha tiene que ser AAAA-MM-DD");
    const r = D.realizadas.find((x) => x.cliente_id === cid && x.fecha === fecha);
    if (!r) throw new Error("No hay visita registrada ese día para ese cliente.");
    if (r.pago_id) throw new Error("Esa visita ya se rindió a la empresa: corregila desde la app.");
    return guardar(`Desmarcar la visita de ${cliDe(D, cid)?.nombre} del ${fecha}`, { cliente: cliDe(D, cid)?.nombre, fecha, nota_que_se_borra: r.nota }, async () => {
      const x = await sb.from("realizadas").delete().eq("id", r.id).is("pago_id", null); if (x.error) throw new Error(x.error.message);
    });
  }

  if (nombre === "crear_trabajo" || nombre === "editar_trabajo") {
    const viejo = nombre === "editar_trabajo" ? D.trabajos.find((t) => t.id === (prueba ? a?.trabajo_id : exigirId(a?.trabajo_id, "trabajo_id"))) : null;
    if (nombre === "editar_trabajo" && !viejo) throw new Error("No encontré ese trabajo. Usá la herramienta trabajos.");
    if (viejo?.estado === "cancelado") throw new Error("Ese trabajo está cancelado.");
    const tipos = ["limpieza", "pintura", "reparacion", "instalacion", "otro"];
    const base = viejo || {};
    const cid = a?.cliente_id !== undefined ? (a.cliente_id || null) : (base.cliente_id ?? null);
    if (cid && !cliDe(D, cid)) throw new Error("No encontré ese cliente.");
    const f: any = {
      tipo: a?.tipo !== undefined ? (tipos.includes(a.tipo) ? a.tipo : "otro") : (base.tipo || "otro"),
      titulo: a?.titulo !== undefined ? (a.titulo || null) : (base.titulo ?? null),
      cliente_id: cid, nombre: cid ? null : (a?.nombre ?? base.nombre ?? null), direccion: cid ? null : (a?.direccion ?? base.direccion ?? null),
      fecha: a?.fecha ?? base.fecha, hora: a?.hora !== undefined ? (a.hora || null) : (base.hora ?? null),
      dias: Math.round(+(a?.dias ?? base.dias ?? 1)), presupuesto: plata(a?.facturacion ?? base.presupuesto ?? 0),
      notas: a?.notas !== undefined ? (a.notas || null) : (base.notas ?? null),
      responsable_id: a?.responsable_id ?? base.responsable_id ?? actor, resp_pago: plata(a?.pago_responsable ?? base.resp_pago ?? 0),
    };
    const pct = a?.porcentaje_empresa !== undefined ? +a.porcentaje_empresa : (viejo && +viejo.presupuesto ? +viejo.empresa / +viejo.presupuesto * 100 : 20);
    if (!(pct >= 0 && pct <= 100)) throw new Error("porcentaje_empresa tiene que estar entre 0 y 100");
    f.empresa = Math.round(f.presupuesto * pct / 100); f.reparto = "monto";
    const eq = Array.isArray(a?.empleados) ? a.empleados.map((e: any) => ({ id: String(e.id), pago: plata(e.pago) })) : (base.equipo || []);
    for (const e of [...eq, { id: f.responsable_id }]) if (e.id && !D.perfiles.some((p) => p.id === e.id)) throw new Error("Hay una persona que no existe en el equipo. Usá la herramienta equipo para ver los ids.");
    f.equipo = eq; f.piletero_id = eq[0]?.id || null; f.pago = eq.reduce((t: number, e: any) => t + e.pago, 0);
    if (!okFecha(f.fecha)) throw new Error("Falta la fecha de inicio (AAAA-MM-DD)");
    if (!eq.length) throw new Error("Falta al menos un empleado que haga el trabajo (empleados: [{id, pago}])");
    if (!cid && !f.nombre && !f.direccion) throw new Error("Falta el cliente (cliente_id) o el nombre/dirección del lugar");
    if (f.dias < 1 || f.dias > 60) throw new Error("dias tiene que ser de 1 a 60");
    if (f.empresa + f.resp_pago + f.pago > f.presupuesto) throw new Error(`Los pagos (${f.empresa + f.resp_pago + f.pago}) se pasan de la facturación (${f.presupuesto}).`);
    const lugar = cliDe(D, cid)?.nombre || f.nombre || f.direccion;
    const detalle = { trabajo: f.titulo || f.tipo, lugar, fecha: f.fecha, hora: f.hora, dias: f.dias, facturacion: f.presupuesto, empresa: `${f.empresa} (${Math.round(pct * 10) / 10}%)`, responsable: `${nombreDe(D, f.responsable_id)}: ${f.resp_pago}`, empleados: eq.map((e: any) => `${nombreDe(D, e.id)}: ${e.pago}`), materiales: f.presupuesto - f.empresa - f.resp_pago - f.pago, notas: f.notas, estado: viejo?.estado || "programado" };
    if (viejo) return guardar(`Editar el trabajo "${f.titulo || f.tipo}" en ${lugar}`, detalle, async () => { const r = await sb.from("trabajos").update(f).eq("id", viejo.id); if (r.error) throw new Error(r.error.message); });
    return guardar(`Nuevo trabajo "${f.titulo || f.tipo}" en ${lugar} desde el ${f.fecha}`, detalle, async () => {
      const r = await sb.from("trabajos").insert({ ...f, creado_por: actor }).select("id").single(); if (r.error) throw new Error(r.error.message); return { id: r.data.id };
    });
  }

  if (nombre === "estado_trabajo") {
    const t = D.trabajos.find((x) => x.id === (prueba ? a?.trabajo_id : exigirId(a?.trabajo_id, "trabajo_id")));
    if (!t) throw new Error("No encontré ese trabajo.");
    const acc = a?.accion, nom = `"${t.titulo || t.tipo}" (${cliDe(D, t.cliente_id)?.nombre || t.nombre || t.direccion})`;
    let f: any, titulo: string;
    if (acc === "terminar") { if (t.estado !== "programado") throw new Error("El trabajo ya está " + t.estado); f = { estado: "terminado", terminado: new Date().toISOString() }; titulo = `Trabajo ${nom} terminado`; }
    else if (acc === "pagar") { if (t.estado !== "terminado") throw new Error("Solo se paga un trabajo terminado (este está " + t.estado + ")"); f = { estado: "pagado", pagado: new Date().toISOString() }; titulo = `Pagado a los que trabajaron en ${nom}: $${plata(t.resp_pago) + (t.equipo || []).reduce((s: number, e: any) => s + plata(e.pago), 0)}`; }
    else if (acc === "cobrado" || acc === "no_cobrado") { f = { cobrado: acc === "cobrado" }; titulo = `Trabajo ${nom} ${acc === "cobrado" ? "cobrado al cliente" : "marcado como NO cobrado"}`; }
    else if (acc === "cancelar") { if (t.estado !== "programado") throw new Error("Solo se cancela un trabajo programado"); f = { estado: "cancelado" }; titulo = `Trabajo ${nom} cancelado`; }
    else throw new Error("accion tiene que ser terminar, pagar, cobrado, no_cobrado o cancelar");
    return guardar(titulo, { trabajo: nom, estado_actual: t.estado, cambio: f }, async () => { const r = await sb.from("trabajos").update(f).eq("id", t.id); if (r.error) throw new Error(r.error.message); });
  }

  if (nombre === "confirmar_pedido") {
    const p = D.pedidos.find((x) => x.id === (prueba ? a?.pedido_id : exigirId(a?.pedido_id, "pedido_id")));
    if (!p) throw new Error("No encontré ese pedido. Usá la herramienta pedidos.");
    if (p.estado !== "nuevo") throw new Error("Ese pedido ya está " + p.estado + ". La entrega se registra desde la app (para elegir qué sale de Farina y qué del stock).");
    if (a?.entrega && !okFecha(a.entrega)) throw new Error("entrega tiene que ser AAAA-MM-DD");
    if (a?.lleva_id && !D.perfiles.some((x) => x.id === a.lleva_id)) throw new Error("La persona que lo lleva no existe en el equipo.");
    const f: any = { estado: "confirmado", atendido_por: actor, actualizado: new Date().toISOString() };
    if (a?.entrega) f.entrega = a.entrega; if (a?.lleva_id) f.lleva_id = a.lleva_id;
    return guardar(`Pedido de ${cliDe(D, p.cliente_id)?.nombre} confirmado ($${plata(p.total)})`, { cliente: cliDe(D, p.cliente_id)?.nombre, productos: (p.items || []).map((i: any) => `${i.n} × ${i.nombre}`), total: plata(p.total), entrega: a?.entrega || null, lo_lleva: a?.lleva_id ? nombreDe(D, a.lleva_id) : null }, async () => {
      const r = await sb.from("pedidos").update(f).eq("id", p.id).eq("estado", "nuevo"); if (r.error) throw new Error(r.error.message);
    });
  }
  throw new Error("Herramienta desconocida: " + nombre);
}


// ───────────── Escritura 2: ventas, pedidos, abonos y Farina ─────────────
const ESCRIBE2 = new Set(["registrar_venta", "entregar_pedido", "marcar_venta_cobrada", "cobrar_abono", "abono_administracion", "pagar_farina"]);
const mesHoy = () => hoyAR().slice(0, 7);
async function como(usuario: string, accion: string, args: Record<string, unknown>) {
  const r = await sb.rpc("secretario_como", { p_usuario: usuario, p_accion: accion, p_args: args });
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
async function catalogo(prueba: boolean, D: Datos) {
  if (prueba) return D.productos.map((p) => ({ id: p.id, tipo: "producto", nombre: p.nombre, precio: plata(p.precio), stock: +p.stock, _t: "p" }));
  const [p, k] = await Promise.all([sb.from("productos").select("id,nombre,precio,stock"), sb.from("kits").select("id,nombre,precio,items")]);
  return [...(p.data || []).map((x: any) => ({ id: x.id, tipo: "producto", nombre: x.nombre, precio: plata(x.precio), stock: +x.stock, _t: "p" })),
          ...(k.data || []).map((x: any) => ({ id: x.id, tipo: "kit", nombre: x.nombre, precio: plata(x.precio), contiene: (x.items || []).map((i: any) => `${i.n} × ${(p.data || []).find((y: any) => y.id === i.p)?.nombre || "?"}`), _t: "k" }))];
}
const sinT = (l: any[]) => l.map(({ _t, ...x }) => x);

function listaVentas(D: Datos, a: any) {
  const h = hoyAR(), desde = a?.desde || sumarDias(h, -30);
  return D.ventas.filter((v) => !v.anulada && (a?.sin_cobrar ? !v.cobrado : v.fecha >= desde) && (!a?.cliente_id || v.cliente_id === a.cliente_id))
    .sort((x, y) => y.fecha.localeCompare(x.fecha)).slice(0, 150)
    .map((v) => ({ id: v.id, fecha: v.fecha, producto: v.nombre, cantidad: +v.cantidad, total: plata(v.total), cliente: cliDe(D, v.cliente_id)?.nombre || "sin cliente", vendio: nombreDe(D, v.vendedor_id), cobrada: !!v.cobrado, de_farina: / · Farina/.test(v.nombre || "") }));
}
function listaAbonos(D: Datos, a: any) {
  const mes = a?.mes || mesHoy();
  const eds = D.clientes.filter((c) => c.tipo === "institucion" && +c.abono > 0);
  return {
    mes,
    edificios_que_cobra_el_piletero: eds.filter((c) => !c.administracion_id).map((c) => { const x = D.abono_cobros.find((y) => y.cliente_id === c.id && y.mes === mes); return { cliente_id: c.id, edificio: c.nombre, abono: plata(c.abono), productos_habituales: plata(c.abono_prod), piletero: nombreDe(D, c.piletero_id), cobrado: x ? { monto: plata(x.monto), por: nombreDe(D, x.piletero_id), fecha: x.fecha } : null }; }),
    administraciones: D.administraciones.map((x) => { const ed = eds.filter((c) => c.administracion_id === x.id), pg = D.abono_pagos.find((p) => p.administracion_id === x.id && p.mes === mes); return { administracion_id: x.id, administracion: x.nombre, edificios: ed.map((c) => c.nombre), total_del_mes: ed.reduce((t, c) => t + plata(c.abono), 0), pagado: !!pg?.pagado }; }).filter((x) => x.edificios.length),
  };
}
function deudaFarina(D: Datos) {
  const pend = D.farina.filter((f) => !f.anulado && !f.pago_id), por: Record<string, any> = {};
  for (const f of pend) { const k = f.usuario_id; (por[k] ??= { usuario_id: k, persona: nombreDe(D, k), total: 0, retiros: [] }); por[k].total += plata(f.total); por[k].retiros.push({ fecha: f.fecha, cliente: cliDe(D, f.cliente_id)?.nombre, total: plata(f.total) }); }
  return { total: pend.reduce((t, f) => t + plata(f.total), 0), por_persona: Object.values(por) };
}

async function escribir2(nombre: string, a: any, prueba: boolean, actor: string | null) {
  const D = prueba ? datosPrueba() : await datosReales();
  const conf = a?.confirmar === true;
  const yo = actor || "";
  const guardar = async (titulo: string, detalle: unknown, hacer: () => Promise<any>) => {
    if (!conf) return pedirConfirmacion(titulo, detalle);
    if (prueba) { await anotar("(prueba) " + titulo, JSON.stringify(detalle, null, 1), true); return { ok: true, simulado: true, aviso: "MODO PRUEBA: no se guardó nada en la app real.", resumen: titulo }; }
    const r = await hacer();
    await anotar(titulo, JSON.stringify(detalle, null, 1), false);
    return { ok: true, resumen: titulo, ...(r && typeof r === "object" ? r : {}) };
  };
  const persona = (id: any, def: string) => { const u = id || def; if (!D.perfiles.some((p) => p.id === u)) throw new Error("Esa persona no existe en el equipo. Usá la herramienta equipo."); return u; };

  if (nombre === "registrar_venta") {
    const cat = await catalogo(prueba, D), it = cat.find((x) => x.id === a?.item_id);
    if (!it) throw new Error("No encontré ese producto o kit. Usá la herramienta productos.");
    const cant = Math.round(+a?.cantidad || 1); if (cant < 1) throw new Error("cantidad inválida");
    const c = a?.cliente_id ? cliDe(D, a.cliente_id) : null; if (a?.cliente_id && !c) throw new Error("No encontré ese cliente.");
    const vend = persona(a?.vendedor_id, yo), far = a?.de_farina === true, cob = a?.cobrada !== false;
    if (!far && it._t === "p" && it.stock < cant) throw new Error(`Hay ${it.stock} de ${it.nombre} en stock. Si salió de Farina, mandá de_farina: true.`);
    return guardar(`Venta de ${cant} × ${it.nombre}${c ? " a " + c.nombre : ""}${far ? " (de Farina)" : ""}`, { producto: it.nombre, cantidad: cant, precio_aprox: it.precio * cant, cliente: c?.nombre || "sin cliente", vende: nombreDe(D, vend), origen: far ? "Farina (no toca el stock, queda la deuda con Farina)" : "stock", cobrada: cob }, () =>
      como(vend, "vender", { tipo: it._t, item: it.id, cant, cliente: c?.id || "", cobrado: cob, farina: far }));
  }

  if (nombre === "entregar_pedido") {
    const p = D.pedidos.find((x) => x.id === a?.pedido_id);
    if (!p) throw new Error("No encontré ese pedido. Usá la herramienta pedidos.");
    if (["entregado", "cancelado"].includes(p.estado)) throw new Error("El pedido ya está " + p.estado);
    const items = p.items || [];
    let far: number[];
    if (a?.de_farina === "todo" || a?.de_farina === true) far = items.map((i: any) => +i.n);
    else if (Array.isArray(a?.de_farina)) far = items.map((i: any, k: number) => Math.min(Math.max(Math.round(+a.de_farina[k] || 0), 0), +i.n));
    else far = items.map(() => 0);
    const quien = persona(a?.entrega_id, yo), cob = a?.cobrado === true;
    return guardar(`Pedido de ${cliDe(D, p.cliente_id)?.nombre} entregado ($${plata(p.total)})`, { cliente: cliDe(D, p.cliente_id)?.nombre, productos: items.map((i: any, k: number) => `${i.n} × ${i.nombre}: ${far[k] ? (far[k] === +i.n ? "todo de Farina" : `${far[k]} de Farina y ${i.n - far[k]} del stock`) : "del stock"}`), total: plata(p.total), cobrado: cob, registra: nombreDe(D, quien) }, () =>
      como(quien, "entregar_pedido", { pedido: p.id, cobrado: cob, farina: far }));
  }

  if (nombre === "marcar_venta_cobrada") {
    const v = D.ventas.find((x) => x.id === a?.venta_id); if (!v) throw new Error("No encontré esa venta. Usá la herramienta ventas.");
    const cob = a?.cobrada !== false;
    return guardar(`Venta ${v.nombre} a ${cliDe(D, v.cliente_id)?.nombre || "sin cliente"} marcada como ${cob ? "cobrada" : "NO cobrada"}`, { producto: v.nombre, total: plata(v.total), cliente: cliDe(D, v.cliente_id)?.nombre, fecha: v.fecha }, () =>
      como(yo, "cobrar_venta", { venta: v.id, cobrado: cob }));
  }

  if (nombre === "cobrar_abono") {
    const c = cliDe(D, a?.cliente_id); if (!c || !(c.tipo === "institucion" && +c.abono > 0)) throw new Error("Ese cliente no es un edificio con abono. Usá la herramienta abonos.");
    if (c.administracion_id) throw new Error("Ese edificio lo paga su administración: usá abono_administracion.");
    const mes = a?.mes || mesHoy(); if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error("mes tiene que ser AAAA-MM");
    if (D.abono_cobros.some((x) => x.cliente_id === c.id && x.mes === mes)) throw new Error("Ese mes ya está cobrado.");
    const monto = plata(a?.monto ?? c.abono), prod = plata(a?.productos ?? c.abono_prod ?? 0);
    if (!monto) throw new Error("Falta el monto"); if (prod > monto) throw new Error("Los productos no pueden ser más que lo cobrado");
    const pil = persona(a?.piletero_id, c.piletero_id || yo), pilParte = Math.round((monto - prod) * PORC);
    return guardar(`Abono de ${mes} cobrado en ${c.nombre}: $${monto}`, { edificio: c.nombre, mes, total: monto, mano_de_obra: monto - prod, productos: prod, piletero: `${nombreDe(D, pil)}: $${pilParte}`, empresa: monto - pilParte }, async () => {
      const r = await sb.from("abono_cobros").insert({ cliente_id: c.id, mes, monto, prod, piletero_id: pil, fecha: hoyAR() }); if (r.error) throw new Error(r.error.message);
    });
  }

  if (nombre === "abono_administracion") {
    const x = D.administraciones.find((y) => y.id === a?.administracion_id); if (!x) throw new Error("No encontré esa administración. Usá la herramienta abonos.");
    const mes = a?.mes || mesHoy(), pag = a?.pagado !== false;
    const total = D.clientes.filter((c) => c.administracion_id === x.id && c.tipo === "institucion" && +c.abono > 0).reduce((t, c) => t + plata(c.abono), 0);
    return guardar(`Abono de ${mes} de ${x.nombre} ${pag ? "pagado" : "marcado como NO pagado"} ($${total})`, { administracion: x.nombre, mes, total }, async () => {
      const r = pag ? await sb.from("abono_pagos").upsert({ administracion_id: x.id, mes, monto: total, pagado: true, fecha: hoyAR() }, { onConflict: "administracion_id,mes" })
                    : await sb.from("abono_pagos").delete().eq("administracion_id", x.id).eq("mes", mes);
      if (r.error) throw new Error(r.error.message);
    });
  }

  if (nombre === "pagar_farina") {
    const u = persona(a?.usuario_id, yo), d = deudaFarina(D).por_persona.find((x: any) => x.usuario_id === u);
    if (!d) throw new Error(`${nombreDe(D, u)} no tiene nada pendiente con Farina.`);
    return guardar(`${nombreDe(D, u)} le pagó a Farina $${d.total}`, { persona: nombreDe(D, u), total: d.total, retiros: d.retiros }, () =>
      como(yo, "pagar_farina", { usuario: u, nota: a?.nota || "" }));
  }
  throw new Error("Herramienta desconocida: " + nombre);
}


// ───────────── Escritura 3: programar visitas y cargar pedidos ─────────────
const ESCRIBE3 = new Set(["programar_visita", "mover_visita", "crear_pedido"]);
const REP = ["no", "semanal", "quincenal"];
async function escribir3(nombre: string, a: any, prueba: boolean, actor: string | null) {
  const D = prueba ? datosPrueba() : await datosReales();
  const conf = a?.confirmar === true, yo = actor || "";
  const guardar = async (titulo: string, detalle: unknown, hacer: () => Promise<any>) => {
    if (!conf) return pedirConfirmacion(titulo, detalle);
    if (prueba) { await anotar("(prueba) " + titulo, JSON.stringify(detalle, null, 1), true); return { ok: true, simulado: true, aviso: "MODO PRUEBA: no se guardó nada en la app real.", resumen: titulo }; }
    const r = await hacer();
    await anotar(titulo, JSON.stringify(detalle, null, 1), false);
    return { ok: true, resumen: titulo, ...(r && typeof r === "object" ? r : {}) };
  };
  const hora = (h: any) => { if (!h) return null; if (!/^\d{1,2}:\d{2}$/.test(String(h))) throw new Error("hora tiene que ser HH:MM"); return String(h).padStart(5, "0"); };
  const cli = (id: any) => { const c = cliDe(D, id); if (!c) throw new Error("No encontré ese cliente. Usá la herramienta clientes."); return c; };

  if (nombre === "programar_visita") {
    const c = cli(a?.cliente_id), fecha = a?.fecha || hoyAR(), rep = a?.repetir || "no", h = hora(a?.hora);
    if (!okFecha(fecha)) throw new Error("fecha tiene que ser AAAA-MM-DD");
    if (!REP.includes(rep)) throw new Error("repetir tiene que ser no, semanal o quincenal");
    if (a?.piletero_id && !D.perfiles.some((p) => p.id === a.piletero_id)) throw new Error("Ese piletero no existe. Usá la herramienta equipo.");
    const hecha = a?.ya_hecha === true; if (hecha && fecha > hoyAR()) throw new Error("No se puede marcar como hecha una visita futura.");
    const choca = D.visitas.find((v) => v.cliente_id === c.id && tocaEl(v, fecha));
    if (choca) throw new Error(`${c.nombre} ya tiene una visita ${choca.repetir === "no" ? "" : choca.repetir + " "}ese día (${fecha}). Si querés cambiarla usá mover_visita; si ya pasaste, registrar_visita.`);
    const fijas = rep !== "no" ? D.visitas.filter((v) => v.cliente_id === c.id && v.repetir !== "no") : [];
    const pil = a?.piletero_id || null;
    const det = { cliente: c.nombre, fecha, dia: diaSem(fecha), hora: h, repite: rep === "no" ? "solo ese día" : `cada ${rep === "semanal" ? "semana" : "15 días"} (los ${diaSem(fecha)})`, piletero: nombreDe(D, pil || c.piletero_id), ya_hecha: hecha, ojo: fijas.length ? `Este cliente ya tiene ${fijas.length} visita(s) fija(s): ${fijas.map((v) => `${v.repetir} desde ${v.fecha}`).join(", ")}. Esta se suma a esas.` : undefined };
    return guardar(`${hecha ? "Visita hecha" : rep === "no" ? "Visita programada" : "Visitas " + rep + "es programadas"} para ${c.nombre} el ${fecha}`, det, async () => {
      const r = await sb.from("visitas").insert({ cliente_id: c.id, fecha, hora: h, repetir: rep, piletero_id: pil }).select("id").single(); if (r.error) throw new Error(r.error.message);
      if (hecha) { const x = await sb.from("realizadas").insert({ visita_id: r.data.id, cliente_id: c.id, piletero_id: pil || c.piletero_id || yo, abono: c.tipo === "institucion" && +c.abono > 0, fecha, valor: plata(c.valor_visita), nota: a?.nota || null }); if (x.error) throw new Error(x.error.message); }
      return { visita_id: r.data.id };
    });
  }

  if (nombre === "mover_visita") {
    const c = cli(a?.cliente_id), f0 = a?.fecha_actual, f1 = a?.fecha_nueva || null, h = hora(a?.hora), serie = a?.toda_la_serie === true;
    if (!okFecha(f0)) throw new Error("fecha_actual tiene que ser AAAA-MM-DD");
    if (f1 && !okFecha(f1)) throw new Error("fecha_nueva tiene que ser AAAA-MM-DD");
    const v = D.visitas.find((x) => x.cliente_id === c.id && tocaEl(x, f0));
    if (!v) throw new Error(`${c.nombre} no tiene visita programada el ${f0}. Usá ruta_del_dia para ver las del día.`);
    if (D.realizadas.some((r) => r.cliente_id === c.id && r.fecha === f0)) throw new Error("Esa visita ya está confirmada como hecha. Si fue un error, usá desmarcar_visita primero.");
    const sola = v.repetir === "no";
    let titulo: string, hacer: () => Promise<any>;
    if (!f1) {
      if (serie && !sola) { titulo = `Dejar de programar las visitas ${v.repetir}es de ${c.nombre} (desde el ${f0})`; hacer = async () => { const x = await sb.from("visitas").update({ repetir: "no", omitir: [...(v.omitir || []), f0] }).eq("id", v.id); if (x.error) throw new Error(x.error.message); }; }
      else { titulo = `Cancelar la visita de ${c.nombre} del ${f0}`; hacer = async () => { const x = sola ? await sb.from("visitas").delete().eq("id", v.id) : await sb.from("visitas").update({ omitir: [...(v.omitir || []), f0] }).eq("id", v.id); if (x.error) throw new Error(x.error.message); }; }
    } else if (sola || serie) {
      titulo = sola ? `Pasar la visita de ${c.nombre} del ${f0} al ${f1}` : `Cambiar las visitas ${v.repetir}es de ${c.nombre}: desde ahora los ${diaSem(f1)} (${f1})`;
      hacer = async () => { const x = await sb.from("visitas").update({ fecha: f1, hora: h ?? v.hora ?? null }).eq("id", v.id); if (x.error) throw new Error(x.error.message); };
    } else {
      titulo = `Pasar solo la visita de ${c.nombre} del ${f0} al ${f1} (las demás siguen igual)`;
      hacer = async () => { const x = await sb.from("visitas").update({ omitir: [...(v.omitir || []), f0] }).eq("id", v.id); if (x.error) throw new Error(x.error.message); const y = await sb.from("visitas").insert({ cliente_id: c.id, fecha: f1, hora: h ?? v.hora ?? null, repetir: "no", piletero_id: v.piletero_id || null }); if (y.error) throw new Error(y.error.message); };
    }
    return guardar(titulo, { cliente: c.nombre, visita: sola ? "suelta" : v.repetir, de: f0, a: f1 || "se cancela", hora: h }, hacer);
  }

  if (nombre === "crear_pedido") {
    const c = cli(a?.cliente_id);
    if (!Array.isArray(a?.productos) || !a.productos.length) throw new Error("Faltan los productos: [{item_id, cantidad}]. Buscalos con la herramienta productos.");
    const cat = await catalogo(prueba, D);
    const items = a.productos.map((p: any) => { const it = cat.find((x) => x.id === p.item_id); if (!it) throw new Error("No encontré un producto o kit (" + p.item_id + "). Usá la herramienta productos."); const n = Math.round(+p.cantidad || 1); if (n < 1 || n > 200) throw new Error("Cantidad inválida"); return { it, n }; });
    const pago = ["cuenta", "transferencia", "efectivo"].includes(a?.pago) ? a.pago : "cuenta";
    if (a?.entrega && !okFecha(a.entrega)) throw new Error("entrega tiene que ser AAAA-MM-DD");
    if (a?.lleva_id && !D.perfiles.some((p) => p.id === a.lleva_id)) throw new Error("La persona que lo lleva no existe en el equipo.");
    const tot = items.reduce((t: number, x: any) => t + x.it.precio * x.n, 0);
    return guardar(`Nuevo pedido para ${c.nombre} (~$${tot})`, { cliente: c.nombre, productos: items.map((x: any) => `${x.n} × ${x.it.nombre} ($${x.it.precio} c/u)`), total_aprox: tot, pago, entrega: a?.entrega || "sin fecha", lo_lleva: a?.lleva_id ? nombreDe(D, a.lleva_id) : "todavía no se sabe", nota: a?.nota || null, aviso: "El stock se descuenta recién cuando se entrega." }, () =>
      como(yo, "crear_pedido", { cliente: c.id, items: items.map((x: any) => ({ t: x.it._t, id: x.it.id, n: x.n })), pago, entrega: a?.entrega || "", lleva: a?.lleva_id || "", coord: a?.nota || "" }));
  }
  throw new Error("Herramienta desconocida: " + nombre);
}



// ───────────── Facturación (escritura) ─────────────
const ESCRIBE4 = new Set(["registrar_factura", "datos_facturacion", "borrador_whatsapp"]);
async function escribir4(nombre: string, a: any, prueba: boolean, actor: string | null) {
  const conf = a?.confirmar === true;
  const guardar = async (titulo: string, detalle: unknown, hacer: () => Promise<any>) => {
    if (!conf) return pedirConfirmacion(titulo, detalle);
    if (prueba) { await anotar("(prueba) " + titulo, JSON.stringify(detalle, null, 1), true); return { ok: true, simulado: true, aviso: "MODO PRUEBA: no se guardó nada en la app real.", resumen: titulo }; }
    const r = await hacer();
    await anotar(titulo, JSON.stringify(detalle, null, 1), false);
    return { ok: true, resumen: titulo, ...(r && typeof r === "object" ? r : {}) };
  };
  const okMail = (e: any) => !e || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e));
  const uno = async (t: string, id: any, cols: string) => { if (!id) return null; if (prueba) return { id, nombre: "(prueba) " + id }; const r = await sb.from(t).select(cols).eq("id", id).maybeSingle(); if (r.error) throw new Error(r.error.message); if (!r.data) throw new Error("No encontré " + (t === "clientes" ? "ese cliente" : t === "trabajos" ? "ese trabajo" : "esa administración")); return r.data as any; };

  if (nombre === "registrar_factura") {
    const est = ["enviada", "pendiente", "pagada", "anulada"].includes(a?.estado) ? a.estado : "enviada";
    if (!a?.concepto) throw new Error("Falta el concepto (por ejemplo 'Mantenimiento de piscina noviembre 2026')");
    if (a?.mes && !/^\d{4}-\d{2}$/.test(a.mes)) throw new Error("mes tiene que ser AAAA-MM");
    if (!okMail(a?.email)) throw new Error("El email no es válido");
    const adm = await uno("administraciones", a?.administracion_id, "id,nombre"), cli = await uno("clientes", a?.cliente_id, "id,nombre,administracion_id"), tr = await uno("trabajos", a?.trabajo_id, "id,titulo,tipo");
    if (!adm && !cli) throw new Error("Falta a quién es la factura: administracion_id o cliente_id");
    const admDe = adm || (cli?.administracion_id ? await uno("administraciones", cli.administracion_id, "id,nombre") : null);
    const numero = a?.numero ? String(a.numero).slice(0, 40) : null;
    if (numero && !prueba) { const d = await sb.from("facturas").select("id,estado").eq("numero", numero).maybeSingle(); if (d.data && est === "enviada" && d.data.estado !== "pendiente") throw new Error(`La factura ${numero} ya está registrada (${d.data.estado}). Para cambiar su estado mandá estado: pagada o anulada.`);
      if (d.data) return guardar(`Factura ${numero} marcada como ${est}`, { numero, estado: est }, async () => { const r = await sb.from("facturas").update({ estado: est, ...(est === "enviada" ? { enviada: new Date().toISOString() } : {}) }).eq("id", d.data.id); if (r.error) throw new Error(r.error.message); }); }
    const row = { mes: a?.mes || null, administracion_id: adm?.id || cli?.administracion_id || null, cliente_id: cli?.id || null, trabajo_id: tr?.id || null, concepto: String(a.concepto).slice(0, 300), numero, monto: plata(a?.monto), email: a?.email || null, estado: est, enviada: est === "enviada" ? new Date().toISOString() : null, gmail_id: a?.gmail_id ? String(a.gmail_id).slice(0, 100) : null, creado_por: actor };
    return guardar(`Factura ${numero || ""} ${est} a ${admDe?.nombre || cli?.nombre}: $${row.monto}`, { para: admDe?.nombre || cli?.nombre, edificio: cli?.nombre, trabajo: tr ? tr.titulo || tr.tipo : null, concepto: row.concepto, numero, monto: row.monto, mes: row.mes, email: row.email, estado: est }, async () => {
      const r = await sb.from("facturas").insert(row).select("id").single(); if (r.error) throw new Error(r.error.message); return { factura_id: r.data.id };
    });
  }

  if (nombre === "borrador_whatsapp") return borradorWhatsapp(a, prueba);
  if (nombre === "datos_facturacion") {
    if (!okMail(a?.email)) throw new Error("El email no es válido");
    if (a?.cuit && !/^\d{11}$/.test(String(a.cuit).replace(/\D/g, ""))) throw new Error("El CUIT tiene que tener 11 números");
    const cuit = a?.cuit ? String(a.cuit).replace(/\D/g, "") : undefined;
    if (a?.administracion_id) { const x = await uno("administraciones", a.administracion_id, "id,nombre,email,cuit,telefono,contacto"); const f: any = {}; if (a.email !== undefined) f.email = a.email || null; if (cuit) f.cuit = cuit; if (a.whatsapp) f.telefono = String(a.whatsapp).replace(/\D/g, ""); if (a.contacto) f.contacto = String(a.contacto).slice(0, 100);
      return guardar(`Datos de facturación de ${x.nombre}`, { antes: { email: x.email, cuit: x.cuit, whatsapp: x.telefono, contacto: x.contacto }, ahora: f }, async () => { const r = await sb.from("administraciones").update(f).eq("id", x.id); if (r.error) throw new Error(r.error.message); }); }
    if (a?.cliente_id) { const x = await uno("clientes", a.cliente_id, "id,nombre,email_factura,cuit,contacto_tel,contacto"); const f: any = {}; if (a.email !== undefined) f.email_factura = a.email || null; if (cuit) f.cuit = cuit; if (a.whatsapp) f.contacto_tel = String(a.whatsapp).replace(/\D/g, ""); if (a.contacto) f.contacto = String(a.contacto).slice(0, 100);
      return guardar(`Datos de facturación de ${x.nombre}`, { antes: { email: x.email_factura, cuit: x.cuit, whatsapp: x.contacto_tel, contacto: x.contacto }, ahora: f }, async () => { const r = await sb.from("clientes").update(f).eq("id", x.id); if (r.error) throw new Error(r.error.message); }); }
    throw new Error("Falta administracion_id o cliente_id");
  }
  throw new Error("Herramienta desconocida: " + nombre);
}


// ───────────── Borradores de WhatsApp (no envía nada: Nico aprueba en la app) ─────────────
async function borradorWhatsapp(a: any, prueba: boolean) {
  if (!a?.texto) throw new Error("Falta el texto del mensaje");
  let tel: string | null = a?.telefono ? String(a.telefono) : null, para: string | null = a?.para_nombre || null, cid: string | null = null, aid: string | null = null;
  if (!prueba && a?.administracion_id) { const r = await sb.from("administraciones").select("id,nombre,contacto,telefono").eq("id", a.administracion_id).maybeSingle(); if (!r.data) throw new Error("No encontré esa administración"); aid = r.data.id; tel = tel || r.data.telefono; para = para || [r.data.contacto, r.data.nombre].filter(Boolean).join(" · "); }
  if (!prueba && a?.cliente_id) { const r = await sb.from("clientes").select("id,nombre,contacto,contacto_tel,telefono").eq("id", a.cliente_id).maybeSingle(); if (!r.data) throw new Error("No encontré ese cliente"); cid = r.data.id; tel = tel || r.data.contacto_tel || r.data.telefono; para = para || [r.data.contacto, r.data.nombre].filter(Boolean).join(" · "); }
  tel = tel ? tel.replace(/\D/g, "") : null;
  let texto = String(a.texto).slice(0, 6000), archivo: string | null = null, nombreArch: string | null = null;
  if (a?.archivo_base64) {
    nombreArch = String(a?.archivo_nombre || "documento.pdf").replace(/[^\w.\- ]/g, "_").slice(0, 80);
    const tipo = /\.png$/i.test(nombreArch) ? "image/png" : /\.jpe?g$/i.test(nombreArch) ? "image/jpeg" : "application/pdf";
    let bytes: Uint8Array; try { bytes = Uint8Array.from(atob(String(a.archivo_base64).replace(/\s/g, "")), (c) => c.charCodeAt(0)); } catch { throw new Error("archivo_base64 no es base64 válido"); }
    if (bytes.length > 10 * 1024 * 1024) throw new Error("El archivo pasa de 10 MB");
    if (!prueba) {
      archivo = `secretario/${crypto.randomUUID()}/${nombreArch}`;
      const up = await sb.storage.from("documentos").upload(archivo, bytes, { contentType: tipo }); if (up.error) throw new Error(up.error.message);
      const s = await sb.storage.from("documentos").createSignedUrl(archivo, 90 * 864e2); if (s.error) throw new Error(s.error.message);
      texto += `\n\n${nombreArch}: ${s.data.signedUrl}`;
    }
  }
  if (prueba) { await anotar("(prueba) Borrador de WhatsApp para " + (para || tel || "?"), texto, true); return { ok: true, simulado: true, aviso: "MODO PRUEBA: no se guardó nada real." }; }
  const r = await sb.from("secretario_mensajes").insert({ titulo: String(a?.titulo || "WhatsApp para " + (para || tel || "sin destinatario")).slice(0, 200), texto, tipo: "borrador", canal: "whatsapp", agente: "Asistente por voz", cliente_id: cid, administracion_id: aid, telefono: tel, para_nombre: para, archivo, archivo_nombre: nombreArch, prueba: false }).select("id").single();
  if (r.error) throw new Error(r.error.message);
  return { ok: true, id: r.data.id, para, tiene_telefono: !!tel, adjunto: nombreArch, aviso: tel ? "Quedó en Tu Secretario: Nico lo aprueba y se abre WhatsApp con el mensaje listo." : "Quedó en Tu Secretario, pero no hay número cargado: pedile a Nico el WhatsApp del contacto (datos_facturacion con whatsapp)." };
}

// ───────────── Entrada (solo desde la función secretario) ─────────────
Deno.serve(async (req) => {
  if (req.method !== "POST" || req.headers.get("x-secretario") !== Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return new Response("No encontrado", { status: 404 });
  const { nombre, a, prueba, actor } = await req.json();
  try {
    const r = ESCRIBE.has(nombre) ? await escribir(nombre, a, !!prueba, actor) : ESCRIBE2.has(nombre) ? await escribir2(nombre, a, !!prueba, actor) : ESCRIBE3.has(nombre) ? await escribir3(nombre, a, !!prueba, actor) : ESCRIBE4.has(nombre) ? await escribir4(nombre, a, !!prueba, actor) : null;
    if (r === null) throw new Error("Herramienta desconocida: " + nombre);
    return new Response(JSON.stringify({ ok: r }), { headers: { "content-type": "application/json" } });
  } catch (e: any) { return new Response(JSON.stringify({ error: e.message }), { headers: { "content-type": "application/json" } }); }
});
