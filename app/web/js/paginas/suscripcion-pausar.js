/* 08 Pausar suscripción · CU-03 pasos 1-4 y ext. 3a (motivo y fecha de inicio obligatorios; la reactivación
   prevista es opcional, DECISIONES D2). Se muestra como diálogo sobre la ficha del cliente. */
(function () {
  "use strict";

  const id = TH.param("id");
  const form = document.getElementById("form");
  const dialogo = document.getElementById("dialogo");
  const errorPagina = document.getElementById("error-pagina");
  const errorForm = document.getElementById("error-form");
  const aviso3a = document.getElementById("aviso-3a");
  const fichaUrl = "/cliente.html?id=" + encodeURIComponent(id || "");
  let suscripcion = null;

  function marcar(campo, mensaje) {
    const entrada = form.elements[campo];
    const error = document.getElementById("e-" + campo);
    if (mensaje) {
      entrada.setAttribute("aria-invalid", "true");
      error.dataset.i18n = error.dataset.i18nEs = mensaje;
      error.textContent = TH.t(mensaje);
      error.classList.remove("oculto");
    } else {
      entrada.removeAttribute("aria-invalid");
      error.classList.add("oculto");
    }
  }

  async function enviar(e) {
    e.preventDefault();
    errorForm.classList.add("oculto");
    // CU-03 paso 4: ValidarDatosObligatorios(motivo, fechaInicio) antes de llamar al servidor (3a).
    const faltan = ["motivo", "fecha_inicio"].filter((c) => !form.elements[c].value.trim());
    for (const c of ["motivo", "fecha_inicio", "fecha_reactivacion"]) marcar(c, faltan.includes(c) ? "Campo obligatorio (ext. 3a)" : null);
    aviso3a.classList.toggle("oculto", !faltan.length);
    if (faltan.length) {
      form.elements[faltan[0]].focus();
      return;
    }
    const boton = document.getElementById("confirmar");
    boton.disabled = true;
    try {
      await TH.api("POST", "/api/gestion/suscripciones/" + encodeURIComponent(suscripcion.id) + "/pausar", {
        motivo: form.motivo.value.trim(), fecha_inicio: form.fecha_inicio.value,
        fecha_reactivacion: form.fecha_reactivacion.value || null, version: suscripcion.version,
      });
      Gestion.avisarAlVolver("exito", "Suscripción pausada", "Se detiene la emisión de facturas recurrentes.");
      location.href = fichaUrl;
    } catch (err) {
      boton.disabled = false;
      const d = err.detalles || {};
      if (d.motivo || d.fecha_inicio) aviso3a.classList.remove("oculto");
      for (const c in d) if (document.getElementById("e-" + c)) marcar(c, d[c]);
      if (!d.motivo && !d.fecha_inicio) TH.mostrarError(err, errorForm);
    }
  }

  document.addEventListener("th:listo", async ({ detail: sesion }) => {
    document.querySelectorAll(".volver").forEach((a) => { a.href = fichaUrl; });
    dialogo.addEventListener("cancel", () => { location.href = fichaUrl; });
    let ficha;
    try {
      ficha = await Gestion.cargar(id);
    } catch (err) {
      TH.mostrarError(err, errorPagina);
      return;
    }
    Gestion.cabecera(document.getElementById("cabecera"), ficha, sesion);
    suscripcion = ficha.suscripcion;
    if (!suscripcion || suscripcion.estado_suscripcion !== "ACTIVA" || suscripcion.pausa) {
      // Precondición de CU-03: el cliente tiene una suscripción activa.
      TH.mostrarError(new Error("Solo se puede pausar una suscripción activa."), errorPagina);
      return;
    }
    form.fecha_inicio.value = new Date().toISOString().slice(0, 10);
    form.addEventListener("submit", enviar);
    dialogo.showModal();
    form.motivo.focus();
  });
})();
