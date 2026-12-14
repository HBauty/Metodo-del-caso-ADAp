(function () {
  "use strict";

  const { error, versionar, fechaLocal, sumarDias, siguienteMes, nuevoId } = THDemo;
  const texto = (valor) => String(valor ?? "").trim();
  const normalizar = (valor) => texto(valor).toLowerCase();
  const nif = (valor) => texto(valor).replace(/[\s.-]/g, "").toUpperCase();
  const porNombre = (a, b) => a.localeCompare(b, "es");
  const unicos = (valores) => [...new Set(valores.filter(Boolean))].sort(porNombre);
  const opciones = (catalogo) => Object.entries(catalogo).map(([valor, texto]) => ({ valor, texto }));
  const estados = { PENDIENTE: "Pendiente", PAGADA: "Pagada", VENCIDA: "Vencida", INCOBRABLE: "Incobrable" };
  const periodos = { "90": "Últimos 90 días", "30": "Últimos 30 días", anio: "Este año", todas: "Cualquier fecha" };
  const tonos = { Pagada: "exito", Enviada: "info", Entregada: "info", Parcial: "aviso", Incidencia: "error", Vencida: "error", Incobrable: "error", Pendiente: "neutra", Anulada: "neutra" };
  const condicionesPago = [
    ["Transferencia a 5 días", 5], ["Transferencia a 15 días", 15], ["Transferencia a 30 días", 30],
    ["Transferencia a 60 días", 60], ["Domiciliación SEPA a 5 días", 5],
  ].map(([texto, dias]) => ({ texto, dias, dentro_de_politica: dias <= 30 }));
  const politica = { descuento_maximo: "10", plazo_maximo_dias: 30, condiciones_pago: condicionesPago };

  function decimal(centimos) {
    return (centimos < 0 ? "-" : "") + Math.floor(Math.abs(centimos) / 100) + "." + String(Math.abs(centimos % 100)).padStart(2, "0");
  }

  function centimos(valor, campo) {
    const partes = /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(texto(valor));
    if (!partes) error("datos_invalidos", null, { [campo]: "Escribe un número con hasta dos decimales." });
    return Number(partes[1]) * 100 + Number((partes[2] || "").padEnd(2, "0"));
  }

  function fecha(valor, campo, opcional = false) {
    if (opcional && !valor) return null;
    const iso = texto(valor);
    const dia = new Date(iso + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(dia.getTime()) || dia.toISOString().slice(0, 10) !== iso) {
      error("datos_invalidos", null, { [campo]: "Fecha no válida (AAAA-MM-DD)." });
    }
    return iso;
  }

  function lista(valor, campo) {
    if (valor == null) return [];
    if (!Array.isArray(valor)) error("datos_invalidos", null, { [campo]: "Introduce una lista válida." });
    return valor;
  }

  function validarCampos(cuerpo, parcial) {
    const resultado = {};
    for (const [campo, , maximo] of THDemo.campos) {
      if (campo === "contactos" || (parcial && !Object.hasOwn(cuerpo, campo))) continue;
      const reglas = THDemo.plantilla.campos.find((c) => c.campo === campo);
      let valor = texto(cuerpo[campo]);
      if (campo === "nif_identificador_fiscal") valor = nif(valor);
      if (campo === "moneda") valor = valor.toUpperCase();
      if (campo === "fecha_contratacion") valor = fecha(valor, campo);
      if (reglas.obligatorio && !valor) error("datos_invalidos", null, { [campo]: "Campo obligatorio." });
      if (maximo && valor.length > maximo) error("datos_invalidos", null, { [campo]: "Máximo " + maximo + " caracteres." });
      if (campo === "moneda" && !/^[A-Z]{3}$/.test(valor)) error("datos_invalidos", null, { moneda: "Código de moneda de 3 letras (EUR, USD…)." });
      resultado[campo] = valor || null;
    }
    return resultado;
  }

  function validarContacto(datos, prefijo) {
    const { id = nuevoId(), activo = true } = datos;
    const nombre = texto(datos.nombre);
    const email = normalizar(datos.email);
    const tipo_contacto = texto(datos.tipo_contacto || "PRINCIPAL").toUpperCase();
    const idioma = normalizar(datos.idioma || "es");
    if (!nombre || nombre.length > 150) error("datos_invalidos", "Revisa los datos del contacto.", { [prefijo + ".nombre"]: "Introduce un nombre de hasta 150 caracteres." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) error("datos_invalidos", "Revisa los datos del contacto.", { [prefijo + ".email"]: "Correo electrónico no válido." });
    if (!["PRINCIPAL", "FACTURACION", "TECNICO", "OTRO"].includes(tipo_contacto)) error("datos_invalidos", null, { [prefijo + ".tipo_contacto"]: "Tipo de contacto no válido." });
    if (!/^[a-z]{2}(-[a-z]{2})?$/.test(idioma)) error("datos_invalidos", null, { [prefijo + ".idioma"]: "Idioma no válido." });
    return { id, nombre, email, telefono: texto(datos.telefono).slice(0, 30) || null, tipo_contacto, idioma, activo: Boolean(activo) };
  }

  function paisOLocalidad(cliente) {
    const localidad = (cliente.direccion || "").replaceAll("\n", ",").split(",").at(-1).trim().replace(/^\d{4,6}\s*/, "");
    return localidad && !/^\d/.test(localidad) ? localidad : cliente.pais;
  }

  function facturasDe(state, id) {
    return Object.values(state.facturas || {}).filter((factura) => factura.id_cliente === id && ["EMITIDA", "ANULADA"].includes(factura.estado_emision))
      .sort((a, b) => (b.fecha_emision || "").localeCompare(a.fecha_emision || "") || (b.numero_factura || "").localeCompare(a.numero_factura || ""));
  }

  function facturasPendientes(state, id) {
    return facturasDe(state, id).filter((f) => f.estado_emision === "EMITIDA" && ["PENDIENTE", "VENCIDA"].includes(f.estado_cobro))
      .map(({ id, numero_factura, fecha_vencimiento, importe_total, moneda, estado_cobro }) => ({ id, numero_factura, fecha_vencimiento, importe_total, moneda, estado_cobro }));
  }

  function resumenFactura(state, f) {
    const { id, numero_factura, fecha_emision, concepto, importe_total, moneda } = f;
    const notificaciones = Object.values(state.notificaciones || {}).flat().filter((n) => (n.id_factura === id || n.factura === id) && n.tipo === "FACTURA");
    const incidencia = Object.values(state.incidencias || {}).some((i) => i.id_factura === id && i.estado !== "RESUELTA");
    const discrepancia = Object.values(state.cobros || {}).some((c) => c.id_factura === id && c.estado_conciliacion === "DISCREPANCIA");
    let estado = estados[f.estado_cobro] || "Pendiente";
    if (f.estado_emision === "ANULADA") estado = "Anulada";
    else if (f.estado_cobro === "PAGADA") estado = "Pagada";
    else if (discrepancia) estado = "Parcial";
    else if (incidencia) estado = "Incidencia";
    else if (estado === "Pendiente") {
      if (notificaciones.some((n) => n.estado_entrega === "ENTREGADA")) estado = "Entregada";
      else if (notificaciones.some((n) => n.estado_entrega === "ENVIADA")) estado = "Enviada";
    }
    return { id, numero_factura, fecha_emision, concepto, importe_total, moneda, estado, tono: tonos[estado] };
  }

  function fila(state, c) {
    const { id, nombre_empresa, nif_identificador_fiscal, ubicacion, sector, estado_ficha, version } = c;
    const ultima = facturasDe(state, id)[0];
    return {
      id, nombre_empresa, nif_identificador_fiscal, ubicacion, sector, estado_ficha, version,
      estado_suscripcion: c.suscripcion?.estado_suscripcion || null, ultima_factura: ultima ? resumenFactura(state, ultima) : null,
    };
  }

  function historial(ctx, cliente) {
    const facturas = facturasDe(ctx.state, cliente.id);
    return { ...ctx.pagina(facturas.map((f) => resumenFactura(ctx.state, f)), 24), total: facturas.length };
  }

  function ficha(ctx, cliente) {
    return { ...cliente, ...fila(ctx.state, cliente), historial: historial(ctx, cliente) };
  }

  function actualizarContacto(cliente, idioma) {
    const activos = cliente.contactos.filter((c) => c.activo);
    if (!activos.length) error("datos_invalidos", null, { contactos: "La ficha necesita al menos un contacto activo." });
    const prioritarios = activos.filter((c) => c.tipo_contacto === "FACTURACION");
    const principales = activos.filter((c) => c.tipo_contacto === "PRINCIPAL");
    const destinatarios = prioritarios.length ? prioritarios : principales.length ? principales : activos;
    if (idioma != null) {
      idioma = normalizar(idioma);
      if (!/^[a-z]{2}(-[a-z]{2})?$/.test(idioma)) error("datos_invalidos", null, { idioma_facturacion: "Idioma no válido." });
      destinatarios.forEach((c) => { c.idioma = idioma; });
    }
    cliente.idioma_facturacion = destinatarios[0].idioma;
    cliente.contactos.sort((a, b) => Number(b.activo) - Number(a.activo) || porNombre(a.nombre, b.nombre));
  }

  function guardarFicha(ctx, cliente) {
    const { state, actor, sesion, cuerpo, visible } = ctx;
    if (cliente) {
      versionar(cliente, cuerpo.version);
      if (cliente.estado_ficha === "BAJA") error("operacion_no_permitida", "La ficha está dada de baja: reactívala antes de editarla.");
    }
    const campos = validarCampos(cuerpo, Boolean(cliente));
    const duplicado = campos.nif_identificador_fiscal && Object.values(state.clientes).find((c) => c.id !== cliente?.id && c.nif_identificador_fiscal === campos.nif_identificador_fiscal);
    if (duplicado) {
      error("nif_duplicado", null, visible(duplicado.id) ? {
        id_cliente: duplicado.id, nombre_empresa: duplicado.nombre_empresa, reactivable: duplicado.estado_ficha === "BAJA",
      } : {});
    }
    const nuevo = !cliente;
    const base = cliente || { id: nuevoId(), estado_ficha: "ACTIVO", contactos: [], etiquetas: [], suscripcion: null, version: 0 };
    const fichaGuardada = { ...base, ...campos, version: base.version + 1 };
    if (cuerpo.etiquetas !== undefined) {
      const disponibles = new Set(Object.values(state.clientes).flatMap((c) => c.etiquetas.map(normalizar)));
      const etiquetas = lista(cuerpo.etiquetas, "etiquetas").map(texto).filter(Boolean);
      if (etiquetas.some((e) => e.length > 50)) error("datos_invalidos", null, { etiquetas: "Máximo 50 caracteres por etiqueta." });
      if (!sesion.permisos.includes("etiquetas.administrar") && etiquetas.some((e) => !disponibles.has(normalizar(e)))) {
        error("permiso_denegado", "Solo un administrador puede crear etiquetas nuevas.");
      }
      fichaGuardada.etiquetas = unicos(etiquetas);
    }
    if (nuevo) {
      fichaGuardada.contactos = lista(cuerpo.contactos, "contactos").map((c, i) => validarContacto({ ...c, id: nuevoId() }, "contactos." + i));
    } else {
      fichaGuardada.contactos = fichaGuardada.contactos.map((c) => ({ ...c }));
      for (const cambio of lista(cuerpo.contactos, "contactos")) {
        const contacto = fichaGuardada.contactos.find((c) => c.id === cambio?.id);
        if (!contacto) error("datos_invalidos", null, { contactos: "El contacto no pertenece al cliente." });
        Object.assign(contacto, validarContacto({ ...contacto, ...cambio }, "contactos." + contacto.id));
      }
      for (const nuevoContacto of lista(cuerpo.contactos_nuevos, "contactos_nuevos")) {
        fichaGuardada.contactos.push(validarContacto({ ...nuevoContacto, id: nuevoId() }, "contactos_nuevos"));
      }
    }
    actualizarContacto(fichaGuardada, cuerpo.idioma_facturacion);
    fichaGuardada.ubicacion = paisOLocalidad(fichaGuardada);
    state.clientes[fichaGuardada.id] = fichaGuardada;
    if (nuevo && !sesion.permisos.includes("clientes.todos")) actor.clientes.push(fichaGuardada.id);
    return ficha(ctx, fichaGuardada);
  }

  function gestionarNotas(ctx, tipo, id, accion) {
    const { state, actor, metodo, cuerpo, pagina, autorizar, visible } = ctx;
    const esCliente = tipo === "clientes";
    const registro = esCliente ? state.clientes[id] : state.facturas?.[id];
    if (!registro || !Object.hasOwn(esCliente ? state.clientes : state.facturas, id)) error();
    const idCliente = esCliente ? id : registro.id_cliente;
    const permiso = esCliente ? "clientes.consultar" : "facturas.consultar";
    autorizar(permiso, idCliente);
    const notas = esCliente ? state.notas.fichas : state.notas.facturas;
    const anteriores = Object.hasOwn(notas, id) ? notas[id] : [];
    if (metodo === "GET" && !accion) return pagina(anteriores, 20);
    const mencionables = Object.values(state.usuarios).filter((u) => {
      const sesion = THDemo.sesionDe(u);
      return u.id !== actor.id && u.estado === "ACTIVA" && sesion.permisos.includes(permiso) && visible(idCliente, sesion);
    }).map(({ id, nombre }) => ({ id, nombre })).sort((a, b) => porNombre(a.nombre, b.nombre));
    if (metodo === "GET" && accion === "mencionables") return { resultados: mencionables };
    if (metodo !== "POST" || accion) error("metodo_no_permitido");
    const contenido = typeof cuerpo.texto === "string" ? texto(cuerpo.texto) : "";
    const menciones = lista(cuerpo.menciones, "menciones");
    if (!contenido || contenido.length > 2000 || contenido.includes("\0")) {
      error("datos_invalidos", "Escribe una nota de entre 1 y 2000 caracteres válidos.", { texto: "Texto de nota no válido." });
    }
    if (menciones.length > 20 || menciones.some((idUsuario) => !mencionables.some((u) => u.id === idUsuario))) {
      error("datos_invalidos", "Selecciona hasta 20 usuarios de la lista de menciones.", { menciones: "Lista de menciones no válida." });
    }
    const nota = {
      id: nuevoId(), autor: { id: actor.id, nombre: actor.nombre }, fecha: new Date().toISOString(),
      texto: contenido, menciones: [...new Set(menciones)].map((idUsuario) => mencionables.find((u) => u.id === idUsuario)),
    };
    notas[id] = [nota, ...anteriores];
    return nota;
  }

  async function acuerdo(ctx, cliente, accion) {
    const { state, actor, cuerpo, metodo, autorizar } = ctx;
    autorizar("suscripciones.registrar", cliente.id);
    if (metodo === "GET" && accion === "opciones") {
      return {
        tarifas: Object.values(state.tarifas), politica,
        comerciales: Object.values(state.usuarios).filter((u) => u.rol && u.estado === "ACTIVA")
          .map(({ id, nombre }) => ({ id, nombre })).sort((a, b) => porNombre(a.nombre, b.nombre)),
      };
    }
    if (metodo !== "POST" || (accion && accion !== "vista-previa")) error("metodo_no_permitido");
    const inicio = fecha(cuerpo.fecha_inicio, "fecha_inicio");
    const tarifa = Object.hasOwn(state.tarifas, cuerpo.id_tarifa) && state.tarifas[cuerpo.id_tarifa];
    if (!tarifa) error("datos_invalidos", null, { id_tarifa: "Selecciona un plan o tarifa." });
    const descuento = centimos(cuerpo.descuento || "0", "descuento");
    if (descuento >= 10000) error("datos_invalidos", null, { descuento: "Indica un porcentaje entre 0 y 99,99." });
    const condiciones = condicionesPago.find((c) => c.texto === cuerpo.condiciones_pago);
    const motivos = [];
    if (descuento > 1000) motivos.push("El descuento supera la política (máx. 10 %).");
    if (condiciones && !condiciones.dentro_de_politica) motivos.push("Las condiciones de pago superan el plazo máximo de 30 días.");
    const cuota = Math.round(centimos(tarifa.cuota_mensual_base, "cuota") * (10000 - descuento) / 10000);
    const dias_mes = Number(sumarDias(siguienteMes(inicio), -1).slice(-2));
    const dias = dias_mes - Number(inicio.slice(-2)) + 1;
    const prorrateo = {
      fecha_inicio: inicio, cuota_mensual: decimal(cuota), dias, dias_mes, prorrateada: dias !== dias_mes,
      importe_primera_cuota: decimal(Math.round(cuota * dias / dias_mes)),
    };
    if (accion === "vista-previa") {
      return { cuota_mensual: decimal(cuota), moneda: tarifa.moneda, prorrateo, descuento_fuera_de_politica: descuento > 1000, motivos, descuento_maximo: politica.descuento_maximo };
    }
    if (cliente.estado_ficha !== "ACTIVO") error("operacion_no_permitida", "El cliente no está activo.");
    if (cliente.suscripcion && cliente.suscripcion.estado_suscripcion !== "CANCELADA") {
      error("operacion_no_permitida", "El cliente ya tiene una suscripción vigente. Revisa su tarifa en la revisión anual o tramita su baja.");
    }
    const comercial = Object.hasOwn(state.usuarios, cuerpo.id_comercial) && state.usuarios[cuerpo.id_comercial];
    if (!comercial?.rol || comercial.estado !== "ACTIVA") error("datos_invalidos", null, { id_comercial: "Selecciona un comercial activo." });
    if (!condiciones) error("datos_invalidos", null, { condiciones_pago: "Selecciona las condiciones de pago." });
    const contrato = cuerpo.contrato;
    if (!(contrato instanceof Blob) || !contrato.size || contrato.size > 10 * 1024 * 1024 || await contrato.slice(0, 4).text() !== "%PDF") {
      error("datos_invalidos", null, { contrato: "Adjunta un PDF ficticio de hasta 10 MB." });
    }
    const id = nuevoId();
    const retenida = Boolean(motivos.length);
    cliente.suscripcion = {
      id, tarifa: { id: tarifa.id, nombre: tarifa.nombre }, comercial: { id: comercial.id, nombre: comercial.nombre },
      fecha_inicio: inicio, cuota_mensual_acordada: decimal(cuota), moneda: tarifa.moneda,
      rango_anual_desde: tarifa.ingreso_anual_min, rango_anual_hasta: tarifa.ingreso_anual_max, condiciones_pago: condiciones.texto,
      estado_suscripcion: retenida ? "PAUSADA" : "ACTIVA", proxima_emision: retenida ? null : inicio, pausa: null, retenida, version: 1,
    };
    if (retenida) {
      const idAprobacion = nuevoId();
      state.aprobaciones[idAprobacion] = {
        id: idAprobacion, id_cliente: cliente.id, id_suscripcion: id, estado: "PENDIENTE", version: 1,
        motivo: motivos.join(" "), justificacion: texto(cuerpo.justificacion) || "Acuerdo comercial de " + cliente.nombre_empresa,
        fecha_solicitud: new Date().toISOString(), solicitada_por: actor.id,
      };
    }
    return cliente.suscripcion;
  }

  // CU-03 y FR6: como gestion.fachada.pausar_suscripcion / reactivar_suscripcion.
  function pausar(ctx, s) {
    const { cuerpo } = ctx;
    const errores = {};
    const motivo = texto(cuerpo.motivo);
    if (!motivo) errores.motivo = "Campo obligatorio (ext. 3a).";
    if (!texto(cuerpo.fecha_inicio)) errores.fecha_inicio = "Campo obligatorio (ext. 3a).";
    if (Object.keys(errores).length) error("datos_invalidos", "Faltan datos obligatorios. Completa motivo y fecha de inicio para continuar.", errores);
    const inicio = fecha(cuerpo.fecha_inicio, "fecha_inicio");
    const retorno = fecha(cuerpo.fecha_reactivacion, "fecha_reactivacion", true);
    if (retorno && retorno <= inicio) error("datos_invalidos", null, { fecha_reactivacion: "Debe ser posterior a la fecha de inicio." });
    versionar(s, cuerpo.version, true);
    if (s.estado_suscripcion !== "ACTIVA") error("operacion_no_permitida", "Solo se puede pausar una suscripción activa.");
    if (s.pausa) error("operacion_no_permitida", "La suscripción ya tiene una pausa programada.");
    s.pausa = { motivo, fecha_inicio: inicio, fecha_reactivacion_prevista: retorno };
    if (inicio <= fechaLocal()) Object.assign(s, { estado_suscripcion: "PAUSADA", proxima_emision: null });
    s.version++;
    return s;
  }

  function reanudar(ctx, s) {
    versionar(s, ctx.cuerpo.version, true);
    if (!s.pausa || s.estado_suscripcion === "CANCELADA") error("operacion_no_permitida", "La suscripción no tiene ninguna pausa que reanudar.");
    if (s.estado_suscripcion === "PAUSADA") Object.assign(s, { estado_suscripcion: "ACTIVA", proxima_emision: siguienteMes(fechaLocal()) });
    s.pausa = null;
    s.version++;
    return s;
  }

  // CU-04: sin deudas, baja lógica; con deudas, PENDIENTE_BAJA (3a). Cancela la suscripción en ambos casos.
  function baja(ctx, cliente) {
    if (cliente.estado_ficha === "BAJA") error("operacion_no_permitida", "El cliente ya está dado de baja.");
    const s = cliente.suscripcion;
    if (s && s.estado_suscripcion !== "CANCELADA") Object.assign(s, { estado_suscripcion: "CANCELADA", proxima_emision: null, version: s.version + 1 });
    const deudas = facturasPendientes(ctx.state, cliente.id);
    const hoy = new Date().toISOString();
    if (deudas.length) Object.assign(cliente, { estado_ficha: "PENDIENTE_BAJA", fecha_solicitud_baja: cliente.fecha_solicitud_baja || hoy });
    else Object.assign(cliente, { estado_ficha: "BAJA", fecha_baja_logica: hoy });
    cliente.version++;
    const { estado_ficha, fecha_baja_logica = null, fecha_solicitud_baja = null } = cliente;
    return { estado_ficha, fecha_baja_logica, fecha_solicitud_baja, facturas_pendientes: deudas };
  }

  function reactivarFicha(ctx, cliente) {
    if (cliente.estado_ficha !== "BAJA") error("operacion_no_permitida", "Solo se puede reactivar una ficha dada de baja.");
    versionar(cliente, ctx.cuerpo.version, true);
    Object.assign(cliente, { estado_ficha: "ACTIVO", fecha_baja_logica: null, fecha_solicitud_baja: null, version: cliente.version + 1 });
    return ficha(ctx, cliente);
  }

  THDemo.register("gestion", (ctx) => {
    const { segmentos, metodo, consulta, pagina, state, visible, error } = ctx;
    if (segmentos[0] === "bandeja" && metodo === "GET") {
      return { tareas: [], conteos: { revisiones_pendientes: 0 } };
    }
    if (segmentos[0] === "clientes" && segmentos[1] === "filtros" && metodo === "GET") {
      ctx.exigir("clientes.consultar");
      const clientes = Object.values(state.clientes).filter((c) => c.estado_ficha !== "BAJA" && visible(c.id));
      return {
        ubicaciones: [...new Set(clientes.map((c) => c.ubicacion).filter(Boolean))].sort(porNombre),
        sectores: [...new Set(clientes.map((c) => c.sector).filter(Boolean))].sort(porNombre),
        etiquetas: unicos(clientes.flatMap((c) => c.etiquetas)),
        estados_factura: Object.entries(estados).map(([valor, texto]) => ({ valor, texto })),
        periodos: Object.entries(periodos).map(([valor, texto]) => ({ valor, texto })),
      };
    }
    if (segmentos[0] === "clientes" && metodo === "GET" && segmentos.length === 1) {
      const q = normalizar(consulta.get("q"));
      const ubicacion = normalizar(consulta.get("ubicacion"));
      const sector = normalizar(consulta.get("sector"));
      const estadoFactura = consulta.get("estado_factura");
      const periodo = consulta.get("fecha_factura");
      const hoy = fechaLocal();
      const desde = periodo === "90" ? sumarDias(hoy, -90)
        : periodo === "30" ? sumarDias(hoy, -30)
          : periodo === "anio" ? hoy.slice(0, 4) + "-01-01" : null;
      const filas = Object.values(state.clientes)
        .filter((c) => c.estado_ficha !== "BAJA" && visible(c.id)
          && (!q || c.nombre_empresa.toLowerCase().includes(q) || c.nif_identificador_fiscal.toLowerCase().includes(q))
          && (!ubicacion || normalizar(c.ubicacion) === ubicacion)
          && (!sector || normalizar(c.sector) === sector)
          && (!estadoFactura || facturasDe(state, c.id).some((f) =>
            f.estado_emision === "EMITIDA" && (f.estado_cobro === estadoFactura
              || (estadoFactura === "VENCIDA" && f.estado_cobro === "PENDIENTE" && f.fecha_vencimiento < hoy))
            && (!desde || f.fecha_emision >= desde) && (!desde || f.fecha_emision <= hoy))))
        .sort((a, b) => a.nombre_empresa.localeCompare(b.nombre_empresa, "es"))
        .map((c) => fila(state, c));
      return pagina(filas);
    }

    const [recurso, id, accion, extra] = segmentos;
    if (recurso === "clientes" && segmentos.length === 1 && metodo === "POST") {
      ctx.exigir("clientes.crear");
      return guardarFicha(ctx, null);
    }
    if (recurso === "clientes" && id === "plantilla" && segmentos.length === 2 && metodo === "GET") {
      ctx.exigir("clientes.consultar");
      return THDemo.plantilla;
    }
    if (["clientes", "facturas"].includes(recurso) && accion === "notas" && segmentos.length <= 4) {
      return gestionarNotas(ctx, recurso, id, extra);
    }
    if (recurso === "clientes" && id) {
      const cliente = Object.hasOwn(state.clientes, id) ? state.clientes[id] : error();
      if (segmentos.length === 2 && metodo === "GET") { ctx.autorizar("clientes.consultar", id); return ficha(ctx, cliente); }
      if (segmentos.length === 2 && metodo === "PATCH") { ctx.autorizar("clientes.editar", id); return guardarFicha(ctx, cliente); }
      if (accion === "historial" && segmentos.length === 3 && metodo === "GET") { ctx.autorizar("clientes.consultar", id); return historial(ctx, cliente); }
      if (accion === "reactivar" && segmentos.length === 3 && metodo === "POST") { ctx.autorizar("clientes.crear", id); return reactivarFicha(ctx, cliente); }
      if (accion === "deudas" && segmentos.length === 3 && metodo === "GET") {
        ctx.autorizar("clientes.baja", id);
        return { resultados: facturasPendientes(state, id) };
      }
      if (accion === "baja" && segmentos.length === 3 && metodo === "POST") { ctx.autorizar("clientes.baja", id); return baja(ctx, cliente); }
      if (accion === "acuerdo" && segmentos.length <= 4) return acuerdo(ctx, cliente, extra);
    }
    if (recurso === "suscripciones" && segmentos.length === 3 && metodo === "POST") {
      const cliente = Object.values(state.clientes).find((c) => c.suscripcion?.id === id) || error();
      ctx.autorizar("suscripciones.pausar", cliente.id);
      if (accion === "pausar") return pausar(ctx, cliente.suscripcion);
      if (accion === "reactivar") return reanudar(ctx, cliente.suscripcion);
    }
    return error();
  });
})();
