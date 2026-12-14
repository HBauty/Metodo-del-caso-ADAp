/* Pantalla 13 Factura rectificativa · CU-12 ext. 1a (y CU-11 1a). La diferencia la calcula el servidor (NFR9). */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const form = $("form");
  const id = TH.param("id"); // factura original
  let original = null;
  let demora;
  let solicitud = 0;

  function datos() {
    return {
      tipo: "RECTIFICATIVA", id_factura_original: id, nueva_base: form.elements.nueva_base.value,
      motivo_rectificacion: form.elements.motivo_rectificacion.value, observaciones: form.elements.observaciones.value,
    };
  }

  function renderizar() {
    const o = original;
    FC.migas($("migas"), [o.numero, TH.t("Rectificativa")]);
    $("titulo").textContent = TH.t("Rectificar {numero}", { numero: o.numero });
    $("t-original").textContent = TH.t("Original · {numero}", { numero: o.numero });
    $("t-nueva").textContent = TH.t("Rectificativa · {numero}", { numero: o.numero + "-R" });
    $("o-concepto").textContent = o.concepto;
    $("o-base").textContent = FC.importe(o.subtotal, o);
    $("o-iva").textContent = FC.importe(o.importe_iva, o);
    $("o-total").textContent = FC.importe(o.importe_total, o);
    $("cancelar").href = "/factura.html?id=" + encodeURIComponent(o.id);
  }

  async function calcular() {
    const numero = ++solicitud;
    const error = $("error-nueva_base");
    error.textContent = "";
    form.elements.nueva_base.removeAttribute("aria-invalid");
    if (!form.elements.nueva_base.value.trim()) {
      $("diferencia").textContent = "—";
      return;
    }
    try {
      const r = await TH.api("POST", FC.API + "/calcular", datos());
      if (numero !== solicitud) return;
      $("diferencia").textContent = FC.importe(r.importe_total, original);
      if (r.alertas.length) error.textContent = r.alertas.map((a) => TH.t(a.mensaje)).join(" · ");
    } catch (err) {
      if (numero !== solicitud) return;
      $("diferencia").textContent = "—";
      error.textContent = TH.t((err.detalles && Object.values(err.detalles)[0]) || err.message);
      form.elements.nueva_base.setAttribute("aria-invalid", "true");
    }
  }

  document.addEventListener("th:listo", async () => {
    try {
      original = await TH.api("GET", FC.API + "/" + encodeURIComponent(id || ""));
      if (!original.acciones.rectificar) {
        // Emitida y no rectificativa: lo que falta es el permiso (facturas.crear_manual), no el estado.
        const rectificable = original.estado_emision === "EMITIDA" && original.tipo_factura !== "RECTIFICATIVA";
        throw new Error(rectificable ? "No tienes permiso para esta operación." : "Solo se puede rectificar una factura emitida.");
      }
    } catch (err) {
      TH.mostrarError(err, $("error-pagina"));
      return;
    }
    form.classList.remove("oculto");
    renderizar();
    form.elements.nueva_base.addEventListener("input", () => {
      clearTimeout(demora);
      demora = setTimeout(calcular, 300);
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const boton = e.submitter;
      boton.disabled = true;
      try {
        const r = await TH.api("POST", FC.API, datos()); // CU-12 1a: borrador vinculado a la original
        location.href = "/factura-vista-previa.html?id=" + encodeURIComponent(r.id);
      } catch (err) {
        TH.mostrarError(err, $("error-pagina"), form);
        boton.disabled = false;
      }
    });
    document.addEventListener("th:idioma", renderizar);
  });
})();
