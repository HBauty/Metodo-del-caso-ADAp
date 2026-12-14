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

  function sembrarCobros(state) {
    const movimiento = (id, id_factura, importe, dias, estado) => ({
      id, id_factura, importe, moneda: "EUR", fecha: THDemo.sumarDias(hoy(), -dias),
      estado_conciliacion: estado, pasarela: "Stripe (simulado)", id_externo: "demo-" + id,
    });
    const movimientos = [
      movimiento("mov-mar-azul", "fac-mar-azul-anterior", state.facturas["fac-mar-azul-anterior"].importe_total, 36, "CONCILIADO"),
      movimiento("mov-alameda", "fac-alameda", state.facturas["fac-alameda"].importe_total, 9, "CONCILIADO"),
      movimiento("mov-sol", "fac-sol", "150.00", 7, "DISCREPANCIA"),
      movimiento("mov-sin-asociar", null, "300.00", 6, "PENDIENTE"),
    ];
    for (const m of movimientos.filter((x) => x.estado_conciliacion === "CONCILIADO")) {
      state.facturas[m.id_factura].estado_cobro = "PAGADA";
    }
    state.ultima_sincronizacion = new Date().toISOString();
    state.cobros = Object.fromEntries(movimientos.map((m) => [m.id, m]));
  }

  demo.comunicaciones = { notificarFactura, avisoFactura, intervalo };
  demo.operaciones = { sembrarCobros };

  function obtenerIncidencia(state, id) {
    if (!Object.hasOwn(state.incidencias || {}, id)) THDemo.error("no_encontrado", "Incidencia no encontrada.");
    return state.incidencias[id];
  }

  function detalleIncidencia(state, incidencia) {
    const factura = state.facturas[incidencia.id_factura];
    const cliente = state.clientes[incidencia.id_cliente];
    const contacto = cliente.contactos.find((c) => c.id === incidencia.id_contacto);
    const notificacion = state.notificaciones[incidencia.id_notificacion];
    return {
      id: incidencia.id,
      referencia: factura?.numero_factura || "—",
      factura: factura ? { id: factura.id, numero: factura.numero_factura } : null,
      cliente: cliente ? { id: cliente.id, nombre: cliente.nombre_empresa } : null,
      tipo: incidencia.tipo, estado: incidencia.estado,
      estado_texto: { ABIERTA: "Abierta", EN_PROCESO: "Reintentando", RESUELTA: "Cerrada" }[incidencia.estado],
      descripcion: incidencia.descripcion, fecha_deteccion: incidencia.fecha_deteccion,
      proximo_reintento: incidencia.proximo_reintento, resuelta_en: incidencia.resuelta_en,
      notificacion: notificacion && {
        id: notificacion.id, tipo: notificacion.tipo, asunto: "Factura " + (factura?.numero_factura || ""),
        idioma: "es", estado_entrega: notificacion.estado_entrega,
      },
      contacto: contacto && { id: contacto.id, nombre: contacto.nombre, email: contacto.email, tipo_contacto: contacto.tipo_contacto },
      destinatario: notificacion?.destinatario || contacto?.email || null,
      error: incidencia.intentos.findLast((i) => i.estado !== "ENTREGADO")?.detalle_error || incidencia.descripcion,
      intentos: incidencia.intentos,
      puede_reenviar: incidencia.estado !== "RESUELTA",
    };
  }

  function bandeja(ctx) {
    const incidencias = Object.values(ctx.state.incidencias || {}).filter((i) => i.estado !== "RESUELTA" && ctx.visible(i.id_cliente));
    const tareas = incidencias.map((i) => {
      const f = ctx.state.facturas[i.id_factura];
      const c = ctx.state.clientes[i.id_cliente];
      return {
        tipo: "incidencia_correo", titulo: "Incidencia de correo · " + (f?.numero_factura || ""),
        detalle: c.nombre_empresa + " · " + i.descripcion, prioridad: 1,
        enlace: "/incidencias.html?id=" + i.id, cliente: c.nombre_empresa,
        fecha: i.fecha_deteccion.slice(0, 10), estado: i.estado, referencia: f?.numero_factura,
        resumen: i.descripcion,
      };
    });
    return { tareas, conteos: { incidencias_abiertas: incidencias.length } };
  }

  function configuracion(ctx) {
    const { state, sesion, metodo, cuerpo, error } = ctx;
    const permisos = sesion.permisos;
    if (!permisos.includes("recordatorios.suspender") && !permisos.includes("recordatorios.configurar")) {
      error("permiso_denegado");
    }
    const config = state.config_recordatorios;
    if (metodo === "GET") return { ...config, puede_configurar: permisos.includes("recordatorios.configurar") };
    if (metodo !== "PUT") error("metodo_no_permitido");
    ctx.exigir("recordatorios.configurar");
    for (const cambio of cuerpo.reglas || []) {
      const regla = config.reglas.find((r) => r.id === cambio.id);
      if (!regla) error("no_encontrado", "Regla de recordatorio no encontrada.");
      THDemo.versionar(regla, cambio.version);
      if (cambio.activa !== undefined) {
        if (typeof cambio.activa !== "boolean") error("datos_invalidos", null, { activa: "Debe ser verdadero o falso." });
        regla.activa = cambio.activa;
      }
      if (cambio.frecuencia_dias !== undefined) {
        const n = Number(cambio.frecuencia_dias);
        if (!Number.isInteger(n) || n < (regla.referencia === "VENCIMIENTO" ? 1 : 0) || n > 30) {
          error("datos_invalidos", null, { frecuencia_dias: "Intervalo no válido." });
        }
        regla.frecuencia_dias = n;
      }
      if (cambio.dias_desde_vencimiento !== undefined) {
        const n = Number(cambio.dias_desde_vencimiento);
        if (!Number.isInteger(n) || n < 1 || n > 90) error("datos_invalidos", null, { dias_desde_vencimiento: "Día no válido." });
        regla.dias_desde_vencimiento = n;
      }
      if (cambio.tono !== undefined) {
        if (!["amistoso", "formal", "urgente", "formal-urgente"].includes(cambio.tono)) error("datos_invalidos", null, { tono: "Tono no válido." });
        regla.tono = cambio.tono;
      }
      regla.version++;
    }
    if (cuerpo.opciones) {
      const opciones = config.opciones;
      THDemo.versionar(opciones, cuerpo.opciones.version);
      for (const nombre of ["envio_automatico", "incluir_soporte", "idioma_cliente", "avisar_responsable"]) {
        if (cuerpo.opciones[nombre] !== undefined && typeof cuerpo.opciones[nombre] !== "boolean") {
          error("datos_invalidos", null, { [nombre]: "Debe ser verdadero o falso." });
        }
        if (cuerpo.opciones[nombre] !== undefined) opciones[nombre] = cuerpo.opciones[nombre];
      }
      opciones.version++;
    }
    return { ...config, puede_configurar: true };
  }

  function incidencias(ctx) {
    const { state, segmentos, metodo, consulta, cuerpo, error } = ctx;
    ctx.exigir("incidencias.gestionar");
    const [, id, accion] = segmentos;
    const lista = Object.values(state.incidencias || {}).filter((i) => {
      const filtro = consulta.get("estado");
      return ctx.visible(i.id_cliente) && (!filtro || (filtro === "abiertas" ? i.estado !== "RESUELTA" : i.estado === filtro));
    }).sort((a, b) => b.fecha_deteccion.localeCompare(a.fecha_deteccion));
    if (!id && metodo === "GET") return ctx.pagina(lista.map((i) => {
      const { intentos, notificacion, contacto, destinatario, error: err, puede_reenviar, ...fila } = detalleIncidencia(state, i);
      return fila;
    }));
    const incidencia = obtenerIncidencia(state, id);
    if (!ctx.visible(incidencia.id_cliente)) error("no_encontrado", "Incidencia no encontrada.");
    if (!accion && metodo === "GET") return detalleIncidencia(state, incidencia);
    if (metodo !== "POST") error("metodo_no_permitido");
    if (incidencia.estado === "RESUELTA") error("operacion_no_permitida", "La incidencia ya está cerrada.", { codigo: "incidencia_cerrada" });
    if (accion === "dejar-abierta") {
      incidencia.estado = "ABIERTA";
      incidencia.proximo_reintento = THDemo.sumarDias(hoy(), 2) + "T07:00:00.000Z";
      return detalleIncidencia(state, incidencia);
    }
    if (accion !== "reenviar" && accion !== "corregir-contacto") error();
    const cliente = state.clientes[incidencia.id_cliente];
    const contacto = cliente.contactos.find((c) => c.id === incidencia.id_contacto);
    if (cuerpo.email !== undefined) {
      const email = String(cuerpo.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) error("datos_invalidos", "Introduce un correo electrónico válido.", { email: "No válido." });
      contacto.email = email;
      cliente.datos_contacto_general = email;
      cliente.version++;
    }
    if (accion === "reenviar") {
      const fecha = new Date().toISOString();
      const notificacion = state.notificaciones[incidencia.id_notificacion];
      notificacion.destinatario = contacto.email;
      notificacion.estado_entrega = "ENTREGADA";
      notificacion.fecha_entrega = fecha;
      incidencia.intentos.push({
        id: THDemo.nuevoId(), fecha, origen: "MANUAL", origen_texto: "Reintento manual",
        resultado: "EXITO", estado: "ENTREGADO", entrega_confirmada: true, detalle_error: null, destinatario: contacto.email,
      });
      incidencia.estado = "RESUELTA";
      incidencia.resuelta_en = fecha;
      incidencia.proximo_reintento = null;
    }
    return detalleIncidencia(state, incidencia);
  }

  demo.operaciones = { bandeja, sembrarCobros, comprobantes: () => ({ resultados: [], total: 0 }) };
  demo.register("comunicaciones", (ctx) => {
    const { segmentos, metodo, error } = ctx;
    if (segmentos[0] === "bandeja" && metodo === "GET") return bandeja(ctx);
    if (segmentos[0] === "incidencias") return incidencias(ctx);
    if (segmentos[0] === "recordatorios" && segmentos[1] === "configuracion") return configuracion(ctx);
    return error();
  });

  demo.sembrar((state) => {
    state.config_recordatorios = {
      reglas: [
        { id: "aviso-emision-3", nombre: "Aviso amistoso día 3", referencia: "EMISION", dias_desde_vencimiento: 3, frecuencia_dias: 0, tono: "amistoso", activa: true, version: 1 },
        { id: "aviso-emision-5", nombre: "Aviso amistoso día 5", referencia: "EMISION", dias_desde_vencimiento: 5, frecuencia_dias: 0, tono: "amistoso", activa: true, version: 1 },
        { id: "aviso-vencimiento", nombre: "Avisos tras el vencimiento", referencia: "VENCIMIENTO", dias_desde_vencimiento: 3, frecuencia_dias: 3, tono: "formal-urgente", activa: true, version: 1 },
      ],
      opciones: { envio_automatico: true, incluir_soporte: true, idioma_cliente: true, avisar_responsable: true, version: 1 },
      ejecucion: { fecha: hoy(), hora: "07:00", es_hoy: true, facturas_revisadas: 6, avisos_programados: 3, avisos_enviados: 2, rebotes: 1, incidencias: 1, envio_automatico: true },
    };
    const factura = state.facturas["fac-sierra-nevada"];
    const cliente = state.clientes["sierra-nevada"];
    const contacto = cliente.contactos[0];
    const notificacion = state.notificaciones["notif-" + factura.id];
    contacto.email = "facturas@rebote.invalid";
    cliente.datos_contacto_general = contacto.email;
    notificacion.destinatario = contacto.email;
    notificacion.estado_entrega = "FALLIDA";
    const fecha = THDemo.sumarDias(hoy(), -2) + "T07:00:00.000Z";
    state.incidencias = {
      "incidencia-demo": {
        id: "incidencia-demo", id_factura: factura.id, id_cliente: cliente.id, id_contacto: contacto.id,
        id_notificacion: notificacion.id, tipo: "ERROR_ENVIO", estado: "ABIERTA",
        descripcion: "Rebote simulado: el buzón del destinatario no existe.",
        fecha_deteccion: fecha, proximo_reintento: THDemo.sumarDias(hoy(), 1) + "T07:00:00.000Z", resuelta_en: null,
        intentos: [{
          id: "intento-demo", fecha, origen: "INICIAL", origen_texto: "Envío inicial",
          resultado: "ERROR_PERMANENTE", estado: "REBOTE", entrega_confirmada: false,
          detalle_error: "Rebote simulado: el buzón del destinatario no existe.", destinatario: contacto.email,
        }],
      },
    };
  });
})(THDemo);
