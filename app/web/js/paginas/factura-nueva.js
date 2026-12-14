/* Pantalla 12 Nueva factura manual · CU-10 pasos 1-3 (3a) y CU-12 pasos 1-2 (1a: la rectificativa se prepara en 13).
   El total y las alertas de política (FR14, FR23) los calcula el servidor en Decimal (NFR9). */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const form = $("form");
  const CAMPOS_ALERTA = ["subtotal", "porcentaje_iva", "fecha_vencimiento"];
  let demora;
  let solicitud = 0;

  const tipo = () => form.elements.tipo.value;

  function limpiarAlertas() {
    for (const c of CAMPOS_ALERTA) {
      $("error-" + c).textContent = "";
      form.elements[c].removeAttribute("aria-invalid");
    }
  }

  function marcar(campo, texto) {
    const el = $("error-" + campo);
    if (!el) return;
    el.textContent = TH.t(texto);
    form.elements[campo].setAttribute("aria-invalid", "true");
  }

  function datos() {
    return {
      tipo: "PUNTUAL", id_cliente: form.elements.id_cliente.value, concepto: form.elements.concepto.value,
      subtotal: form.elements.subtotal.value, porcentaje_iva: form.elements.porcentaje_iva.value,
      fecha_vencimiento: form.elements.fecha_vencimiento.value || null,
    };
  }

  // CU-10 paso 3: comprueba la política mientras se rellena (no guarda nada)
  async function calcular() {
    const numero = ++solicitud;
    const d = datos();
    if (!d.id_cliente || !d.subtotal.trim()) {
      limpiarAlertas();
      $("total").textContent = "—";
      $("alerta").classList.add("oculto");
      return;
    }
    try {
      const r = await TH.api("POST", FC.API + "/calcular", d);
      if (numero !== solicitud) return;
      limpiarAlertas();
      $("total").textContent = TH.formatoImporte(r.importe_total, monedaCliente());
      for (const a of r.alertas) marcar(a.campo, a.mensaje);
      $("alerta").classList.toggle("oculto", !r.requiere_aprobacion);
    } catch (err) {
      if (numero !== solicitud) return;
      limpiarAlertas();
      $("total").textContent = "—";
      for (const campo in err.detalles || {}) marcar(campo, err.detalles[campo]);
    }
  }

  function monedaCliente() {
    const o = form.elements.id_cliente.selectedOptions[0];
    return o && o.dataset.moneda;
  }

  async function cargarClientes() {
    const sel = form.elements.id_cliente;
    const { resultados } = await TH.api("GET", FC.API + "/clientes");
    const vacia = new Option(TH.t("Selecciona un cliente"), "");
    sel.replaceChildren(vacia);
    for (const c of resultados) {
      const o = new Option(c.nombre + " · " + c.nif, c.id);
      o.dataset.moneda = c.moneda;
      o.dataset.nif = c.nif;
      sel.append(o);
    }
    sel.value = TH.param("id_cliente") || ""; // desde 06 Ficha de cliente (DECISIONES B10)
  }

  // CU-12 1a: se elige la factura original emitida del cliente y se continúa en la pantalla 13
  async function cargarOriginales() {
    const sel = form.elements.id_factura_original;
    sel.replaceChildren(new Option(TH.t("Selecciona la factura original"), ""));
    const o = form.elements.id_cliente.selectedOptions[0];
    if (!o || !o.value) return;
    const { resultados } = await TH.api("GET", FC.API + "?" + new URLSearchParams({ q: o.dataset.nif, tam: 200 }));
    for (const f of resultados) {
      if (f.cliente.id === o.value && f.estado_emision === "EMITIDA" && f.tipo_factura !== "RECTIFICATIVA") {
        sel.append(new Option(f.numero + " · " + TH.formatoImporte(f.importe_total, f.moneda), f.id));
      }
    }
  }

  function cambiarTipo() {
    const rect = tipo() === "RECTIFICATIVA";
    $("campo-original").classList.toggle("oculto", !rect);
    $("campos-puntual").classList.toggle("oculto", rect);
    $("alerta").classList.add("oculto");
    if (rect) cargarOriginales().catch((e) => TH.mostrarError(e));
    else calcular();
  }

  async function enviar(e) {
    e.preventDefault();
    const destino = e.submitter && e.submitter.value;
    if (tipo() === "RECTIFICATIVA") {
      const original = form.elements.id_factura_original.value;
      if (!original) {
        form.elements.id_factura_original.setAttribute("aria-invalid", "true");
        TH.mostrarError(new Error("Selecciona la factura original."), $("error-pagina"));
        return;
      }
      location.href = "/factura-rectificativa.html?id=" + encodeURIComponent(original);
      return;
    }
    const botones = form.querySelectorAll("button");
    botones.forEach((b) => (b.disabled = true));
    try {
      const f = await TH.api("POST", FC.API, datos()); // CU-10 pasos 1-2 / CU-12 paso 2: borrador
      location.href = (destino === "borrador" ? "/factura-borrador.html?id=" : "/factura-vista-previa.html?id=") + encodeURIComponent(f.id);
    } catch (err) {
      TH.mostrarError(err, $("error-pagina"), form);
      botones.forEach((b) => (b.disabled = false));
    }
  }

  document.addEventListener("th:listo", async ({ detail: sesion }) => {
    FC.migas($("migas"), [TH.t("Nueva factura")]);
    if (!sesion.permisos.includes("facturas.crear_manual")) {
      TH.mostrarError(new Error("No tienes permiso para esta operación."), $("error-pagina"));
      form.classList.add("oculto");
      return;
    }
    try {
      await cargarClientes();
    } catch (err) {
      TH.mostrarError(err, $("error-pagina"));
    }
    form.addEventListener("submit", enviar);
    form.addEventListener("input", (e) => {
      if (e.target.name === "tipo" || e.target.name === "id_factura_original") return;
      clearTimeout(demora);
      demora = setTimeout(calcular, 300);
    });
    form.elements.id_cliente.addEventListener("change", () => (tipo() === "RECTIFICATIVA" ? cargarOriginales() : calcular()));
    for (const r of form.querySelectorAll('[name="tipo"]')) r.addEventListener("change", cambiarTipo);
    document.addEventListener("th:idioma", () => FC.migas($("migas"), [TH.t("Nueva factura")]));
  });
})();
