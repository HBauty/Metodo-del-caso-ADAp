/* Pantalla 14 Modificar borrador · CU-11 pasos 1-3 y ext. 1a. Toda edición envía la versión leída (NFR8). */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const form = $("form");
  const id = TH.param("id");
  let f = null;

  const decimalVisible = (v) => (v == null ? "" : TH.idioma === "en" ? v : String(v).replace(".", ","));

  // CU-11 1a: la factura ya está emitida -> se bloquea y se indica la rectificativa (CU-12)
  function bloquear(emitida) {
    $("campos").disabled = true;
    form.querySelectorAll("button").forEach((b) => (b.disabled = true));
    $("emitida").classList.toggle("oculto", !emitida);
  }

  function renderizar() {
    FC.migas($("migas"), [f.numero]);
    $("titulo").textContent = TH.t("Borrador {numero}", { numero: f.numero });
    $("estado").replaceChildren(FC.insignia(FC.ESTADOS[f.estado]));
    $("cliente").replaceChildren(new Option(f.cliente.nombre, f.cliente.id));
    $("ir-rectificativa").href = "/factura.html?id=" + encodeURIComponent(f.id);
  }

  function rellenar() {
    const rect = f.tipo_factura === "RECTIFICATIVA";
    form.elements.concepto.value = f.concepto;
    form.elements.condiciones.value = f.condiciones || "";
    const importe = $("importe");
    importe.name = rect ? "nueva_base" : "subtotal";
    importe.value = decimalVisible(rect ? f.factura_original.nueva_base : f.subtotal);
    const etiqueta = $("importe-etiqueta");
    etiqueta.dataset.i18nEs = rect ? "Nueva base" : "Importe (sin IVA)";
    etiqueta.textContent = TH.t(etiqueta.dataset.i18nEs);
    const venc = form.elements.fecha_vencimiento;
    venc.value = f.fecha_vencimiento || "";
    venc.disabled = f.tipo_factura !== "PUNTUAL"; // CU-08 / CU-12: el vencimiento de cuotas y rectificativas lo fija la emisión
  }

  async function cargar() {
    f = await TH.api("GET", FC.API + "/" + encodeURIComponent(id || ""));
    $("rejilla").classList.remove("oculto");
    $("nota").classList.remove("oculto");
    renderizar();
    rellenar();
    if (f.estado_emision !== "BORRADOR") bloquear(true);
    else if (!f.acciones.editar) {
      bloquear(false);
      TH.mostrarError(new Error("No tienes permiso para esta operación."), $("error-pagina"));
    }
  }

  async function guardar(e) {
    e.preventDefault();
    const emitir = e.submitter && e.submitter.value === "emitir";
    const cambios = { version: f.version, concepto: form.elements.concepto.value, condiciones: form.elements.condiciones.value };
    const importe = $("importe");
    cambios[importe.name] = importe.value;
    if (!form.elements.fecha_vencimiento.disabled) cambios.fecha_vencimiento = form.elements.fecha_vencimiento.value;
    if (emitir) cambios.emitir = true;
    const botones = form.querySelectorAll("button");
    botones.forEach((b) => (b.disabled = true));
    try {
      await TH.api("PATCH", FC.API + "/" + encodeURIComponent(id), cambios); // CU-11 paso 3: guarda, audita y (si se pide) emite
      FC.avisarAlVolver(emitir ? "Factura emitida" : "Borrador guardado");
      location.href = "/facturas.html";
    } catch (err) {
      TH.mostrarError(err, $("error-pagina"), form);
      botones.forEach((b) => (b.disabled = false));
      if (err.codigo === "factura_no_editable") bloquear(true);
      else if (err.codigo !== "conflicto_concurrencia" && err.codigo !== "datos_invalidos") {
        // p. ej. requiere_aprobacion: el borrador se guardó; se relee para tener la versión nueva
        f = await TH.api("GET", FC.API + "/" + encodeURIComponent(id));
        renderizar();
      }
    }
  }

  document.addEventListener("th:listo", async () => {
    try {
      await cargar();
    } catch (err) {
      TH.mostrarError(err, $("error-pagina"));
      return;
    }
    form.addEventListener("submit", guardar);
    document.addEventListener("th:idioma", renderizar);
  });
})();
