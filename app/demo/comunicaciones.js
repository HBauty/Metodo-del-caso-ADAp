/* Notificaciones y operaciones auxiliares de la demostración (memoria local). */
(function (demo) {
  "use strict";

  const hoy = () => new Date().toISOString().slice(0, 10);

  function contactoFacturacion(c) {
    const contactos = c.contactos || [];
    return (contactos.find((p) => p.tipo_contacto === "FACTURACION" && p.activo) || contactos[0] || {}).email || c.datos_contacto_general;
  }

  function notificarFactura(state, f, fecha) {
    const c = state.clientes[f.id_cliente];
    const id = "notif-" + f.id;
    state.notificaciones[id] = {
      id, id_factura: f.id, tipo: "FACTURA", destinatario: contactoFacturacion(c),
      fecha_entrega: fecha || hoy(), estado_entrega: "ENTREGADA",
    };
  }

  function avisoFactura(state, f) {
    return Object.values(state.notificaciones || {}).find((n) => (n.id_factura === f.id || n.factura === f.id) && n.tipo === "FACTURA") || null;
  }

  function intervalo(state) {
    return 7;
  }

  function listaVacia(ctx) {
    return { resultados: [], total: 0 };
  }

  function aprobaciones(ctx) { return listaVacia(ctx); }
  function cobros(ctx) { return listaVacia(ctx); }
  function comprobantes(ctx) { return listaVacia(ctx); }
  function bandeja(ctx) {
    return { tareas: [], conteos: { aprobaciones_pendientes: 0, facturas_vencidas: 0, pagos_por_conciliar: 0 } };
  }

  function sembrarCobros(state) {
    const cobros = {};
    for (const f of Object.values(state.facturas || {})) {
      if (f.estado_emision !== "EMITIDA") continue;
      cobros["cob-" + f.id] = {
        id: "cob-" + f.id, id_factura: f.id, importe: f.importe_total, moneda: f.moneda,
        fecha: hoy(), estado_conciliacion: f.estado_cobro === "PAGADA" ? "COINCIDE" : "PENDIENTE",
      };
    }
    state.cobros = cobros;
  }

  demo.comunicaciones = { notificarFactura, avisoFactura, intervalo };
  demo.operaciones = { aprobaciones, cobros, comprobantes, bandeja, sembrarCobros };
  demo.register("comunicaciones", (ctx) => {
    if (ctx.metodo === "GET" && ctx.segmentos[0] === "bandeja") {
      return { tareas: [], conteos: { incidencias_abiertas: 0 } };
    }
    return ctx.error();
  });
})(THDemo);
