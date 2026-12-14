/* Paquete C1 · utilidades comunes de las pantallas de facturas (10 a 14): textos de estado, insignias y la hoja
   de vista previa del PDF (pantallas 11 y 12b). Los datos salen siempre de la API; aquí solo se presentan. */
(function () {
  "use strict";

  const API = "/api/facturacion/facturas";

  // Insignia «Estado» (presentacion.estado_visible) y «Envío» (presentacion.envio)
  const ESTADOS = {
    BORRADOR: ["Borrador", "neutra"], PENDIENTE_APROBACION: ["Pendiente de aprobación", "aviso"],
    EMITIDA: ["Emitida", "info"], ENVIADA: ["Enviada", "info"], PARCIAL: ["Parcial", "aviso"], VENCIDA: ["Vencida", "error"],
    PAGADA: ["Pagada", "exito"], INCOBRABLE: ["Incobrable", "error"], ANULADA: ["Anulada", "neutra"],
    SEGUIMIENTO_PAUSADO: ["En disputa", "aviso"],
  };
  const ENVIOS = { ENTREGADA: ["Entregada", "exito"], ENVIADA: ["Enviada", "info"], REBOTE: ["Rebote", "error"], PENDIENTE: ["Pendiente", "neutra"] };
  const TIPOS = { RECURRENTE: "Recurrente", PUNTUAL: "Manual", RECTIFICATIVA: "Rectificativa" };

  function insignia(par) {
    const span = document.createElement("span");
    span.className = "insignia insignia--" + (par ? par[1] : "neutra");
    span.textContent = par ? TH.t(par[0]) : "—";
    return span;
  }

  function importe(valor, factura) { return TH.formatoImporte(valor, factura && factura.moneda); }

  function porcentaje(valor) { return String(Number(valor)) + "%"; }

  /* Hoja de vista previa (pantallas 11 y 12b). `simple`: sin cabecera de tabla ni línea de IVA (12b). */
  function hoja(contenedor, f, opciones) {
    const o = opciones || {};
    contenedor.replaceChildren();
    const a = document.createElement(o.enlace ? "a" : "div");
    a.className = "hoja" + (o.simple ? " hoja--simple" : "");
    if (o.enlace) {
      a.href = TH.rutaDocumento(o.enlace);
      a.target = "_blank";
      a.rel = "noopener";
      a.setAttribute("aria-label", TH.t("Abrir el PDF"));
    }
    const cab = document.createElement("div");
    cab.className = "hoja__cab";
    const marca = document.createElement("strong");
    marca.textContent = "TURBINE";
    const titulo = document.createElement("span");
    titulo.textContent = o.titulo;
    cab.append(marca, titulo);
    const barras = document.createElement("div");
    barras.className = "hoja__barras";
    barras.setAttribute("aria-hidden", "true");
    barras.innerHTML = "<i></i><i></i><i></i>";
    const tabla = document.createElement("table");
    tabla.className = "hoja__tabla";
    if (!o.simple) {
      const tr = tabla.createTHead().insertRow();
      for (const texto of ["Concepto", "Importe"]) {
        const th = document.createElement("th");
        th.textContent = TH.t(texto);
        tr.append(th);
      }
    }
    const cuerpo = tabla.createTBody();
    const filas = [[f.concepto, importe(f.subtotal, f)]];
    if (!o.simple) filas.push([TH.t("IVA {p}", { p: porcentaje(f.porcentaje_iva) }), importe(f.importe_iva, f)]);
    for (const [c, v] of filas) {
      const tr = cuerpo.insertRow();
      tr.insertCell().textContent = c;
      tr.insertCell().textContent = v;
    }
    const total = document.createElement("p");
    total.className = "hoja__total";
    total.textContent = TH.t("Total {importe}", { importe: importe(f.importe_total, f) });
    const caja = document.createElement("div");
    caja.className = "hoja__caja";
    caja.append(tabla, total);
    a.append(cab, barras, caja);
    if (o.pie) {
      const pie = document.createElement("p");
      pie.className = "hoja__pie";
      pie.textContent = TH.t(o.pie);
      a.append(pie);
    }
    contenedor.append(a);
  }

  /* Rellena «Facturas / X / Y» con el primer tramo enlazado a la pantalla 10. */
  function migas(el, tramos) {
    el.replaceChildren();
    const enlace = document.createElement("a");
    enlace.href = "/facturas.html";
    enlace.textContent = TH.t("Facturas");
    el.append(enlace);
    for (const t of tramos) el.append(" / " + t);
  }

  /* Aviso que se lee en la pantalla siguiente (p. ej. «Borrador guardado» al volver a 10). */
  function avisarAlVolver(titulo) { sessionStorage.setItem("th-factura-mensaje", titulo); }
  function mostrarAvisoPendiente() {
    const t = sessionStorage.getItem("th-factura-mensaje");
    if (t) {
      sessionStorage.removeItem("th-factura-mensaje");
      TH.mensaje("exito", t);
    }
  }

  window.FC = { API, ESTADOS, ENVIOS, TIPOS, insignia, importe, porcentaje, hoja, migas, avisarAlVolver, mostrarAvisoPendiente };
})();
