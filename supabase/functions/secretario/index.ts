// Conector MCP de "Tu Secretario" (José Carrizo e Hijos).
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
    q("ventas", "id,fecha,tipo,nombre,cantidad,total,vendedor_id,cliente_id,items,anulada,cobrado,cobrado_fecha", (r) => r.gte("fecha", desde)),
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

// ───────────── Cálculos ─────────────
const nombreDe = (D: Datos, id?: string | null) => (D.perfiles.find((p) => p.id === id)?.nombre) || "Sin asignar";
const cliDe = (D: Datos, id?: string | null) => D.clientes.find((c) => c.id === id);
const responsable = (D: Datos, v: any) => v.piletero_id || cliDe(D, v.cliente_id)?.piletero_id;
function tocaEl(v: any, k: string) {
  if ((v.omitir || []).includes(k)) return false;
  const n = entre(v.fecha, k);
  return v.repetir === "semanal" ? n >= 0 && n % 7 === 0 : v.repetir === "quincenal" ? n >= 0 && n % 14 === 0 : n === 0;
}
const periodo = (a: any) => { const h = hoyAR(); return { desde: a?.desde || h.slice(0, 8) + "01", hasta: a?.hasta || h }; };
const en = (f: string, p: { desde: string; hasta: string }) => !!f && f.slice(0, 10) >= p.desde && f.slice(0, 10) <= p.hasta;
const ultimaVisita = (D: Datos, cid: string) => D.realizadas.filter((r) => r.cliente_id === cid).reduce((m, r) => (r.fecha > m ? r.fecha : m), "");

function metricas(D: Datos, a: any) {
  const p = periodo(a);
  const rs = D.realizadas.filter((r) => en(r.fecha, p)), vs = D.ventas.filter((v) => !v.anulada && en(v.fecha, p));
  const ts = D.trabajos.filter((t) => en(t.fecha, p) && t.estado !== "cancelado");
  const meses = new Set<string>(); for (let k = p.desde; k <= p.hasta; k = sumarDias(k, 1)) meses.add(k.slice(0, 7));
  const abAdm = D.abono_pagos.filter((x) => x.pagado && meses.has(x.mes)), abPil = D.abono_cobros.filter((x) => meses.has(x.mes));
  const porPil: Record<string, any> = {};
  for (const r of rs) { const n = nombreDe(D, r.piletero_id); porPil[n] ??= { visitas: 0, facturado_visitas: 0 }; porPil[n].visitas++; porPil[n].facturado_visitas += plata(r.valor); }
  const porSemana: Record<string, number> = {};
  for (const r of rs) { const l = sumarDias(r.fecha, -((new Date(r.fecha + "T12:00:00Z").getUTCDay() + 6) % 7)); porSemana["semana del " + l] = (porSemana["semana del " + l] || 0) + 1; }
  const fact: Record<string, number> = {};
  for (const r of rs) fact[r.cliente_id] = (fact[r.cliente_id] || 0) + plata(r.valor);
  for (const v of vs) if (v.cliente_id) fact[v.cliente_id] = (fact[v.cliente_id] || 0) + plata(v.total);
  for (const x of abPil) fact[x.cliente_id] = (fact[x.cliente_id] || 0) + plata(x.monto);
  for (const x of abAdm) { const eds = D.clientes.filter((c) => c.administracion_id === x.administracion_id && +c.abono > 0); for (const c of eds) fact[c.id] = (fact[c.id] || 0) + plata(c.abono); }
  const consumo: Record<string, number> = {};
  for (const v of vs) consumo[v.nombre.replace(/ · Farina$/, "").replace(/ \(.*\)$/, "")] = (consumo[v.nombre.replace(/ · Farina$/, "").replace(/ \(.*\)$/, "")] || 0) + (+v.cantidad || 0);
  for (const f of D.farina.filter((x) => !x.anulado && en(x.fecha, p) && !x.venta_id)) for (const i of f.items || []) consumo[i.nombre + " (de Farina, sin venta)"] = (consumo[i.nombre + " (de Farina, sin venta)"] || 0) + (+i.n || 0);
  const nuevos = D.clientes.filter((c) => en(c.creado, p));
  const fv = rs.reduce((t, r) => t + plata(r.valor), 0), fs = vs.reduce((t, v) => t + plata(v.total), 0), ft = ts.reduce((t, x) => t + plata(x.presupuesto), 0), fa = abAdm.reduce((t, x) => t + plata(x.monto), 0) + abPil.reduce((t, x) => t + plata(x.monto), 0);
  return {
    periodo: p,
    visitas_realizadas: { total: rs.length, por_piletero: porPil, por_semana: porSemana },
    facturacion: { visitas: fv, productos_vendidos: fs, trabajos: ft, abonos_de_edificios: fa, total: fv + fs + ft + fa, para_la_empresa_aprox: plata(fv * (1 - PORC) + ts.reduce((t, x) => t + plata(x.empresa), 0)), nota: "Las ventas de productos se cuentan a precio de venta. 'para_la_empresa_aprox' es el 30% de las visitas + la parte de la empresa en trabajos (sin productos ni abonos)." },
    cobros_pendientes: { ventas_sin_cobrar: vs.filter((v) => !v.cobrado).reduce((t, v) => t + plata(v.total), 0), trabajos_sin_cobrar: D.trabajos.filter((t) => t.estado === "terminado" && !t.cobrado).reduce((t, x) => t + plata(x.presupuesto), 0) },
    clientes: { total: D.clientes.length, particulares: D.clientes.filter((c) => c.tipo !== "institucion").length, edificios_e_instituciones: D.clientes.filter((c) => c.tipo === "institucion").length, usan_la_app: D.clientes.filter((c) => c.usuario_id).length, nuevos_en_el_periodo: nuevos.map((c) => c.nombre), bajas: "No disponible: la app todavía no registra bajas (los clientes se borran)." },
    clientes_que_mas_facturan: Object.entries(fact).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, m]) => ({ cliente: cliDe(D, id)?.nombre || "?", facturado: m })),
    consumo_de_productos: consumo,
    zonas: "No disponible: los clientes no tienen zona o barrio cargado (solo dirección).",
    objetivos_del_mes: D.perfiles.filter((x) => x.activo && (x.obj_visitas || x.obj_monto)).map((x) => ({ piletero: x.nombre, objetivo_visitas: x.obj_visitas, objetivo_monto: x.obj_monto })),
  };
}

function rutaDelDia(D: Datos, a: any) {
  const k = a?.fecha || hoyAR();
  const hechas = new Set(D.realizadas.filter((r) => r.fecha === k).map((r) => r.cliente_id));
  const vis = D.visitas.filter((v) => cliDe(D, v.cliente_id) && tocaEl(v, k)).map((v) => { const c = cliDe(D, v.cliente_id); return { piletero: nombreDe(D, responsable(D, v)), hora: v.hora ? String(v.hora).slice(0, 5) : null, cliente_id: c.id, cliente: c.nombre, direccion: c.direccion, tipo: c.tipo === "institucion" ? "edificio/institución" : "particular", ya_hecha: hechas.has(c.id), ultima_visita: ultimaVisita(D, c.id) || null }; })
    .sort((x, y) => (x.piletero + (x.hora || "99")).localeCompare(y.piletero + (y.hora || "99")));
  const trab = D.trabajos.filter((t) => t.estado === "programado" && t.fecha <= k && sumarDias(t.fecha, Math.max(1, +t.dias || 1) - 1) >= k).map((t) => ({ trabajo: t.titulo || t.tipo, cliente: cliDe(D, t.cliente_id)?.nombre || t.nombre, direccion: cliDe(D, t.cliente_id)?.direccion || t.direccion, hora: t.hora, responsable: nombreDe(D, t.responsable_id), dias: t.dias }));
  const porPil: Record<string, any[]> = {}; for (const v of vis) (porPil[v.piletero] ??= []).push(v);
  return { fecha: k, dia: diaSem(k), total_visitas: vis.length, hechas: vis.filter((v) => v.ya_hecha).length, por_piletero: porPil, trabajos: trab };
}

function agenda(D: Datos, a: any) {
  const h = hoyAR(), atras = Math.min(+a?.dias_atras || 7, 31), adel = Math.min(+a?.dias_adelante || 7, 31);
  const hecho = D.realizadas.filter((r) => r.fecha >= sumarDias(h, -atras) && r.fecha < h);
  const ventas = D.ventas.filter((v) => !v.anulada && v.fecha >= sumarDias(h, -atras) && v.fecha < h);
  const viene: any[] = [];
  for (let i = 0; i <= adel; i++) { const k = sumarDias(h, i), r = rutaDelDia(D, { fecha: k }); viene.push({ fecha: k, dia: diaSem(k), visitas: r.total_visitas, por_piletero: Object.fromEntries(Object.entries(r.por_piletero).map(([p, l]) => [p, l.length])), trabajos: r.trabajos.map((t) => t.trabajo + " · " + t.cliente) }); }
  return {
    lo_que_se_hizo: { desde: sumarDias(h, -atras), hasta: sumarDias(h, -1), visitas: hecho.length, por_piletero: hecho.reduce((m: any, r) => { const n = nombreDe(D, r.piletero_id); m[n] = (m[n] || 0) + 1; return m; }, {}), notas_de_visitas: hecho.filter((r) => r.nota).map((r) => ({ fecha: r.fecha, cliente: cliDe(D, r.cliente_id)?.nombre, nota: r.nota })), productos_vendidos: ventas.length, monto_vendido: ventas.reduce((t, v) => t + plata(v.total), 0), trabajos_terminados: D.trabajos.filter((t) => t.estado === "terminado" && t.fecha >= sumarDias(h, -atras)).map((t) => t.titulo || t.tipo) },
    lo_que_viene: viene,
  };
}

function alertas(D: Datos, a: any) {
  const h = hoyAR(), dias = Math.max(+a?.dias_sin_visita || 14, 3);
  const conVisita = new Set(D.visitas.filter((v) => v.repetir !== "no" || v.fecha >= h).map((v) => v.cliente_id));
  const sinVisita = D.clientes.map((c) => ({ c, u: ultimaVisita(D, c.id) })).filter(({ c, u }) => conVisita.has(c.id) && (!u ? entre(String(c.creado).slice(0, 10), h) > dias : entre(u, h) > dias))
    .map(({ c, u }) => ({ cliente_id: c.id, cliente: c.nombre, piletero: nombreDe(D, c.piletero_id), ultima_visita: u || "nunca", dias: u ? entre(u, h) : null }));
  const sinProgramar = D.clientes.filter((c) => !conVisita.has(c.id)).map((c) => ({ cliente: c.nombre, ultima_visita: ultimaVisita(D, c.id) || "nunca" }));
  const ventasViejas = D.ventas.filter((v) => !v.anulada && !v.cobrado && entre(v.fecha, h) > 15).map((v) => ({ cliente: cliDe(D, v.cliente_id)?.nombre || "sin cliente", producto: v.nombre, monto: plata(v.total), dias: entre(v.fecha, h), vendio: nombreDe(D, v.vendedor_id) }));
  const mes = h.slice(0, 7);
  const abonos = +h.slice(8) >= 10 ? D.administraciones.filter((x) => D.clientes.some((c) => c.administracion_id === x.id && +c.abono > 0) && !D.abono_pagos.some((p) => p.administracion_id === x.id && p.mes === mes && p.pagado)).map((x) => ({ administracion: x.nombre, mes })) : [];
  const edSinAdm = +h.slice(8) >= 10 ? D.clientes.filter((c) => +c.abono > 0 && !c.administracion_id && !D.abono_cobros.some((x) => x.cliente_id === c.id && x.mes === mes)).map((c) => ({ edificio: c.nombre, piletero: nombreDe(D, c.piletero_id), mes })) : [];
  return {
    hoy: h,
    clientes_sin_visita: { criterio: `más de ${dias} días sin visita realizada, teniendo visitas programadas`, lista: sinVisita },
    clientes_sin_visitas_programadas: sinProgramar,
    stock_por_reponer: D.productos.filter((p) => +p.stock_min > 0 && +p.stock <= +p.stock_min).map((p) => ({ producto: p.nombre, stock: +p.stock, minimo: +p.stock_min })),
    ventas_sin_cobrar_mas_de_15_dias: ventasViejas,
    trabajos_terminados_sin_cobrar: D.trabajos.filter((t) => t.estado === "terminado" && !t.cobrado).map((t) => ({ trabajo: t.titulo || t.tipo, cliente: cliDe(D, t.cliente_id)?.nombre || t.nombre, monto: plata(t.presupuesto) })),
    administraciones_sin_pagar_el_abono_del_mes: abonos,
    edificios_sin_abono_cobrado_del_mes: edSinAdm,
    pedidos_sin_confirmar: D.pedidos.filter((p) => p.estado === "nuevo").map((p) => ({ cliente: cliDe(D, p.cliente_id)?.nombre, total: plata(p.total), hace_dias: entre(String(p.creado).slice(0, 10), h) })),
    deuda_con_farina: D.farina.filter((f) => !f.anulado && !f.pago_id).reduce((t, f) => t + plata(f.total), 0),
    lecturas_de_quimicos: "No disponible: la app todavía no registra pH ni cloro en las visitas.",
  };
}

function clientes(D: Datos, a: any) {
  const b = String(a?.buscar || "").toLowerCase(), h = hoyAR();
  return D.clientes.filter((c) => (!b || (c.nombre + " " + c.direccion).toLowerCase().includes(b)) && (!a?.tipo || (a.tipo === "institucion") === (c.tipo === "institucion")))
    .map((c) => { const u = ultimaVisita(D, c.id); return { id: c.id, nombre: c.nombre, direccion: c.direccion, tipo: c.tipo === "institucion" ? "edificio/institución" : "particular", piletero: nombreDe(D, c.piletero_id), frecuencia: c.frecuencia, dia: c.dia, valor_visita: c.tipo === "institucion" ? null : plata(c.valor_visita), abono_mensual: +c.abono > 0 ? plata(c.abono) : null, administracion: D.administraciones.find((x) => x.id === c.administracion_id)?.nombre || null, cliente_desde: String(c.creado).slice(0, 10), ultima_visita: u || null, dias_desde_ultima: u ? entre(u, h) : null, visitas_ultimos_90_dias: D.realizadas.filter((r) => r.cliente_id === c.id && entre(r.fecha, h) <= 90).length, usa_la_app: !!c.usuario_id }; })
    .sort((x, y) => x.nombre.localeCompare(y.nombre)).slice(0, 300);
}

function visitasRealizadas(D: Datos, a: any) {
  const p = periodo(a ?? {});
  if (!a?.desde) p.desde = sumarDias(hoyAR(), -14);
  return D.realizadas.filter((r) => en(r.fecha, p) && (!a?.cliente_id || r.cliente_id === a.cliente_id)).sort((x, y) => y.fecha.localeCompare(x.fecha)).slice(0, 400)
    .map((r) => ({ fecha: r.fecha, cliente_id: r.cliente_id, cliente: cliDe(D, r.cliente_id)?.nombre, piletero: nombreDe(D, r.piletero_id), valor: r.abono ? "incluida en el abono" : plata(r.valor), tareas: r.tareas || [], productos: r.productos, nota: r.nota }));
}

function pagosYCobros(D: Datos, a: any) {
  const p = periodo(a), h = hoyAR();
  return {
    periodo: p,
    ventas_sin_cobrar: D.ventas.filter((v) => !v.anulada && !v.cobrado).map((v) => ({ fecha: v.fecha, cliente: cliDe(D, v.cliente_id)?.nombre || "sin cliente", producto: v.nombre, monto: plata(v.total), dias: entre(v.fecha, h) })),
    ventas_cobradas_en_el_periodo: D.ventas.filter((v) => !v.anulada && v.cobrado && en(v.cobrado_fecha || v.fecha, p)).reduce((t, v) => t + plata(v.total), 0),
    pagos_de_pileteros_a_la_empresa: D.pagos.filter((x) => en(x.fecha, p)).map((x) => ({ fecha: x.fecha, piletero: nombreDe(D, x.piletero_id), monto: plata(x.monto), visitas: x.visitas })),
    abonos_de_administraciones: D.abono_pagos.filter((x) => x.mes >= p.desde.slice(0, 7) && x.mes <= p.hasta.slice(0, 7)).map((x) => ({ administracion: D.administraciones.find((y) => y.id === x.administracion_id)?.nombre, mes: x.mes, monto: plata(x.monto), pagado: x.pagado })),
    abonos_cobrados_por_pileteros: D.abono_cobros.filter((x) => x.mes >= p.desde.slice(0, 7) && x.mes <= p.hasta.slice(0, 7)).map((x) => ({ edificio: cliDe(D, x.cliente_id)?.nombre, mes: x.mes, monto: plata(x.monto), piletero: nombreDe(D, x.piletero_id) })),
    trabajos: D.trabajos.filter((t) => en(t.fecha, p)).map((t) => ({ trabajo: t.titulo || t.tipo, cliente: cliDe(D, t.cliente_id)?.nombre || t.nombre, estado: t.estado, presupuesto: plata(t.presupuesto), cobrado: !!t.cobrado })),
    nota: "Los pagos de clientes particulares por cada visita no se registran en la app (se le pagan al piletero).",
  };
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

// ───────────── Herramientas MCP ─────────────
const fechaProp = { type: "string", description: "Fecha AAAA-MM-DD" };
const TOOLS = [
  { name: "metricas", description: "Métricas de un período (por defecto, el mes en curso): visitas realizadas por piletero y por semana, facturación (visitas, productos, trabajos, abonos), cobros pendientes, clientes nuevos, clientes que más facturan, consumo de productos y objetivos.", inputSchema: { type: "object", properties: { desde: fechaProp, hasta: fechaProp } } },
  { name: "ruta_del_dia", description: "Visitas programadas y trabajos de un día (por defecto hoy), agrupados por piletero, con dirección, hora y si ya se hicieron.", inputSchema: { type: "object", properties: { fecha: fechaProp } } },
  { name: "agenda", description: "Parte semanal: lo que se hizo en los últimos días (visitas, notas, ventas, trabajos terminados) y lo que viene día por día.", inputSchema: { type: "object", properties: { dias_atras: { type: "integer", default: 7 }, dias_adelante: { type: "integer", default: 7 } } } },
  { name: "alertas", description: "Alertas: clientes sin visita hace X días, clientes sin visitas programadas, stock por reponer, ventas y trabajos sin cobrar, abonos del mes sin pagar, pedidos sin confirmar y deuda con Farina.", inputSchema: { type: "object", properties: { dias_sin_visita: { type: "integer", default: 14 } } } },
  { name: "clientes", description: "Lista de clientes (sin teléfonos ni datos de contacto): tipo, piletero, frecuencia, valor o abono, última visita y uso de la app. Se puede filtrar por texto o por tipo.", inputSchema: { type: "object", properties: { buscar: { type: "string" }, tipo: { type: "string", enum: ["particular", "institucion"] } } } },
  { name: "visitas_realizadas", description: "Visitas realizadas en un período (por defecto, los últimos 14 días), con tareas del checklist, productos usados y notas. Se puede filtrar por cliente_id.", inputSchema: { type: "object", properties: { desde: fechaProp, hasta: fechaProp, cliente_id: { type: "string" } } } },
  { name: "pagos_y_cobros", description: "Ventas sin cobrar, cobros del período, pagos de los pileteros a la empresa, abonos de edificios y trabajos.", inputSchema: { type: "object", properties: { desde: fechaProp, hasta: fechaProp } } },
  { name: "mensajes_recientes", description: "Lo que ya se dejó en Tu Secretario en los últimos días (para no repetir avisos).", inputSchema: { type: "object", properties: { dias: { type: "integer", default: 7 } } } },
  { name: "dejar_mensaje", description: "Deja un mensaje en la sección 'Tu Secretario' de la app. tipo: reporte, alerta, sugerencia o borrador. Los borradores dirigidos a un cliente llevan cliente_id y canal; nunca se envían solos: Nico los aprueba desde la app.", inputSchema: { type: "object", required: ["titulo", "texto", "tipo"], properties: { titulo: { type: "string", maxLength: 200 }, texto: { type: "string", maxLength: 8000 }, tipo: { type: "string", enum: ["reporte", "alerta", "sugerencia", "borrador"] }, agente: { type: "string", description: "Nombre del agente, ej. 'Parte diario'" }, cliente_id: { type: "string" }, canal: { type: "string", enum: ["whatsapp", "mail"] } } } },  { name: "equipo", description: "Personas del equipo (pileteros y coordinadores) con su id, para asignar visitas y trabajos.", inputSchema: { type: "object", properties: {} } },
  { name: "trabajos", description: "Trabajos (limpiezas, pinturas, reparaciones, instalaciones) con su id, estado, montos y quién lo hace. Por defecto, de 30 días atrás a 60 adelante.", inputSchema: { type: "object", properties: { desde: fechaProp, hasta: fechaProp, estado: { type: "string", enum: ["programado", "terminado", "pagado", "cancelado"] } } } },
  { name: "pedidos", description: "Pedidos de productos con su id (por defecto los nuevos y confirmados).", inputSchema: { type: "object", properties: { estado: { type: "string", enum: ["nuevo", "confirmado", "entregado", "cancelado"] } } } },
  { name: "registrar_visita", description: "ESCRIBE. Registra una visita de mantenimiento hecha (la marca como realizada). Sin confirmar=true solo devuelve la vista previa. Buscá el cliente_id con la herramienta clientes.", inputSchema: { type: "object", required: ["cliente_id"], properties: { cliente_id: { type: "string" }, fecha: { type: "string", description: "AAAA-MM-DD, por defecto hoy" }, piletero_id: { type: "string", description: "Por defecto, el piletero del cliente" }, nota: { type: "string" }, productos: { type: "string", description: "Productos usados, en texto" }, tareas: { type: "array", items: { type: "string" } }, confirmar: { type: "boolean", description: "true solo después de que el usuario confirmó la vista previa" } } } },
  { name: "desmarcar_visita", description: "ESCRIBE. Borra una visita registrada por error (si no se rindió). Pide confirmación.", inputSchema: { type: "object", required: ["cliente_id", "fecha"], properties: { cliente_id: { type: "string" }, fecha: fechaProp, confirmar: { type: "boolean", description: "true solo después de que el usuario confirmó la vista previa" } } } },
  { name: "crear_trabajo", description: "ESCRIBE. Programa un trabajo nuevo y avisa al equipo. La empresa se queda porcentaje_empresa (20 por defecto) de la facturación; el responsable y cada empleado cobran un monto fijo; lo que sobra es para materiales. Pide confirmación.", inputSchema: { type: "object", required: ["fecha", "facturacion", "empleados"], properties: { tipo: { type: "string", enum: ["limpieza", "pintura", "reparacion", "instalacion", "otro"] }, titulo: { type: "string" }, cliente_id: { type: "string" }, nombre: { type: "string", description: "Lugar, si no es un cliente cargado" }, direccion: { type: "string" }, fecha: fechaProp, hora: { type: "string", description: "HH:MM" }, dias: { type: "integer", default: 1 }, facturacion: { type: "number" }, porcentaje_empresa: { type: "number", default: 20 }, responsable_id: { type: "string" }, pago_responsable: { type: "number" }, empleados: { type: "array", items: { type: "object", required: ["id", "pago"], properties: { id: { type: "string" }, pago: { type: "number" } } } }, notas: { type: "string" }, confirmar: { type: "boolean", description: "true solo después de que el usuario confirmó la vista previa" } } } },
  { name: "editar_trabajo", description: "ESCRIBE. Corrige un trabajo existente (cualquier estado menos cancelado): solo se cambian los campos que mandes. Pide confirmación.", inputSchema: { type: "object", required: ["trabajo_id"], properties: { trabajo_id: { type: "string" }, tipo: { type: "string" }, titulo: { type: "string" }, cliente_id: { type: "string" }, nombre: { type: "string" }, direccion: { type: "string" }, fecha: fechaProp, hora: { type: "string" }, dias: { type: "integer" }, facturacion: { type: "number" }, porcentaje_empresa: { type: "number" }, responsable_id: { type: "string" }, pago_responsable: { type: "number" }, empleados: { type: "array", items: { type: "object", properties: { id: { type: "string" }, pago: { type: "number" } } } }, notas: { type: "string" }, confirmar: { type: "boolean", description: "true solo después de que el usuario confirmó la vista previa" } } } },
  { name: "estado_trabajo", description: "ESCRIBE. Cambia el estado de un trabajo: terminar, pagar (a los que trabajaron), cobrado / no_cobrado (al cliente) o cancelar. Pide confirmación.", inputSchema: { type: "object", required: ["trabajo_id", "accion"], properties: { trabajo_id: { type: "string" }, accion: { type: "string", enum: ["terminar", "pagar", "cobrado", "no_cobrado", "cancelar"] }, confirmar: { type: "boolean", description: "true solo después de que el usuario confirmó la vista previa" } } } },
  { name: "confirmar_pedido", description: "ESCRIBE. Confirma un pedido nuevo, con fecha de entrega y quién lo lleva (opcionales). La entrega se registra desde la app. Pide confirmación.", inputSchema: { type: "object", required: ["pedido_id"], properties: { pedido_id: { type: "string" }, entrega: fechaProp, lleva_id: { type: "string" }, confirmar: { type: "boolean", description: "true solo después de que el usuario confirmó la vista previa" } } } },

];

async function llamar(nombre: string, a: any, prueba: boolean, actor: string | null) {
  if (ESCRIBE.has(nombre)) return escribir(nombre, a, prueba, actor);
  if (nombre === "dejar_mensaje") {
    const tipo = ["reporte", "alerta", "sugerencia", "borrador"].includes(a?.tipo) ? a.tipo : "reporte";
    if (!a?.titulo || !a?.texto) throw new Error("Faltan titulo o texto");
    let cid = a.cliente_id || null;
    if (cid && (prueba || !/^[0-9a-f-]{36}$/.test(cid))) cid = null;
    const r = await sb.from("secretario_mensajes").insert({ titulo: String(a.titulo).slice(0, 200), texto: String(a.texto).slice(0, 8000), tipo, agente: a.agente ? String(a.agente).slice(0, 60) : null, cliente_id: cid, canal: a.canal === "mail" ? "mail" : a.canal === "whatsapp" ? "whatsapp" : null, prueba }).select("id").single();
    if (r.error) throw new Error(r.error.message);
    return { ok: true, id: r.data.id, aviso: prueba ? "Guardado como PRUEBA en Tu Secretario." : "Guardado en Tu Secretario." };
  }
  if (nombre === "mensajes_recientes") {
    const r = await sb.from("secretario_mensajes").select("titulo,tipo,estado,agente,creado").eq("prueba", prueba).gte("creado", new Date(Date.now() - Math.min(+a?.dias || 7, 60) * 864e5).toISOString()).order("creado", { ascending: false }).limit(100);
    return r.data || [];
  }
  const D = prueba ? datosPrueba() : await datosReales();
  switch (nombre) {
    case "metricas": return metricas(D, a);
    case "ruta_del_dia": return rutaDelDia(D, a);
    case "agenda": return agenda(D, a);
    case "alertas": return alertas(D, a);
    case "clientes": return clientes(D, a);
    case "visitas_realizadas": return visitasRealizadas(D, a);
    case "pagos_y_cobros": return pagosYCobros(D, a);
    case "equipo": return equipo(D);
    case "trabajos": return listaTrabajos(D, a);
    case "pedidos": return listaPedidos(D, a);
  }
  throw new Error("Herramienta desconocida: " + nombre);
}

// ───────────── Protocolo MCP (HTTP, JSON-RPC) ─────────────
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
async function responder(m: any, prueba: boolean, actor: string | null) {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: m.id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: m.id, error: { code, message } });
  switch (m.method) {
    case "initialize":
      return ok({ protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: prueba ? "jch-secretario-prueba" : "jch-secretario", version: "1.1.0" },
        instructions: (prueba ? "MODO PRUEBA: todos los datos son inventados. " : "") + "Datos de José Carrizo e Hijos (mantenimiento de piletas, Mar del Plata). Montos en pesos argentinos. Las herramientas marcadas ESCRIBE cambian datos de la app: primero llamalas sin confirmar para obtener la vista previa, leésela al usuario y recién con su sí llamalas de nuevo con confirmar: true. Si hay más de un cliente o trabajo que coincide con lo que dijo, preguntá cuál antes de seguir. Nunca inventes ids: buscalos con clientes, equipo, trabajos o pedidos." });
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "tools/call": {
      try { const r = await llamar(m.params?.name, m.params?.arguments || {}, prueba, actor); return ok({ content: [{ type: "text", text: JSON.stringify(r, null, 1) }] }); }
      catch (e: any) { return ok({ content: [{ type: "text", text: "Error: " + e.message }], isError: true }); }
    }
    case "resources/list": return ok({ resources: [] });
    case "prompts/list": return ok({ prompts: [] });
  }
  return err(-32601, "Método no soportado: " + m.method);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" } });
  const clave = new URL(req.url).pathname.split("/").filter(Boolean).pop() || "";
  const cfg = await sb.from("secretario_config").select("clave,clave_prueba,activo,actor_id").eq("id", 1).maybeSingle();
  const c = cfg.data;
  if (!c || !c.activo || clave.length < 40 || (clave !== c.clave && clave !== c.clave_prueba)) return new Response("No encontrado", { status: 404 });
  const prueba = clave === c.clave_prueba;
  if (req.method === "GET") return new Response("Conector MCP de Tu Secretario" + (prueba ? " (modo prueba)" : "") + ". Usalo desde Claude como conector personalizado.", { status: 405, headers: { allow: "POST" } });
  if (req.method !== "POST") return new Response(null, { status: 405 });
  let body: any;
  try { body = await req.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }, 400); }
  const lista = Array.isArray(body) ? body : [body];
  const res = [];
  for (const m of lista) if (m && m.id !== undefined && m.id !== null) res.push(await responder(m, prueba, c.actor_id || null));
  if (!res.length) return new Response(null, { status: 202 });
  return json(Array.isArray(body) ? res : res[0]);
});
