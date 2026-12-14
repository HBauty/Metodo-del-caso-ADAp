/* Facturación local de la demo. Los importes persisten como decimales y se calculan en céntimos. */
(function (demo) {
  "use strict";

  const { pdf, sha256, zip } = demo.documentos;
  const hoy = () => {
    const ahora = new Date();
    return new Date(ahora.getTime() - ahora.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const instante = (fecha = hoy()) => fecha === hoy() ? new Date().toISOString() : fecha + "T10:00:00.000Z";
  const dias = (fecha, n) => new Date(Date.parse(fecha) + n * 86400000).toISOString().slice(0, 10);
  const entreDias = (inicio, fin) => Math.round((Date.parse(fin) - Date.parse(inicio)) / 86400000);
  const fechaTexto = (fecha) => fecha?.slice(0, 10).split("-").reverse().join("/") || "—";
  const escribir = (valor) => String(valor ?? "").trim();
  const normalizar = (valor) => escribir(valor).toLowerCase();
  const lista = Object.values;
  const uuid = () => crypto.randomUUID();
  const tiene = (ctx, permiso) => ctx.sesion.permisos.includes(permiso);
  const referencia = (f) => f.numero_factura || "BOR-" + String(f.numero_borrador).padStart(4, "0");
  const aprox = (dividendo, divisor) => Math.sign(dividendo) * Math.floor((Math.abs(dividendo) * 2 + divisor) / (2 * divisor));
  const centimos = (valor) => Math.round(Number(valor) * 100);
  const dinero = (valor) => (valor / 100).toFixed(2);
  const masRecientes = (campo) => (a, b) => String(b[campo] || "").localeCompare(String(a[campo] || "")) || b.id.localeCompare(a.id);
  const estadoImpagado = (f) => f.estado_emision === "EMITIDA" && ["PENDIENTE", "VENCIDA"].includes(f.estado_cobro);
  const impagada = (f) => estadoImpagado(f) && centimos(f.importe_total) > 0;
  const vencida = (f) => impagada(f) && (f.estado_cobro === "VENCIDA" || f.fecha_vencimiento < hoy());
  const pausaVigente = (f) => Boolean(f.pausa && (!f.pausa.hasta || f.pausa.hasta >= hoy()));
  const resumenCliente = (c) => ({ id: c.id, nombre: c.nombre_empresa });
  const datosCliente = (c) => ({ ...resumenCliente(c), razon_social: c.razon_social, nif: c.nif_identificador_fiscal });
  const contacto = (c) => ["FACTURACION", "PRINCIPAL"].map((tipo) =>
    c.contactos?.find((persona) => persona.activo && persona.tipo_contacto === tipo)).find(Boolean);
  const idioma = (c) => c.idioma_facturacion === "en" ? "en" : "es";
  const rectificativas = (state, f) => lista(state.facturas).filter((r) => r.id_factura_original === f.id);
  const baseVigente = (state, f) => rectificativas(state, f).filter((r) => r.estado_emision === "EMITIDA")
    .reduce((saldo, r) => saldo + centimos(r.subtotal), centimos(f.subtotal));

  function obtener(ctx, mapa, id, mensaje) {
    return Object.hasOwn(mapa, id) ? mapa[id] : ctx.error("no_encontrado", mensaje);
  }

  function fechaValida(ctx, valor, campo) {
    if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)
      || !Number.isFinite(Date.parse(valor)) || new Date(valor).toISOString().slice(0, 10) !== valor) {
      ctx.error("datos_invalidos", "Revisa las fechas indicadas.", { [campo]: "Indica una fecha válida." });
    }
    return valor;
  }

  function revisarVersion(ctx, registro, version = ctx.cuerpo.version) {
    if (!/^\d+$/.test(String(version))) {
      ctx.error("datos_invalidos", "Falta la versión leída o no es válida.", { version: "Indica una versión entera." });
    }
    if (Number(version) !== registro.version) {
      ctx.error("conflicto_concurrencia", "Otro usuario ha modificado estos datos. Recarga para ver la versión actual.");
    }
  }

  function leerImporte(ctx, entrada, campo, minimo, maximo = 999999999999) {
    const valor = escribir(entrada).replace(",", "."); // en español el formulario muestra y envía "180,00"
    const decimal = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(valor);
    if (decimal && (decimal[2] || decimal[3]) && !/[1-9]/.test(decimal[3]?.slice(2) || "")) {
      const importe = (Number(decimal[2]) * 100 + Number((decimal[3] || "").padEnd(2, "0").slice(0, 2)))
        * (decimal[1] === "-" ? -1 : 1);
      if (importe >= minimo && importe <= maximo) return importe;
    }
    return ctx.error("datos_invalidos", "El importe o porcentaje no es válido.", { [campo]: "Indica un valor válido con un máximo de dos decimales." });
  }

  function importes(base, porcentaje = 2100) {
    const iva = aprox(base * porcentaje, 10000);
    return { subtotal: dinero(base), porcentaje_iva: dinero(porcentaje), importe_iva: dinero(iva), importe_total: dinero(base + iva) };
  }

  function factura(ctx, id, permiso) {
    ctx.exigir(permiso);
    const f = obtener(ctx, ctx.state.facturas, id, "La factura no existe.");
    ctx.autorizar(permiso, f.id_cliente);
    return f;
  }

  function aprobacionFactura(state, f) {
    const solicitudes = lista(state.aprobaciones).filter((s) => s.id_factura === f.id && s.version_factura === f.version_importes);
    return solicitudes.find((s) => s.estado === "PENDIENTE") || solicitudes.sort(masRecientes("fecha_solicitud"))[0];
  }

  function registrarSolicitud(state, f, actor, evaluacion, justificacion, id = uuid()) {
    const pendiente = aprobacionFactura(state, f);
    if (pendiente?.estado === "PENDIENTE") return pendiente;
    const solicitud = {
      id, estado: "PENDIENTE", version: 1, id_cliente: f.id_cliente, id_factura: f.id, version_factura: f.version_importes,
      motivo: evaluacion.alertas.map((a) => a.mensaje).join(" · "), justificacion: escribir(justificacion),
      fecha_solicitud: instante(), solicitada_por: actor,
    };
    state.aprobaciones[id] = solicitud;
    return solicitud;
  }

  function historico(state, idCliente, desde) {
    return lista(state.facturas).filter((f) => f.id_cliente === idCliente && f.estado_emision === "EMITIDA"
      && f.tipo_factura !== "RECTIFICATIVA" && f.fecha_emision >= desde);
  }

  function evaluar(state, f) {
    const alertas = [];
    let media = null;
    const agregar = (campo, codigo, mensaje) => alertas.push({ campo, codigo, mensaje });
    if (f.tipo_factura === "RECTIFICATIVA") {
      const vigente = baseVigente(state, state.facturas[f.id_factura_original]);
      if (vigente > 0 && -centimos(f.subtotal) * 5 > vigente) {
        agregar("nueva_base", "descuento_extraordinario", "Descuento extraordinario");
      }
    } else if (f.tipo_factura === "PUNTUAL") {
      const anteriores = historico(state, f.id_cliente, dias(hoy(), -372));
      media = anteriores.length ? aprox(anteriores.reduce((suma, a) => suma + centimos(a.importe_total), 0), anteriores.length) : null;
      const total = centimos(f.importe_total);
      const inusual = media > 0 ? total > media * 3 || total * 3 < media : centimos(f.subtotal) > 300000;
      if (inusual) agregar("subtotal", "importe_inusual", "Importe inusual para este cliente");
      if (entreDias(hoy(), f.fecha_vencimiento) > 30) agregar("fecha_vencimiento", "vencimiento_fuera_politica", "Fuera de política (> 30 días)");
    }
    return { alertas, requiere_aprobacion: Boolean(alertas.length), historico_medio: media === null ? null : dinero(media) };
  }

  function fiscal(c) {
    const errores = {};
    if (!escribir(c.razon_social)) errores.razon_social = "Falta la razón social del cliente.";
    if (!escribir(c.nif_identificador_fiscal)) errores.nif_identificador_fiscal = "Falta el NIF o identificador fiscal del cliente.";
    if (!escribir(c.direccion)) errores.direccion = "Falta la dirección fiscal del cliente.";
    if (!escribir(c.pais)) errores.pais = "Falta el país del cliente.";
    if (!escribir(contacto(c)?.email)) errores.contacto_facturacion = "Falta un contacto de facturación activo con correo electrónico.";
    return errores;
  }

  function siguienteNumero(state, fecha, original) {
    const prefijo = "FAC-" + fecha.slice(0, 4) + "-";
    if (!original) return prefijo + String((state.series[prefijo] || 0) + 1).padStart(4, "0");
    const existentes = new Set(rectificativas(state, original).map((r) => r.numero_factura));
    const raiz = original.numero_factura + "-R";
    let numero = raiz;
    for (let n = 2; existentes.has(numero); n++) numero = raiz + n;
    return numero;
  }

  function avanzarSerie(state, numero) {
    const prefijo = numero.slice(0, 9);
    state.series[prefijo] = Number(numero.slice(9));
  }

  function resumenFactura(state, f) {
    const notificacion = demo.comunicaciones.avisoFactura(state, f);
    const envio = notificacion
      ? { estado: notificacion.estado_entrega === "FALLIDA" ? "REBOTE" : notificacion.estado_entrega, destinatario: notificacion.destinatario, fecha: notificacion.fecha_entrega }
      : { estado: null, destinatario: null, fecha: null };
    const conDiscrepancia = lista(state.cobros).some((c) => c.id_factura === f.id && c.estado_conciliacion === "DISCREPANCIA");
    let estado = "EMITIDA";
    if (f.estado_emision === "BORRADOR") estado = aprobacionFactura(state, f)?.estado === "PENDIENTE" ? "PENDIENTE_APROBACION" : "BORRADOR";
    else if (f.estado_emision === "ANULADA") estado = "ANULADA";
    else if (["PAGADA", "INCOBRABLE"].includes(f.estado_cobro)) estado = f.estado_cobro;
    else if (conDiscrepancia) estado = "PARCIAL";
    else if (vencida(f)) estado = "VENCIDA";
    else if (f.pausa?.hasta && pausaVigente(f)) estado = "SEGUIMIENTO_PAUSADO";
    else if (f.tipo_factura !== "RECTIFICATIVA" && ["ENVIADA", "ENTREGADA"].includes(envio.estado)) estado = "ENVIADA";
    return {
      id: f.id, numero: referencia(f), numero_factura: f.numero_factura, cliente: resumenCliente(state.clientes[f.id_cliente]),
      tipo_factura: f.tipo_factura, fecha_emision: f.fecha_emision, fecha_vencimiento: f.fecha_vencimiento,
      importe_total: f.importe_total, moneda: f.moneda, estado_emision: f.estado_emision, estado_cobro: f.estado_cobro,
      estado, envio, version: f.version,
    };
  }

  async function detalleFactura(ctx, f) {
    const { state } = ctx;
    const c = state.clientes[f.id_cliente];
    const original = state.facturas[f.id_factura_original];
    const base = original && baseVigente(state, original) - (f.estado_emision === "EMITIDA" ? centimos(f.subtotal) : 0);
    const emitida = f.estado_emision === "EMITIDA";
    const borrador = f.estado_emision === "BORRADOR";
    const solicitud = borrador && aprobacionFactura(state, f);
    const estadoRecordatorios = !impagada(f) ? "DETENIDOS"
      : pausaVigente(f) ? (f.pausa.hasta ? "EN_DISPUTA" : "SUSPENDIDOS") : "PROGRAMADOS";
    return {
      ...resumenFactura(state, f),
      cliente: { ...datosCliente(c), direccion: c.direccion, pais: c.pais },
      numero_borrador: f.numero_borrador, concepto: f.concepto, condiciones: f.condiciones, periodo_facturado: f.periodo_facturado,
      prorrateada: f.prorrateada, subtotal: f.subtotal, porcentaje_iva: f.porcentaje_iva, importe_iva: f.importe_iva,
      dias_vencimiento: borrador ? null : entreDias(f.fecha_emision, f.fecha_vencimiento),
      contacto_facturacion: contacto(c)?.email || null, idioma: idioma(c), idioma_nombre: idioma(c) === "en" ? "English" : "Español",
      tiene_pdf: Boolean(f.documento), sha256: f.documento ? f.documento.hash || await sha256(crearPdf(f.documento)) : null,
      factura_original: original ? {
        id: original.id, numero: original.numero_factura, concepto: original.concepto, subtotal: original.subtotal,
        base_vigente: dinero(base), nueva_base: dinero(base + centimos(f.subtotal)),
      } : null,
      rectificativas: rectificativas(state, f).map((r) => ({ id: r.id, numero: referencia(r), estado_emision: r.estado_emision, importe_total: r.importe_total })),
      base_vigente: emitida ? dinero(baseVigente(state, f)) : null,
      aprobacion: borrador ? { estado: solicitud?.estado || null, id_solicitud: solicitud?.id || null, motivo: solicitud?.motivo || null } : null,
      recordatorios: {
        estado: estadoRecordatorios, intervalo_dias: demo.comunicaciones.intervalo(state),
        motivo: f.pausa?.motivo || null, hasta: f.pausa?.hasta || null, por: f.pausa?.por || null, fecha: f.pausa?.fecha || null,
      },
      acciones: {
        descargar_pdf: Boolean(f.documento),
        rectificar: emitida && f.tipo_factura !== "RECTIFICATIVA" && tiene(ctx, "facturas.crear_manual"),
        comprobante: !borrador && tiene(ctx, "comprobantes.generar"),
        editar: borrador && tiene(ctx, "facturas.editar_borrador"),
        emitir: borrador && tiene(ctx, "facturas.crear_manual"),
        suspender: impagada(f) && !f.pausa && tiene(ctx, "recordatorios.suspender"),
        reanudar: impagada(f) && Boolean(f.pausa) && tiene(ctx, "recordatorios.suspender"),
        disputa: impagada(f) && !f.pausa && tiene(ctx, "facturas.seguimiento"),
      },
    };
  }

  function prepararCalculo(ctx, datos) {
    const tipo = escribir(datos.tipo || "PUNTUAL").toUpperCase();
    if (tipo === "RECTIFICATIVA") {
      if (!datos.id_factura_original) ctx.error("datos_invalidos", "Selecciona la factura original.", { id_factura_original: "Obligatorio." });
      const original = factura(ctx, datos.id_factura_original, "facturas.crear_manual");
      validarOriginal(ctx, original);
      if (datos.id_cliente && datos.id_cliente !== original.id_cliente) {
        ctx.error("datos_invalidos", "La rectificativa debe ser del mismo cliente que la original.", { id_cliente: "Cliente distinto." });
      }
      const nuevaBase = leerImporte(ctx, datos.nueva_base, "nueva_base", 0);
      const base = nuevaBase - baseVigente(ctx.state, original);
      return {
        id_cliente: original.id_cliente, tipo_factura: tipo, id_factura_original: original.id, moneda: original.moneda,
        ...importes(base, centimos(original.porcentaje_iva)), fecha_vencimiento: dias(hoy(), 5),
      };
    }
    if (tipo !== "PUNTUAL") ctx.error("datos_invalidos", "Revisa los datos de la factura.", { tipo: "Elige «Puntual» o «Rectificativa»." });
    if (!datos.id_cliente) ctx.error("datos_invalidos", "Selecciona el cliente.", { id_cliente: "Obligatorio." });
    const c = obtener(ctx, ctx.state.clientes, datos.id_cliente, "Cliente no encontrado.");
    ctx.autorizar("facturas.crear_manual", c.id);
    if (c.estado_ficha === "BAJA") ctx.error("cliente_de_baja", "La ficha de este cliente está dada de baja.");
    const base = leerImporte(ctx, datos.subtotal, "subtotal", 1);
    const iva = escribir(datos.porcentaje_iva) ? leerImporte(ctx, datos.porcentaje_iva, "porcentaje_iva", 0, 10000) : 2100;
    const fecha = datos.fecha_vencimiento ? fechaValida(ctx, datos.fecha_vencimiento, "fecha_vencimiento") : dias(hoy(), 5);
    if (fecha < hoy()) ctx.error("datos_invalidos", "Revisa los datos de la factura.", { fecha_vencimiento: "El vencimiento no puede ser anterior a hoy." });
    return { id_cliente: c.id, moneda: c.moneda, tipo_factura: tipo, ...importes(base, iva), fecha_vencimiento: fecha };
  }

  function validarOriginal(ctx, original) {
    if (original.tipo_factura === "RECTIFICATIVA") ctx.error("rectificativa_de_rectificativa", "La factura original no puede ser una rectificativa.");
    if (original.estado_emision !== "EMITIDA") ctx.error("factura_no_rectificable", "Solo se puede rectificar una factura emitida.");
  }

  function borrador(state, datos, id = uuid()) {
    return Object.assign({
      id, numero_borrador: ++state.series.BOR, numero_factura: null, estado_emision: "BORRADOR", estado_cobro: "PENDIENTE",
      fecha_emision: null, periodo_facturado: hoy().slice(0, 7) + "-01", documento: null, prorrateada: false,
      version: 1, version_importes: 1, creado_en: instante(),
    }, datos);
  }

  async function crearBorrador(ctx) {
    const { state, cuerpo } = ctx;
    const datos = prepararCalculo(ctx, cuerpo);
    let concepto = escribir(cuerpo.concepto);
    if (datos.id_factura_original) {
      const motivo = escribir(cuerpo.motivo_rectificacion);
      if (!motivo) ctx.error("datos_invalidos", "Revisa los datos de la factura.", { motivo_rectificacion: "Indica el motivo de la rectificación." });
      const observaciones = escribir(cuerpo.observaciones);
      concepto = "Rectificación de " + state.facturas[datos.id_factura_original].numero_factura + " · " + motivo + (observaciones ? ". " + observaciones : "");
    }
    if (!concepto) ctx.error("datos_invalidos", "Revisa los datos de la factura.", { concepto: "Indica el concepto." });
    const f = borrador(state, { ...datos, concepto, condiciones: escribir(cuerpo.condiciones) || null });
    state.facturas[f.id] = f;
    return { ...await detalleFactura(ctx, f), validaciones: validaciones(ctx, f) };
  }

  function editarBorrador(ctx, f) {
    if (f.estado_emision !== "BORRADOR") ctx.error("factura_no_editable", "La factura ya está emitida. Usa una factura rectificativa.");
    revisarVersion(ctx, f);
    const { cuerpo, state } = ctx;
    const datos = {};
    if ("concepto" in cuerpo) {
      datos.concepto = escribir(cuerpo.concepto);
      if (!datos.concepto) ctx.error("datos_invalidos", "Revisa los datos de la factura.", { concepto: "Indica el concepto." });
    }
    if ("condiciones" in cuerpo) datos.condiciones = escribir(cuerpo.condiciones) || null;
    if (f.tipo_factura === "RECTIFICATIVA" && escribir(cuerpo.nueva_base)) {
      const original = state.facturas[f.id_factura_original];
      const base = leerImporte(ctx, cuerpo.nueva_base, "nueva_base", 0) - baseVigente(state, original);
      Object.assign(datos, importes(base, centimos(original.porcentaje_iva)));
    }
    if (f.tipo_factura === "PUNTUAL") {
      const base = escribir(cuerpo.subtotal) ? leerImporte(ctx, cuerpo.subtotal, "subtotal", 1) : centimos(f.subtotal);
      const iva = escribir(cuerpo.porcentaje_iva) ? leerImporte(ctx, cuerpo.porcentaje_iva, "porcentaje_iva", 0, 10000) : centimos(f.porcentaje_iva);
      Object.assign(datos, importes(base, iva));
      if ("fecha_vencimiento" in cuerpo) {
        datos.fecha_vencimiento = fechaValida(ctx, cuerpo.fecha_vencimiento, "fecha_vencimiento");
        if (datos.fecha_vencimiento < hoy()) ctx.error("datos_invalidos", "Revisa los datos de la factura.", { fecha_vencimiento: "El vencimiento no puede ser anterior a hoy." });
      }
    }
    const sensible = ["subtotal", "porcentaje_iva", "fecha_vencimiento"].some((campo) => campo in datos && datos[campo] !== f[campo]);
    if (sensible || (aprobacionFactura(state, f)?.estado === "RECHAZADA" && Object.keys(datos).some((campo) => datos[campo] !== f[campo]))) {
      for (const s of lista(state.aprobaciones)) {
        if (s.id_factura === f.id && s.estado === "PENDIENTE") {
          Object.assign(s, { estado: "RECHAZADA", fecha_resolucion: instante(), resuelta_por: ctx.sesion.usuario.id, version: s.version + 1 });
        }
      }
      f.version_importes++;
    }
    Object.assign(f, datos, { version: f.version + 1 });
  }

  function validaciones(ctx, f) {
    const c = ctx.state.clientes[f.id_cliente];
    const errores = fiscal(c);
    const ev = f.estado_emision === "BORRADOR" ? evaluar(ctx.state, f) : { alertas: [], requiere_aprobacion: false, historico_medio: null };
    const solicitud = f.estado_emision === "BORRADOR" && aprobacionFactura(ctx.state, f);
    const numero = f.numero_factura || siguienteNumero(ctx.state, hoy(), ctx.state.facturas[f.id_factura_original]);
    return {
      datos_fiscales: { correctos: !Object.keys(errores).length, errores },
      numeracion: { correcta: true, numero_previsto: numero },
      importe_vencimiento: { correctos: !ev.requiere_aprobacion, alertas: ev.alertas, historico_medio: ev.historico_medio },
      requiere_aprobacion: ev.requiere_aprobacion, aprobacion: { estado: solicitud?.estado || null, id_solicitud: solicitud?.id || null },
      puede_emitir: f.estado_emision === "BORRADOR" && !Object.keys(errores).length && (!ev.requiere_aprobacion || solicitud?.estado === "APROBADA"),
    };
  }

  function validarFiscal(ctx, f) {
    const errores = fiscal(ctx.state.clientes[f.id_cliente]);
    if (Object.keys(errores).length) ctx.error("datos_fiscales_incompletos", "Datos fiscales incompletos: se bloquea la emisión.", errores, 400);
  }

  function documentoFactura(f, cliente, previa = false) {
    const en = idioma(cliente) === "en";
    const titulo = en ? (previa ? "INVOICE (DRAFT)" : "INVOICE") : (previa ? "FACTURA (BORRADOR)" : "FACTURA");
    return {
      titulo,
      nombre: previa ? "vista-previa.pdf" : f.numero_factura + ".pdf",
      lineas: [
        referencia(f), "", "Turbine Software S.L. · B00000000 · Málaga, España", "",
        (en ? "Customer" : "Cliente") + ": " + cliente.razon_social, "NIF: " + cliente.nif_identificador_fiscal,
        cliente.direccion + " · " + cliente.pais, "",
        (en ? "Issue date" : "Emisión") + ": " + fechaTexto(f.fecha_emision),
        (en ? "Due date" : "Vencimiento") + ": " + fechaTexto(f.fecha_vencimiento), "",
        (en ? "Description" : "Concepto") + ": " + f.concepto, "",
        "Subtotal: " + f.subtotal + " " + f.moneda,
        (en ? "VAT" : "IVA") + " (" + f.porcentaje_iva + " %): " + f.importe_iva + " " + f.moneda,
        "Total: " + f.importe_total + " " + f.moneda,
        ...(f.condiciones ? ["", (en ? "Payment terms" : "Condiciones de pago") + ": " + f.condiciones] : []),
      ],
    };
  }

  const crearPdf = (documento) => pdf(documento.titulo, documento.lineas, documento.nombre);

  async function emitir(ctx, f) {
    const { state, sesion } = ctx;
    ctx.autorizar("facturas.crear_manual", f.id_cliente);
    if (f.estado_emision !== "BORRADOR") ctx.error("factura_no_emitible", "Solo se puede emitir una factura en borrador.");
    validarFiscal(ctx, f);
    const original = state.facturas[f.id_factura_original];
    if (original) validarOriginal(ctx, original);
    const ev = evaluar(state, f);
    const solicitud = aprobacionFactura(state, f);
    if (ev.requiere_aprobacion && solicitud?.estado !== "APROBADA") {
      if (solicitud?.estado === "RECHAZADA") ctx.error("aprobacion_rechazada", "La solicitud se ha rechazado. Modifica el borrador.");
      const pendiente = registrarSolicitud(state, f, sesion.usuario.id, ev);
      ctx.error("requiere_aprobacion", "La factura requiere aprobación antes de emitirse.", { id_solicitud: pendiente.id });
    }
    const fecha = hoy();
    const vencimiento = f.tipo_factura === "PUNTUAL" ? f.fecha_vencimiento : dias(fecha, 5);
    if (vencimiento < fecha) ctx.error("datos_invalidos", "El vencimiento ya ha pasado.", { fecha_vencimiento: "Indica una fecha de vencimiento futura." });
    const numero = siguienteNumero(state, fecha, original);
    const datos = { numero_factura: numero, fecha_emision: fecha, fecha_vencimiento: vencimiento, estado_emision: "EMITIDA", version: f.version + 1 };
    const documento = documentoFactura({ ...f, ...datos }, state.clientes[f.id_cliente]);
    documento.hash = await sha256(crearPdf(documento));
    Object.assign(f, datos, { documento });
    if (!original) avanzarSerie(state, numero);
    else if (!baseVigente(state, original)) Object.assign(original, { estado_emision: "ANULADA", version: original.version + 1 });
    demo.comunicaciones.notificarFactura(state, f, instante());
  }

  function seguimiento(ctx, f, accion) {
    revisarVersion(ctx, f);
    if (!impagada(f)) ctx.error("factura_no_impagada", "La factura ya no está pendiente de cobro.");
    if (accion === "reanudar-recordatorios") {
      if (!f.pausa) ctx.error("seguimiento_no_pausado", "Los recordatorios de esta factura no están suspendidos.");
      f.pausa = null;
    } else {
      if (pausaVigente(f)) ctx.error("seguimiento_ya_pausado", "Los recordatorios de esta factura ya están pausados.");
      const motivo = escribir(ctx.cuerpo.motivo);
      if (!motivo) ctx.error("datos_invalidos", "Indica el motivo.", { motivo: "Obligatorio." });
      const hasta = accion === "disputa" ? fechaValida(ctx, ctx.cuerpo.hasta, "hasta") : null;
      if (hasta && hasta < hoy()) ctx.error("datos_invalidos", "La fecha límite no puede ser anterior a hoy.", { hasta: "Indica hoy o una fecha posterior." });
      f.pausa = { motivo, hasta, por: ctx.sesion.usuario.nombre, fecha: hoy() };
    }
    f.version++;
  }

  function listarFacturas(ctx) {
    ctx.exigir("facturas.consultar");
    const { consulta, state } = ctx;
    const q = normalizar(consulta.get("q"));
    const estado = consulta.get("estado");
    const tipo = consulta.get("tipo");
    const periodo = consulta.get("periodo");
    const filas = lista(state.facturas).filter((f) => {
      if (!ctx.visible(f.id_cliente) || (tipo && f.tipo_factura !== tipo)) return false;
      if (/^\d{4}-\d{2}$/.test(periodo || "") && !f.fecha_emision?.startsWith(periodo)) return false;
      const c = state.clientes[f.id_cliente];
      const buscaBorrador = /^bor-\d+$/.test(q) && Number(q.slice(4)) === f.numero_borrador;
      if (q && !buscaBorrador && ![f.numero_factura, c.nombre_empresa, c.razon_social, c.nif_identificador_fiscal].some((v) => normalizar(v).includes(q))) return false;
      if (estado === "PENDIENTE") return f.estado_emision === "EMITIDA" && f.estado_cobro === "PENDIENTE" && !vencida(f);
      if (estado === "PARCIAL") return lista(state.cobros).some((m) => m.id_factura === f.id && m.estado_conciliacion === "DISCREPANCIA");
      if (estado === "BORRADOR" || estado === "ANULADA") return f.estado_emision === estado;
      if (estado === "VENCIDA") return vencida(f);
      return !estado || (f.estado_emision === "EMITIDA" && f.estado_cobro === estado);
    });
    filas.sort((a, b) => (b.fecha_emision || b.creado_en).localeCompare(a.fecha_emision || a.creado_en) || masRecientes("creado_en")(a, b));
    const pagina = ctx.pagina(filas.map((f) => resumenFactura(state, f)));
    return { ...pagina, sin_permiso: !pagina.resultados.length && Boolean(q) && lista(state.facturas)
      .some((f) => normalizar(f.numero_factura) === q && !ctx.visible(f.id_cliente)) };
  }

  async function rutaFacturas(ctx) {
    const { metodo, segmentos: [, id, accion], state, cuerpo } = ctx;
    if (!id && metodo === "GET") return listarFacturas(ctx);
    if (!id && metodo === "POST") { ctx.exigir("facturas.crear_manual"); return crearBorrador(ctx); }
    if (id === "calcular" && metodo === "POST") {
      ctx.exigir("facturas.crear_manual");
      const f = prepararCalculo(ctx, cuerpo);
      return { subtotal: f.subtotal, porcentaje_iva: f.porcentaje_iva, importe_iva: f.importe_iva, importe_total: f.importe_total, ...evaluar(state, f) };
    }
    if (id === "clientes" && metodo === "GET") {
      ctx.exigir("facturas.crear_manual");
      const q = normalizar(ctx.consulta.get("q"));
      return { resultados: lista(state.clientes).filter((c) => ctx.visible(c.id) && c.estado_ficha !== "BAJA"
        && (!q || [c.nombre_empresa, c.nif_identificador_fiscal].some((v) => normalizar(v).includes(q))))
        .sort((a, b) => a.nombre_empresa.localeCompare(b.nombre_empresa, "es")).slice(0, 200)
        .map((c) => ({ ...resumenCliente(c), nif: c.nif_identificador_fiscal, moneda: c.moneda })) };
    }
    if (id && !accion && metodo === "GET") return detalleFactura(ctx, factura(ctx, id, "facturas.consultar"));
    if (id && !accion && metodo === "PATCH") {
      const f = factura(ctx, id, "facturas.editar_borrador");
      editarBorrador(ctx, f);
      if ([true, "true", 1, "1"].includes(cuerpo.emitir)) await emitir(ctx, f);
      return detalleFactura(ctx, f);
    }
    if (accion === "pdf" && metodo === "GET") {
      const f = factura(ctx, id, "facturas.consultar");
      if (!f.documento) ctx.error("sin_pdf", "El borrador todavía no tiene un PDF definitivo.");
      return crearPdf(f.documento);
    }
    if (accion === "validaciones" && metodo === "GET") return validaciones(ctx, factura(ctx, id, "facturas.crear_manual"));
    if (accion === "vista-previa" && metodo === "GET") {
      const f = factura(ctx, id, "facturas.crear_manual");
      if (f.estado_emision !== "BORRADOR") ctx.error("factura_no_editable", "La factura ya está emitida: descarga su PDF almacenado.");
      validarFiscal(ctx, f);
      return crearPdf(documentoFactura(f, state.clientes[f.id_cliente], true));
    }
    if (accion === "solicitar-aprobacion" && metodo === "POST") {
      const f = factura(ctx, id, "facturas.crear_manual");
      if (f.estado_emision !== "BORRADOR") ctx.error("factura_no_emitible", "Solo se puede emitir una factura en borrador.");
      const ev = evaluar(state, f);
      if (!ev.requiere_aprobacion) ctx.error("no_requiere_aprobacion", "La factura está dentro de la política: no necesita aprobación.");
      if (aprobacionFactura(state, f)?.estado === "APROBADA") ctx.error("ya_aprobada", "La factura ya está aprobada.");
      const s = registrarSolicitud(state, f, ctx.sesion.usuario.id, ev, cuerpo.justificacion);
      return { id_solicitud: s.id, estado: s.estado };
    }
    if (accion === "emitir" && metodo === "POST") {
      const f = factura(ctx, id, "facturas.crear_manual");
      await emitir(ctx, f);
      return detalleFactura(ctx, f);
    }
    if (["disputa", "suspender-recordatorios", "reanudar-recordatorios"].includes(accion) && metodo === "POST") {
      const f = factura(ctx, id, accion === "disputa" ? "facturas.seguimiento" : "recordatorios.suspender");
      seguimiento(ctx, f, accion);
      return detalleFactura(ctx, f);
    }
    return ctx.error();
  }

  async function exportar(ctx) {
    ctx.exigir("facturas.exportar");
    const desde = fechaValida(ctx, ctx.consulta.get("desde"), "desde");
    const hasta = fechaValida(ctx, ctx.consulta.get("hasta"), "hasta");
    if (hasta < desde) ctx.error("datos_invalidos", "El periodo no es válido.", { hasta: "Debe ser posterior a «desde»." });
    const filas = [[
      "numero_factura", "tipo", "cliente", "nif", "fecha_emision", "fecha_vencimiento", "subtotal", "porcentaje_iva",
      "importe_iva", "importe_total", "moneda", "estado_emision", "estado_cobro", "factura_original", "sha256_pdf",
    ]];
    const ficheros = [];
    const { state } = ctx;
    for (const f of lista(state.facturas)) {
      if (!ctx.visible(f.id_cliente) || !f.documento || f.fecha_emision < desde || f.fecha_emision > hasta) continue;
      const c = state.clientes[f.id_cliente];
      const blob = crearPdf(f.documento);
      filas.push([
        f.numero_factura, f.tipo_factura, c.razon_social, c.nif_identificador_fiscal, f.fecha_emision, f.fecha_vencimiento, f.subtotal,
        f.porcentaje_iva, f.importe_iva, f.importe_total, f.moneda, f.estado_emision, f.estado_cobro,
        state.facturas[f.id_factura_original]?.numero_factura, f.documento.hash || await sha256(blob),
      ]);
      ficheros.push(["pdf/" + blob.nombre, blob]);
    }
    const celda = (valor) => {
      const texto = String(valor ?? "");
      return /[;"\r\n]/.test(texto) ? '"' + texto.replaceAll('"', '""') + '"' : texto;
    };
    const csv = "\ufeff" + filas.map((fila) => fila.map(celda).join(";")).join("\r\n") + "\r\n";
    return zip([...ficheros, ["facturas.csv", csv]], "facturas_" + desde + "_" + hasta + ".zip");
  }

  function solicitudAprobacion(ctx, solicitud, detalle = false) {
    const { state, actor } = ctx;
    const factura = state.facturas[solicitud.id_factura];
    const cliente = state.clientes[factura?.id_cliente || solicitud.id_cliente];
    const suscripcion = cliente?.suscripcion;
    const solicitante = state.usuarios[solicitud.solicitada_por];
    const resueltaPor = solicitud.resuelta_por && state.usuarios[solicitud.resuelta_por];
    const datos = {
      id: solicitud.id, version: solicitud.version, estado: solicitud.estado,
      tipo: factura ? "FACTURA" : "SUSCRIPCION", motivo: solicitud.motivo,
      justificacion: solicitud.justificacion, fecha_solicitud: solicitud.fecha_solicitud,
      fecha_resolucion: solicitud.fecha_resolucion || null,
      solicitada_por: { id: solicitante?.id || solicitud.solicitada_por, nombre: solicitante?.nombre || "Usuario demo" },
      resuelta_por: resueltaPor ? { id: resueltaPor.id, nombre: resueltaPor.nombre } : null,
      propia: solicitud.solicitada_por === actor.id,
      cliente: cliente ? { id: cliente.id, nombre: cliente.nombre_empresa, razon_social: cliente.razon_social } : null,
      factura: factura ? {
        id: factura.id, referencia: referencia(factura), tipo_factura: factura.tipo_factura,
        concepto: factura.concepto, subtotal: factura.subtotal, importe_total: factura.importe_total,
        moneda: factura.moneda, estado_emision: factura.estado_emision, fecha_vencimiento: factura.fecha_vencimiento,
      } : null,
      suscripcion: !factura && suscripcion ? {
        id: suscripcion.id, tarifa: suscripcion.tarifa.nombre,
        cuota_mensual_acordada: suscripcion.cuota_mensual_acordada, moneda: suscripcion.moneda,
        fecha_inicio: suscripcion.fecha_inicio, condiciones_pago: suscripcion.condiciones_pago,
        estado: suscripcion.estado_suscripcion,
      } : null,
    };
    if (detalle) {
      datos.historico_medio = factura ? null : "180.00";
      datos.siguiente = factura && solicitud.estado === "APROBADA" && factura.estado_emision === "BORRADOR"
        ? "/factura-vista-previa.html?id=" + factura.id : null;
      datos.completar_informacion = factura && factura.estado_emision === "BORRADOR"
        ? "/factura-borrador.html?id=" + factura.id : null;
    }
    return datos;
  }

  function rutaAprobaciones(ctx) {
    const { state, segmentos, metodo, consulta, cuerpo, pagina, error } = ctx;
    ctx.exigir("aprobaciones.resolver");
    const [, id, accion] = segmentos;
    if (!id && metodo === "GET") {
      const estado = consulta.get("estado");
      const filas = Object.values(state.aprobaciones || {}).filter((s) => !estado
        || (estado === "RESUELTA" ? s.estado !== "PENDIENTE" : s.estado === estado))
        .sort((a, b) => b.fecha_solicitud.localeCompare(a.fecha_solicitud))
        .map((s) => solicitudAprobacion(ctx, s));
      return pagina(filas);
    }
    const solicitud = state.aprobaciones[id];
    if (!solicitud) error("no_encontrado", "Solicitud de aprobación no encontrada.");
    if (!accion && metodo === "GET") return solicitudAprobacion(ctx, solicitud, true);
    if (accion !== "resolver" || metodo !== "POST") error("metodo_no_permitido");
    if (solicitud.estado !== "PENDIENTE") error("conflicto_concurrencia", "La solicitud ya está resuelta.");
    THDemo.versionar(solicitud, cuerpo.version);
    const decision = escribir(cuerpo.decision).toUpperCase();
    const motivo = escribir(cuerpo.motivo);
    if (!["APROBADA", "RECHAZADA", "PEDIR_INFO"].includes(decision)) error("datos_invalidos", "Decisión no válida.", { decision: "Selecciona una decisión." });
    if (decision !== "APROBADA" && !motivo) error("datos_invalidos", "Indica el motivo.", { motivo: "Obligatorio." });
    if (decision !== "PEDIR_INFO") {
      solicitud.estado = decision;
      solicitud.resuelta_por = ctx.actor.id;
      solicitud.fecha_resolucion = new Date().toISOString();
      solicitud.version++;
    } else {
      solicitud.ultima_peticion_info = motivo;
    }
    return solicitudAprobacion(ctx, solicitud, true);
  }

  function detalleCobro(ctx, movimiento, detalle = false) {
    const factura = ctx.state.facturas[movimiento.id_factura];
    const cliente = factura && ctx.state.clientes[factura.id_cliente];
    const diferencia = factura
      ? dinero(movimiento.estado_conciliacion === "CONCILIADO" ? 0 : centimos(movimiento.importe) - centimos(factura.importe_total))
      : null;
    const datos = {
      id: movimiento.id, fecha_operacion: movimiento.fecha.includes("T") ? movimiento.fecha : movimiento.fecha + "T10:00:00.000Z",
      origen: movimiento.pasarela || "Stripe (simulado)", id_externo: movimiento.id_externo,
      ordenante: movimiento.ordenante || cliente?.nombre_empresa || null,
      importe: movimiento.importe, moneda: movimiento.moneda,
      factura: factura ? {
        id: factura.id, numero_factura: factura.numero_factura, importe_total: factura.importe_total,
        moneda: factura.moneda, estado_cobro: factura.estado_cobro,
        cliente: { id: cliente.id, nombre: cliente.nombre_empresa },
      } : null,
      diferencia, estado_conciliacion: movimiento.estado_conciliacion,
      estado: movimiento.estado_conciliacion === "CONCILIADO" ? "PAGADA"
        : movimiento.estado_conciliacion === "DISCREPANCIA" ? "PARCIAL"
          : factura ? "PENDIENTE" : "SIN_ASOCIAR",
    };
    if (detalle) {
      datos.incidencia = movimiento.incidencia || null;
      datos.acciones = movimiento.estado_conciliacion === "DISCREPANCIA"
        ? ["MANTENER_PARCIAL", "ACEPTAR_PAGO", "DESASOCIAR"] : [];
    }
    return datos;
  }

  function rutaCobros(ctx) {
    const { state, segmentos, metodo, consulta, cuerpo, pagina, error } = ctx;
    ctx.exigir("cobros.consultar");
    const [, id, accion] = segmentos;
    if (!id && metodo === "GET") {
      const filtro = consulta.get("estado");
      const filas = Object.values(state.cobros || {}).filter((m) => {
        if (filtro === "PAGADA") return m.estado_conciliacion === "CONCILIADO";
        if (filtro === "PARCIAL") return m.estado_conciliacion === "DISCREPANCIA";
        if (filtro === "SIN_ASOCIAR") return !m.id_factura;
        if (filtro === "PENDIENTE") return m.estado_conciliacion === "PENDIENTE" && Boolean(m.id_factura);
        return true;
      }).sort((a, b) => b.fecha.localeCompare(a.fecha));
      return { ...pagina(filas.map((m) => detalleCobro(ctx, m))), ultima_sincronizacion: state.ultima_sincronizacion || null };
    }
    const movimiento = state.cobros[id];
    if (!movimiento) error("no_encontrado", "Movimiento no encontrado.");
    if (!accion && metodo === "GET") return detalleCobro(ctx, movimiento, true);
    if (accion !== "revisar" || metodo !== "POST") error("metodo_no_permitido");
    ctx.exigir("cobros.revisar_diferencia");
    if (movimiento.estado_conciliacion !== "DISCREPANCIA") error("operacion_no_permitida", "No hay diferencia pendiente.");
    const decision = cuerpo.accion;
    if (!["MANTENER_PARCIAL", "ACEPTAR_PAGO", "DESASOCIAR"].includes(decision)) error("datos_invalidos", "Acción no válida.", { accion: "Selecciona una acción." });
    movimiento.nota_revision = escribir(cuerpo.nota);
    if (decision === "ACEPTAR_PAGO") {
      movimiento.estado_conciliacion = "CONCILIADO";
      const factura = state.facturas[movimiento.id_factura];
      factura.estado_cobro = "PAGADA";
      factura.version++;
    } else if (decision === "DESASOCIAR") {
      movimiento.id_factura = null;
      movimiento.estado_conciliacion = "PENDIENTE";
    }
    return detalleCobro(ctx, movimiento, true);
  }

  function bandeja(ctx) {
    ctx.exigir("facturas.consultar");
    const { state, actor, sesion, visible } = ctx;
    const tareas = [];
    const solicitudes = lista(state.aprobaciones).filter((s) => s.estado === "PENDIENTE"
      && (sesion.permisos.includes("aprobaciones.resolver") || s.solicitada_por === actor.id)
      && visible(s.id_cliente || state.facturas[s.id_factura]?.id_cliente));
    const vencen = lista(state.facturas).filter((f) => visible(f.id_cliente) && impagada(f)
      && (vencida(f) || (f.estado_cobro === "PENDIENTE" && f.fecha_vencimiento <= dias(hoy(), 3))));
    const pagos = tiene(ctx, "cobros.consultar")
      ? lista(state.cobros).filter((m) => ["PENDIENTE", "DISCREPANCIA"].includes(m.estado_conciliacion)
        && (m.id_factura ? visible(state.facturas[m.id_factura]?.id_cliente) : tiene(ctx, "clientes.todos")))
      : [];

    for (const s of solicitudes) {
      const f = state.facturas[s.id_factura];
      const cliente = state.clientes[f?.id_cliente || s.id_cliente];
      if (!cliente) continue;
      const referenciaSolicitud = f ? referencia(f) : "Suscripción";
      tareas.push({
        tipo: "aprobacion", titulo: "Aprobación pendiente · " + referenciaSolicitud,
        detalle: cliente.nombre_empresa + " · " + s.motivo, resumen: s.motivo, prioridad: 1,
        enlace: sesion.permisos.includes("aprobaciones.resolver") ? "/aprobaciones.html?id=" + s.id
          : f ? "/factura.html?id=" + f.id : "/cliente.html?id=" + cliente.id,
        cliente: cliente.nombre_empresa, fecha: (s.fecha_solicitud || hoy()).slice(0, 10),
        estado: "PENDIENTE", referencia: referenciaSolicitud,
      });
    }
    for (const f of vencen) {
      const c = state.clientes[f.id_cliente];
      const estaVencida = vencida(f);
      tareas.push({
        tipo: "deuda", titulo: (estaVencida ? "Factura vencida · " : "Vence pronto · ") + f.numero_factura,
        detalle: c.nombre_empresa + " · " + f.importe_total + " " + f.moneda + " · " + f.fecha_vencimiento,
        prioridad: estaVencida ? 1 : 2, enlace: "/factura.html?id=" + f.id,
        cliente: c.nombre_empresa, fecha: f.fecha_vencimiento,
        estado: estaVencida ? "VENCIDA" : "VENCE_PRONTO", referencia: f.numero_factura,
        importe: f.importe_total, moneda: f.moneda,
      });
    }
    for (const m of pagos) {
      const f = state.facturas[m.id_factura];
      const cliente = f && state.clientes[f.id_cliente];
      const referencia = f?.numero_factura || "Pago sin factura";
      tareas.push({
        tipo: "conciliacion", titulo: "Pago por conciliar · " + m.importe + " " + m.moneda,
        detalle: referencia, prioridad: m.estado_conciliacion === "DISCREPANCIA" ? 1 : 2,
        enlace: "/cobros.html?id=" + m.id, cliente: cliente?.nombre_empresa || null,
        fecha: m.fecha || hoy(), estado: m.estado_conciliacion, referencia,
        importe: m.importe, moneda: m.moneda,
      });
    }
    tareas.sort((a, b) => a.prioridad - b.prioridad || b.fecha.localeCompare(a.fecha));
    return {
      tareas,
      conteos: {
        aprobaciones_pendientes: solicitudes.length,
        facturas_vencidas: vencen.filter(vencida).length,
        pagos_por_conciliar: pagos.length,
      },
    };
  }

  // CU-15 · pantalla 20: misma forma de respuesta que facturacion/comprobantes/servicio.py.
  const COBRO_FACTURA = { PAGADA: "Pagada", PENDIENTE: "Pendiente de cobro", VENCIDA: "Vencida", INCOBRABLE: "Incobrable" };
  const COBRO_ESTADO = { CONCILIADO: "Cobrado (confirmado)", DISCREPANCIA: "Diferencia pendiente (sin confirmar)", PENDIENTE: "Pendiente de conciliación (sin confirmar)" };
  const ENTREGA_ESTADO = { ENTREGADA: "Entregada (confirmada)", ENVIADA: "Enviada (entrega sin confirmar)", PENDIENTE: "Pendiente de envío", FALLIDA: "Entrega fallida" };
  const sufijo = (texto) => String(texto || "").slice(5).replace("-", "");

  function operacionesComprobante(state, idCliente, tipo) {
    const facturas = lista(state.facturas).filter((f) => f.id_cliente === idCliente && f.estado_emision !== "BORRADOR");
    const deCliente = (idFactura) => state.facturas[idFactura]?.id_cliente === idCliente;
    if (tipo === "FACTURA") {
      return facturas.sort(masRecientes("fecha_emision")).map((f) => ({
        tipo, id_operacion: f.id, referencia: f.numero_factura, fecha: f.fecha_emision, fecha_texto: fechaTexto(f.fecha_emision),
        estado: f.estado_emision, estado_texto: f.estado_emision === "ANULADA" ? "Anulada" : "Emitida · " + (COBRO_FACTURA[f.estado_cobro] || f.estado_cobro),
        confirmada: true, importe: f.importe_total, moneda: f.moneda, numero_factura: f.numero_factura, id_factura: f.id,
        detalles: [["Concepto", f.concepto], ["Vencimiento", fechaTexto(f.fecha_vencimiento)]],
      }));
    }
    if (tipo === "COBRO") {
      return lista(state.cobros).filter((m) => deCliente(m.id_factura)).sort(masRecientes("fecha")).map((m) => {
        const f = state.facturas[m.id_factura];
        return {
          tipo, id_operacion: m.id, referencia: "COB-" + m.fecha.slice(0, 4) + "-" + sufijo(m.fecha.slice(0, 10)) + "-" + (f.numero_factura?.split("-").pop() || m.id_externo.slice(-4).toUpperCase()),
          fecha: m.fecha.slice(0, 10), fecha_texto: fechaTexto(m.fecha), estado: m.estado_conciliacion, estado_texto: COBRO_ESTADO[m.estado_conciliacion],
          confirmada: m.estado_conciliacion === "CONCILIADO", importe: m.importe, moneda: m.moneda, numero_factura: f.numero_factura, id_factura: f.id,
          detalles: [["Origen", m.pasarela], ["Id. del movimiento", m.id_externo]],
        };
      });
    }
    if (tipo === "NOTIFICACION") {
      return lista(state.notificaciones).filter((n) => deCliente(n.id_factura)).sort(masRecientes("fecha_entrega")).map((n) => {
        const f = state.facturas[n.id_factura];
        const fecha = String(n.fecha_entrega || hoy()).slice(0, 10);
        return {
          tipo, id_operacion: n.id, referencia: "NOT-" + fecha.slice(0, 4) + "-" + sufijo(fecha) + "-" + n.id.slice(-4).toUpperCase(),
          fecha, fecha_texto: fechaTexto(fecha), estado: n.estado_entrega, estado_texto: ENTREGA_ESTADO[n.estado_entrega] || n.estado_entrega,
          confirmada: n.estado_entrega === "ENTREGADA", importe: null, moneda: null, asunto: "Factura " + (f.numero_factura || ""),
          numero_factura: f.numero_factura, id_factura: f.id, detalles: [["Destinatario", n.destinatario], ["Tipo de aviso", n.tipo]],
        };
      });
    }
    return null;
  }

  function prepararComprobante(ctx, idCliente, tipo, idOperacion) {
    tipo = String(tipo || "").toUpperCase();
    const c = ctx.state.clientes[idCliente];
    if (!c) ctx.error("operacion_inexistente", "El cliente no existe.");
    ctx.autorizar("comprobantes.generar", c.id);
    const ops = operacionesComprobante(ctx.state, c.id, tipo);
    if (!ops) ctx.error("datos_invalidos", "Tipo de operación no válido.", { tipo: ["FACTURA", "COBRO", "NOTIFICACION"] });
    const datos = ops.find((op) => op.id_operacion === idOperacion);
    if (!datos) ctx.error("operacion_inexistente", "Operación inexistente. No se genera el comprobante."); // 2a
    return { ...datos, cliente: datosCliente(c) };
  }

  const sinDetalles = ({ detalles, ...resto }) => resto;

  function rutaComprobantes(ctx) {
    const { state, metodo, segmentos, consulta, cuerpo } = ctx;
    const [, accion, sub] = segmentos;
    ctx.exigir("comprobantes.generar");
    if (metodo === "GET" && accion === "clientes") {
      const conOperaciones = new Set(lista(state.facturas).filter((f) => f.estado_emision !== "BORRADOR").map((f) => f.id_cliente));
      const filas = lista(state.clientes).filter((c) => conOperaciones.has(c.id) && ctx.visible(c.id))
        .sort((a, b) => a.nombre_empresa.localeCompare(b.nombre_empresa)).map(datosCliente);
      return { resultados: filas, siguiente: null };
    }
    if (metodo === "GET" && accion === "operaciones") {
      const id = consulta.get("cliente");
      if (!state.clientes[id]) ctx.error("operacion_inexistente", "El cliente no existe.");
      ctx.autorizar("comprobantes.generar", id);
      const ops = operacionesComprobante(state, id, String(consulta.get("tipo") || "").toUpperCase());
      if (!ops) ctx.error("datos_invalidos", "Tipo de operación no válido.");
      return { resultados: ops.map(sinDetalles), siguiente: null };
    }
    if (metodo === "GET" && accion === "contexto") {
      const f = state.facturas[consulta.get("factura")];
      if (!f) ctx.error("operacion_inexistente", "Operación inexistente. No se genera el comprobante.");
      ctx.autorizar("comprobantes.generar", f.id_cliente);
      const cobro = lista(state.cobros).filter((m) => m.id_factura === f.id && m.estado_conciliacion === "CONCILIADO").sort(masRecientes("fecha"))[0];
      return {
        cliente: datosCliente(state.clientes[f.id_cliente]),
        factura: { id: f.id, numero_factura: f.numero_factura, estado_emision: f.estado_emision },
        tipo: cobro ? "COBRO" : "FACTURA", operacion: cobro ? cobro.id : f.id,
      };
    }
    if (metodo === "GET" && accion === "vista-previa") {
      return sinDetalles(prepararComprobante(ctx, consulta.get("cliente"), consulta.get("tipo"), consulta.get("operacion")));
    }
    if (metodo === "POST" && !accion) {
      const datos = prepararComprobante(ctx, cuerpo.cliente, cuerpo.tipo, cuerpo.operacion);
      if (!datos.confirmada) ctx.error("operacion_sin_confirmar", "Cobro o entrega sin confirmar: no se permite afirmar que se ha cobrado o entregado."); // 3a
      const id = uuid();
      const documento = {
        titulo: "COMPROBANTE", nombre: "comprobante-" + datos.referencia + ".pdf",
        lineas: [
          datos.referencia, "", "Cliente: " + [datos.cliente.razon_social, datos.cliente.nif].filter(Boolean).join(" · "),
          "Fecha: " + datos.fecha_texto, "Estado: " + datos.estado_texto,
          ...(datos.importe ? ["Importe: " + datos.importe + " " + datos.moneda] : []),
          ...datos.detalles.map(([k, v]) => k + ": " + v), "", "Generado por " + ctx.actor.nombre + " · " + fechaTexto(hoy()),
        ],
      };
      state.comprobantes[id] = { id, id_cliente: datos.cliente.id, documento, fecha_generacion: new Date().toISOString() };
      return {
        id, id_documento: id, sha256: null, fecha_generacion: state.comprobantes[id].fecha_generacion, nombre_archivo: documento.nombre,
        pdf: "/api/facturacion/comprobantes/" + id + "/pdf", datos: sinDetalles(datos),
      };
    }
    if (metodo === "GET" && sub === "pdf") {
      const comprobante = obtener(ctx, state.comprobantes, accion, "Comprobante no encontrado");
      ctx.autorizar("comprobantes.generar", comprobante.id_cliente);
      return crearPdf(comprobante.documento);
    }
    return ctx.error();
  }

  demo.finanzas = {
    hoy, instante, dias, entreDias, fechaTexto, escribir, normalizar, lista, uuid, tiene, referencia, aprox, centimos, dinero,
    masRecientes, estadoImpagado, impagada, vencida, pausaVigente, resumenCliente, datosCliente, contacto, idioma, obtener,
    fechaValida, revisarVersion, leerImporte, factura, historico, resumenFactura, crearPdf,
  };

  demo.register("facturacion", (ctx) => {
    switch (ctx.segmentos[0]) {
      case "facturas": return rutaFacturas(ctx);
      case "aprobaciones": return rutaAprobaciones(ctx);
      case "cobros": return rutaCobros(ctx);
      case "comprobantes": return rutaComprobantes(ctx);
      case "bandeja": if (ctx.metodo === "GET") return bandeja(ctx); break;
      case "exportar": if (ctx.metodo === "GET") return exportar(ctx); break;
    }
    return ctx.error();
  });

  demo.sembrar((state) => {
    Object.assign(state, { facturas: {}, series: { BOR: 0 }, cobros: {}, cargos: {}, comprobantes: {}, notificaciones: {}, incidencias: {} });
    state.aprobaciones ||= {};
    const casos = [
      ["mar-azul-anterior", "mar-azul", 39, 5, null, 18000],
      ["rio-verde", "rio-verde", 18, 5, null, 18000],
      ["alameda", "alameda", 12, 15, "Servicio mensual de gestión de reservas", 15000],
      ["sol", "sol", 8, 15, "Mantenimiento del sistema de reservas", 14876],
      ["sierra-nevada", "sierra-nevada", 2, 5, null, 25000],
      ["mar-azul", "mar-azul", 1, 5, null, 18000],
    ];
    for (const [clave, idCliente, antiguedad, plazo, concepto, subtotal] of casos) {
      const c = state.clientes[idCliente];
      const fecha = dias(hoy(), -antiguedad);
      const periodo = fecha.slice(0, 7) + "-01";
      const numero = siguienteNumero(state, fecha);
      avanzarSerie(state, numero);
      const f = {
        id: "fac-" + clave, id_cliente: c.id, tipo_factura: concepto ? "PUNTUAL" : "RECURRENTE", moneda: c.moneda,
        version: 1, numero_factura: numero, numero_borrador: null, estado_emision: "EMITIDA", prorrateada: false,
        estado_cobro: clave === "rio-verde" ? "VENCIDA" : "PENDIENTE",
        fecha_emision: fecha, creado_en: instante(fecha), fecha_vencimiento: dias(fecha, plazo), periodo_facturado: periodo,
        condiciones: c.suscripcion?.condiciones_pago || "Transferencia a 5 días",
        concepto: concepto || "Cuota mensual · " + (c.suscripcion?.tarifa?.nombre || "Pro") + " · " + periodo.slice(0, 7),
        ...importes(subtotal),
      };
      f.documento = documentoFactura(f, c);
      state.facturas[f.id] = f;
      demo.comunicaciones.notificarFactura(state, f, instante(fecha));
    }
    const comunes = { id_cliente: "mar-azul", moneda: "EUR", tipo_factura: "PUNTUAL" };
    state.facturas["fac-borrador"] = borrador(state, {
      ...comunes, concepto: "Formación del equipo de recepción", ...importes(18000), fecha_vencimiento: dias(hoy(), 5),
      condiciones: "Transferencia bancaria",
    }, "fac-borrador");
    const excepcional = borrador(state, {
      ...comunes, concepto: "Configuración motor de reservas", ...importes(480000), fecha_vencimiento: dias(hoy(), 31),
      condiciones: "Servicio adicional acordado por dirección",
    }, "fac-borrador-excepcion");
    state.facturas[excepcional.id] = excepcional;
    registrarSolicitud(state, excepcional, "administrador", evaluar(state, excepcional), "Servicio adicional acordado por dirección.", "aprobacion-factura-demo");
    demo.operaciones.sembrarCobros(state);
  });
})(THDemo);
