/* CU-14 Aprobar una excepción financiera · pantallas 15 (pendiente) y 15b (ext. 3c, solicitud ya resuelta).
   Paso 1: lista de solicitudes · paso 2: operación y condiciones · pasos 3-5 y ext. 3a/3b/3c: resolver. */
(function () {
  "use strict";

  const API = "/api/facturacion/aprobaciones";
  const TIPO_FACTURA = { PUNTUAL: "Factura manual", RECURRENTE: "Factura recurrente", RECTIFICATIVA: "Factura rectificativa" };
  const ESTADO = { PENDIENTE: ["Pendiente", "aviso"], APROBADA: ["Aprobada", "exito"], RECHAZADA: ["Rechazada", "error"] };

  const filas = document.getElementById("filas");
  const tabla = document.querySelector(".tabla--aprobaciones");
  const mas = document.getElementById("mas");
  const errorPagina = document.getElementById("error-pagina");
  const panel = document.getElementById("panel");
  const titulo = document.getElementById("panel-titulo");
  const vistaPendiente = document.getElementById("vista-pendiente");
  const vistaResuelta = document.getElementById("vista-resuelta");
  const solicitante = document.getElementById("solicitante");
  const datos = document.getElementById("datos");
  const form = document.getElementById("resolver");
  const comentario = document.getElementById("comentario");
  const errorPanel = document.getElementById("error-panel");
  const textoResuelta = document.getElementById("texto-resuelta");
  const botones = form.querySelectorAll("[data-decision]");

  let solicitudes = [];
  let cursor = null;
  let detalle = null;
  let enviando = false;

  // Los importes llegan como texto (NFR9); la lista del Penpot omite los céntimos cuando son cero.
  const importeCorto = (valor, moneda) => TH.formatoImporte(valor, moneda).replace(/[.,]00(?=\s|$)/, "");
  const dosCifras = (n) => String(n).padStart(2, "0");
  const fechaCorta = (iso) => { const d = new Date(iso); return dosCifras(d.getDate()) + "/" + dosCifras(d.getMonth() + 1); };

  function operacion(s) {
    if (!s.factura) return s.motivo;
    return TH.t(TIPO_FACTURA[s.factura.tipo_factura] || "Factura") + " " + importeCorto(s.factura.subtotal, s.factura.moneda);
  }

  function tituloDetalle(s) {
    if (s.factura) return TH.t(TIPO_FACTURA[s.factura.tipo_factura] || "Factura") + " · " + s.factura.referencia;
    return [s.motivo, s.cliente && s.cliente.nombre].filter(Boolean).join(" · ");
  }

  function renderizarLista() {
    filas.replaceChildren();
    for (const s of solicitudes) {
      const fila = filas.insertRow();
      fila.className = "navegable";
      fila.classList.toggle("seleccionada", !!detalle && detalle.id === s.id);
      fila.tabIndex = 0;
      fila.setAttribute("aria-selected", String(!!detalle && detalle.id === s.id));
      fila.insertCell().textContent = operacion(s);
      fila.insertCell().textContent = s.cliente ? s.cliente.nombre : "—";
      const [texto, tipo] = ESTADO[s.estado] || [s.estado, "neutra"];
      const insignia = document.createElement("span");
      insignia.className = "insignia insignia--" + tipo;
      insignia.textContent = TH.t(texto);
      fila.insertCell().append(insignia);
      fila.addEventListener("click", () => abrir(s.id));
      fila.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(s.id); } });
    }
    if (!solicitudes.length) {
      const celda = filas.insertRow().insertCell();
      celda.colSpan = 3;
      celda.textContent = TH.t("No hay solicitudes de aprobación.");
    }
    mas.classList.toggle("oculto", !cursor);
  }

  function dato(etiqueta, valor) {
    const dt = document.createElement("dt");
    dt.textContent = TH.t(etiqueta);
    const dd = document.createElement("dd");
    dd.textContent = valor;
    datos.append(dt, dd);
  }

  function renderizarDetalle() {
    if (!detalle) { panel.classList.add("oculto"); return; }
    const s = detalle;
    panel.classList.remove("oculto");
    titulo.textContent = tituloDetalle(s);
    const resuelta = s.estado !== "PENDIENTE";
    panel.classList.toggle("resuelta", resuelta);
    vistaPendiente.classList.toggle("oculto", resuelta);
    vistaResuelta.classList.toggle("oculto", !resuelta);
    if (resuelta) {  // 15b · ext. 3c
      textoResuelta.textContent = TH.t(s.estado === "APROBADA" ? "Aprobada por {nombre} el {fecha}. No se puede volver a resolver." : "Rechazada por {nombre} el {fecha}. No se puede volver a resolver.", {
        nombre: s.resuelta_por ? s.resuelta_por.nombre : "—", fecha: s.fecha_resolucion ? fechaCorta(s.fecha_resolucion) : "—",
      });
      return;
    }
    solicitante.textContent = TH.t(s.propia ? "Solicitada por {nombre} (puedes aprobar tu propia solicitud)" : "Solicitada por {nombre}", { nombre: s.solicitada_por.nombre });
    datos.replaceChildren();
    dato("Cliente", s.cliente ? s.cliente.razon_social || s.cliente.nombre : "—");
    if (s.factura) {
      dato("Concepto", s.factura.concepto || "—");
      dato("Importe", TH.t("{importe} + IVA", { importe: TH.formatoImporte(s.factura.subtotal, s.factura.moneda) }));
    } else if (s.suscripcion) {
      dato("Concepto", s.suscripcion.tarifa);
      dato("Importe", TH.t("{importe}/mes", { importe: TH.formatoImporte(s.suscripcion.cuota_mensual_acordada, s.suscripcion.moneda) }));
    }
    dato("Motivo de la excepción", s.motivo);
    dato("Histórico medio", s.historico_medio ? TH.t("{importe}/mes", { importe: TH.formatoImporte(s.historico_medio) }) : "—");
  }

  async function cargarLista(ampliar = false) {
    try {
      const pagina = await TH.api("GET", API + (ampliar ? "?cursor=" + encodeURIComponent(cursor) : ""));
      solicitudes = ampliar ? [...solicitudes, ...pagina.resultados] : pagina.resultados;
      cursor = pagina.siguiente;
      errorPagina.classList.add("oculto");
    } catch (err) {
      TH.mostrarError(err, errorPagina);
    }
    renderizarLista();
  }

  async function abrir(id) {
    errorPanel.classList.add("oculto");
    try {
      detalle = await TH.api("GET", API + "/" + encodeURIComponent(id));
      const fila = solicitudes.findIndex((s) => s.id === id);
      if (fila >= 0) solicitudes[fila] = detalle;
      const url = new URL(location.href);
      url.searchParams.set("id", id);
      history.replaceState(null, "", url);
      if (detalle.id !== (comentario.dataset.solicitud || "")) comentario.value = "";
      comentario.dataset.solicitud = detalle.id;
    } catch (err) {
      TH.mostrarError(err, errorPagina);
    }
    renderizarLista();
    renderizarDetalle();
  }

  async function resolver(decision) {
    if (!detalle || enviando) return;
    enviando = true;
    botones.forEach((b) => { b.disabled = true; });
    errorPanel.classList.add("oculto");
    try {
      const r = await TH.api("POST", API + "/" + encodeURIComponent(detalle.id) + "/resolver", { decision, motivo: comentario.value.trim(), version: detalle.version });
      if (decision === "APROBADA" && r.siguiente) { location.href = r.siguiente; return; }       // paso 5: la emisión continúa en CU-12
      if (decision === "PEDIR_INFO" && r.completar_informacion) { location.href = r.completar_informacion; return; }  // 3a → 14
      TH.mensaje("exito", { APROBADA: "Solicitud aprobada", RECHAZADA: "Rechazo registrado", PEDIR_INFO: "Solicitud pendiente de información" }[decision]);
      detalle = r;
      await cargarLista();
      renderizarDetalle();
    } catch (err) {
      if (err.estado === 409) {  // 3c (otro administrador la resolvió) o versión obsoleta: se recarga la solicitud
        if (err.codigo !== "solicitud_ya_resuelta") TH.mensaje("aviso", err.message);
        await abrir(detalle.id);
      } else TH.mostrarError(err, errorPanel, form);
    } finally {
      enviando = false;
      botones.forEach((b) => { b.disabled = false; });
    }
  }

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    if (!sesion.permisos.includes("aprobaciones.resolver")) {
      TH.mostrarError(new Error("No tienes permiso para esta operación."), errorPagina);
      return;
    }
    botones.forEach((b) => b.addEventListener("click", () => resolver(b.dataset.decision)));
    form.addEventListener("submit", (e) => e.preventDefault());
    mas.addEventListener("click", () => cargarLista(true));
    document.addEventListener("th:idioma", () => { renderizarLista(); renderizarDetalle(); });
    cargarLista().then(() => {
      const id = TH.param("id") || (solicitudes.find((s) => s.estado === "PENDIENTE") || solicitudes[0] || {}).id;
      if (id) abrir(id);
    });
  });
})();
