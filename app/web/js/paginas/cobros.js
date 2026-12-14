/* CU-09 Verificar y conciliar cobros · pantalla 17.
   Pasos 1-4 los hace el sistema (planificador); aquí se consultan los movimientos y, en la ext. 2a
   (discrepancia de importe), el Lector asignado o el Administrador revisa la diferencia (paso 7). */
(function () {
  "use strict";

  const API = "/api/facturacion/cobros";
  const ESTADO = { PAGADA: ["Pagada", "exito"], PARCIAL: ["Parcial", "aviso"], SIN_ASOCIAR: ["Sin asociar", "neutra"], PENDIENTE: ["Pendiente", "info"] };

  const filas = document.getElementById("filas");
  const mas = document.getElementById("mas");
  const sincronizacion = document.getElementById("sincronizacion");
  const errorPagina = document.getElementById("error-pagina");
  const revision = document.getElementById("revision");
  const revisionTitulo = document.getElementById("revision-titulo");
  const discrepancia = document.getElementById("discrepancia");
  const form = document.getElementById("form-revision");
  const accion = document.getElementById("accion");
  const nota = document.getElementById("nota");
  const errorRevision = document.getElementById("error-revision");
  const confirmar = document.getElementById("confirmar");

  let movimientos = [];
  let cursor = null;
  let ultima = null;
  let detalle = null;
  let puedeRevisar = false;

  const locale = () => (TH.idioma === "en" ? "en-GB" : "es-ES");
  const dosCifras = (n) => String(n).padStart(2, "0");
  const fechaCorta = (iso) => { const d = new Date(iso); return dosCifras(d.getDate()) + "/" + dosCifras(d.getMonth() + 1); };

  function textoSincronizacion() {
    if (!ultima) return TH.t("Sin sincronizaciones con bancos y pasarelas todavía");
    const d = new Date(ultima);
    const hora = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
    const dia = d.toDateString() === new Date().toDateString() ? TH.t("hoy") : d.toLocaleDateString(locale());
    return TH.t("Última sincronización con bancos y pasarelas: {cuando}", { cuando: dia + " " + hora });
  }

  function etiquetaAccion(codigo, m) {
    if (codigo === "MANTENER_PARCIAL") {
      const dif = String(m.diferencia || "");
      return dif.startsWith("-")
        ? TH.t("Mantener parcial y reclamar {importe}", { importe: TH.formatoImporte(dif.slice(1), m.factura.moneda) })
        : TH.t("Mantener parcial");
    }
    return TH.t({ ACEPTAR_PAGO: "Aceptar el pago y marcar la factura como pagada", DESASOCIAR: "Desasociar el movimiento de la factura" }[codigo] || codigo);
  }

  function renderizarLista() {
    filas.replaceChildren();
    for (const m of movimientos) {
      const fila = filas.insertRow();
      fila.className = "navegable";
      fila.tabIndex = 0;
      const sel = !!detalle && detalle.id === m.id;
      fila.classList.toggle("seleccionada", sel);
      fila.setAttribute("aria-selected", String(sel));
      fila.insertCell().textContent = fechaCorta(m.fecha_operacion);
      fila.insertCell().textContent = m.origen;
      fila.insertCell().textContent = m.ordenante || TH.t("Desconocido");
      fila.insertCell().textContent = TH.formatoImporte(m.importe, m.moneda);
      fila.insertCell().textContent = m.factura ? m.factura.numero_factura : "—";
      fila.insertCell().textContent = m.diferencia == null ? "—" : TH.formatoImporte(m.diferencia, m.factura.moneda);
      const [texto, tipo] = ESTADO[m.estado] || [m.estado, "neutra"];
      const insignia = document.createElement("span");
      insignia.className = "insignia insignia--" + tipo;
      insignia.textContent = TH.t(texto);
      fila.insertCell().append(insignia);
      fila.addEventListener("click", () => abrir(m.id));
      fila.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(m.id); } });
    }
    if (!movimientos.length) {
      const celda = filas.insertRow().insertCell();
      celda.colSpan = 7;
      celda.textContent = TH.t("No hay movimientos de pago.");
    }
    mas.classList.toggle("oculto", !cursor);
    sincronizacion.textContent = textoSincronizacion();
  }

  function renderizarRevision() {
    const visible = !!detalle && puedeRevisar && detalle.acciones && detalle.acciones.length > 0;
    revision.classList.toggle("oculto", !visible);
    if (!visible) return;
    const m = detalle;
    revisionTitulo.textContent = TH.t("Revisión manual · {cliente}", { cliente: m.factura.cliente.nombre });
    discrepancia.textContent = TH.t("Pago {pago} ≠ factura {factura}. No se liquida automáticamente.", {
      pago: TH.formatoImporte(m.importe, m.moneda), factura: TH.formatoImporte(m.factura.importe_total, m.factura.moneda),
    });
    const elegida = accion.value;
    accion.replaceChildren(...m.acciones.map((codigo) => new Option(etiquetaAccion(codigo, m), codigo)));
    if (m.acciones.includes(elegida)) accion.value = elegida;
  }

  async function cargarLista(ampliar = false) {
    try {
      const pagina = await TH.api("GET", API + (ampliar ? "?cursor=" + encodeURIComponent(cursor) : ""));
      movimientos = ampliar ? [...movimientos, ...pagina.resultados] : pagina.resultados;
      cursor = pagina.siguiente;
      ultima = pagina.ultima_sincronizacion;
      errorPagina.classList.add("oculto");
    } catch (err) {
      TH.mostrarError(err, errorPagina);
    }
    renderizarLista();
  }

  async function abrir(id) {
    errorRevision.classList.add("oculto");
    try {
      const nuevo = await TH.api("GET", API + "/" + encodeURIComponent(id));
      if (!detalle || detalle.id !== nuevo.id) nota.value = "";
      detalle = nuevo;
      const url = new URL(location.href);
      url.searchParams.set("id", id);
      history.replaceState(null, "", url);
    } catch (err) {
      TH.mostrarError(err, errorPagina);
    }
    renderizarLista();
    renderizarRevision();
  }

  async function confirmarRevision(evento) {
    evento.preventDefault();
    if (!detalle) return;
    confirmar.disabled = true;
    try {
      detalle = await TH.api("POST", API + "/" + encodeURIComponent(detalle.id) + "/revisar", { accion: accion.value, nota: nota.value.trim() });
      nota.value = "";
      TH.mensaje("exito", "Conciliación confirmada");
      await cargarLista();
      renderizarRevision();
    } catch (err) {
      TH.mostrarError(err, errorRevision, form);
    } finally {
      confirmar.disabled = false;
    }
  }

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    if (!sesion.permisos.includes("cobros.consultar")) {
      TH.mostrarError(new Error("No tienes permiso para esta operación."), errorPagina);
      return;
    }
    puedeRevisar = sesion.permisos.includes("cobros.revisar_diferencia");
    form.addEventListener("submit", confirmarRevision);
    mas.addEventListener("click", () => cargarLista(true));
    document.addEventListener("th:idioma", () => { renderizarLista(); renderizarRevision(); });
    cargarLista().then(() => {
      const id = TH.param("id") || (movimientos.find((m) => m.estado === "PARCIAL") || {}).id;
      if (id) abrir(id);
    });
  });
})();
