/* 07 Nuevo acuerdo comercial · CU-07 pasos 1-4 y ext. 2a.
   La cuota, el prorrateo (FR15) y el aviso de fuera de política los calcula el servidor (vista previa). */
(function () {
  "use strict";

  const id = TH.param("id");
  const form = document.getElementById("form");
  const errorPagina = document.getElementById("error-pagina");
  const guardar = document.getElementById("guardar");
  const contrato = document.getElementById("contrato");
  const zona = document.getElementById("zona");
  const fichaUrl = "/cliente.html?id=" + encodeURIComponent(id || "");
  let opciones = null;
  let previa = 0;
  let demora;

  function opcion(select, valor, texto) {
    const o = document.createElement("option");
    o.value = valor;
    o.textContent = texto;
    select.append(o);
  }

  // CU-07 paso 4 (vista previa) y 2a: se pide al servidor con cada cambio.
  async function vistaPrevia() {
    const numero = ++previa;
    const caja = document.getElementById("prorrateo");
    const aviso = document.getElementById("aviso-2a");
    const fuera = document.getElementById("fuera-politica");
    if (!form.fecha_inicio.value || !form.id_tarifa.value) {
      caja.classList.add("oculto");
      return;
    }
    let r;
    try {
      r = await TH.api("POST", "/api/gestion/clientes/" + encodeURIComponent(id) + "/acuerdo/vista-previa", {
        fecha_inicio: form.fecha_inicio.value, id_tarifa: form.id_tarifa.value,
        condiciones_pago: form.condiciones_pago.value, descuento: form.descuento.value,
      });
    } catch (err) {
      if (numero === previa) caja.classList.add("oculto");
      return;
    }
    if (numero !== previa) return;
    const p = r.prorrateo;
    const importe = TH.formatoImporte(p.importe_primera_cuota, r.moneda);
    const texto = document.getElementById("prorrateo-texto");
    const [, mes, dia] = p.fecha_inicio.split("-");
    if (p.prorrateada) {
      texto.textContent = TH.t("Prorrateo: alta el {fecha} → primera cuota por {dias} días = {importe} + IVA", { fecha: dia + "/" + mes, dias: p.dias, importe });
    } else {
      texto.textContent = TH.t("Alta el día 1 → primera cuota completa = {importe} + IVA", { importe });
    }
    caja.classList.remove("oculto");

    if (r.descuento_fuera_de_politica) form.descuento.setAttribute("aria-invalid", "true");
    else form.descuento.removeAttribute("aria-invalid");
    fuera.classList.toggle("oculto", !r.descuento_fuera_de_politica);
    fuera.textContent = TH.t("Fuera de política (máx. {max}%)", { max: Number(r.descuento_maximo) });
    const condicion = opciones.politica.condiciones_pago.find((c) => c.texto === form.condiciones_pago.value);
    const motivos = [];
    if (r.descuento_fuera_de_politica) motivos.push("El descuento supera la política.");
    if (condicion && !condicion.dentro_de_politica) motivos.push("Las condiciones de pago superan el plazo de la política.");
    const lista = document.getElementById("motivos-2a");
    lista.replaceChildren(...motivos.map((m) => {
      const s = document.createElement("span");
      s.dataset.i18n = s.dataset.i18nEs = m;
      s.textContent = TH.t(m);
      return s;
    }));
    aviso.classList.toggle("oculto", !motivos.length);
  }

  function programarVistaPrevia() {
    clearTimeout(demora);
    demora = setTimeout(vistaPrevia, 250);
  }

  function adjuntar() {
    const f = contrato.files[0];
    const adjunto = document.getElementById("adjunto");
    adjunto.classList.toggle("oculto", !f);
    zona.removeAttribute("aria-invalid");
    if (f) adjunto.textContent = f.name + "  ·  " + TH.t("adjuntado");
  }

  async function enviar(e) {
    e.preventDefault();
    const datos = new FormData(form);
    const faltan = ["fecha_inicio", "id_tarifa", "id_comercial", "condiciones_pago"].filter((c) => !form.elements[c].value);
    if (!contrato.files.length) faltan.push("contrato");
    if (faltan.length) {
      const err = new TH.ErrorApi(400, { mensaje: "Revisa los datos marcados.", detalles: Object.fromEntries(faltan.map((c) => [c, ""])) });
      TH.mostrarError(err, errorPagina, form);
      if (faltan.includes("contrato")) zona.setAttribute("aria-invalid", "true");
      return;
    }
    guardar.disabled = true;
    try {
      const r = await TH.api("POST", "/api/gestion/clientes/" + encodeURIComponent(id) + "/acuerdo", datos);
      if (r.retenida) Gestion.avisarAlVolver("aviso", "Acuerdo pendiente de aprobación", "Se enviará a Aprobaciones (CU-14).");
      else Gestion.avisarAlVolver("exito", "Acuerdo registrado y facturación programada");
      location.href = fichaUrl;
    } catch (err) {
      guardar.disabled = false;
      TH.mostrarError(err, errorPagina, form);
      if (err.detalles && err.detalles.contrato) zona.setAttribute("aria-invalid", "true");
      const lista = Object.values(err.detalles || {}).map((v) => TH.t(v)).join(" ");
      if (lista) errorPagina.insertAdjacentText("beforeend", lista);
    }
  }

  document.addEventListener("th:listo", async () => {
    document.getElementById("cancelar").href = fichaUrl;
    if (!id) {
      TH.mostrarError(new Error("Cliente no encontrado"), errorPagina);
      form.classList.add("oculto");
      return;
    }
    try {
      const [ficha, ops] = await Promise.all([Gestion.cargar(id), TH.api("GET", "/api/gestion/clientes/" + encodeURIComponent(id) + "/acuerdo/opciones")]);
      opciones = ops;
      const miga = document.getElementById("miga-cliente");
      miga.textContent = ficha.nombre_empresa;
      miga.href = fichaUrl;
      for (const t of ops.tarifas) opcion(form.id_tarifa, t.id, t.nombre + " · " + Gestion.tramo(t.ingreso_anual_min, t.ingreso_anual_max, t.moneda));
      for (const c of ops.comerciales) opcion(form.id_comercial, c.id, c.nombre);
      for (const c of ops.politica.condiciones_pago) opcion(form.condiciones_pago, c.texto, TH.t(c.texto));
      // Comercial por defecto: el responsable de la última suscripción, si lo hay.
      if (ficha.suscripcion) form.id_comercial.value = ficha.suscripcion.comercial.id;
    } catch (err) {
      TH.mostrarError(err, errorPagina);
      form.classList.add("oculto");
      return;
    }
    form.fecha_inicio.value = new Date().toISOString().slice(0, 10);
    for (const campo of ["fecha_inicio", "id_tarifa", "condiciones_pago", "descuento"]) {
      form.elements[campo].addEventListener("input", programarVistaPrevia);
      form.elements[campo].addEventListener("change", programarVistaPrevia);
    }
    contrato.addEventListener("change", adjuntar);
    ["dragenter", "dragover"].forEach((ev) => zona.addEventListener(ev, () => zona.classList.add("arrastrando")));
    ["dragleave", "drop"].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove("arrastrando")));
    form.addEventListener("submit", enviar);
    document.addEventListener("th:idioma", () => { adjuntar(); vistaPrevia(); });
    vistaPrevia();
  });
})();
