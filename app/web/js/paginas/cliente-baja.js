/* 09 Dar de baja cliente · CU-04 pasos 1-4 y ext. 3a (FR5, FR7, FR25). Diálogo sobre la ficha del cliente.
   Antes de confirmar se consultan en solo lectura las facturas pendientes o vencidas (IConsultaDeudas). */
(function () {
  "use strict";

  const id = TH.param("id");
  const form = document.getElementById("form");
  const dialogo = document.getElementById("dialogo");
  const errorPagina = document.getElementById("error-pagina");
  const fichaUrl = "/cliente.html?id=" + encodeURIComponent(id || "");
  let deudas = [];

  function pintarDeudas() {
    const caja = document.getElementById("impagos");
    caja.classList.toggle("oculto", !deudas.length);
    if (!deudas.length) return;
    const vencidas = deudas.every((f) => f.estado_cobro === "VENCIDA");
    const plantilla = deudas.length === 1
      ? (vencidas ? "1 factura vencida: {lista}" : "1 factura pendiente: {lista}")
      : (vencidas ? "{n} facturas vencidas: {lista}" : "{n} facturas pendientes: {lista}");
    const lista = deudas.map((f) => (f.numero_factura || "—") + " · " + TH.formatoImporte(f.importe_total, f.moneda)).join(", ");
    document.getElementById("impagos-texto").textContent = TH.t(plantilla, { n: deudas.length, lista });
  }

  async function enviar(e) {
    e.preventDefault();
    const boton = document.getElementById("confirmar");
    boton.disabled = true;
    try {
      const r = await TH.api("POST", "/api/gestion/clientes/" + encodeURIComponent(id) + "/baja", { motivo: form.motivo.value.trim() });
      if (r.estado_ficha === "BAJA") Gestion.avisarAlVolver("exito", "Cliente dado de baja", "Borrado lógico con histórico bloqueado.");
      else Gestion.avisarAlVolver("aviso", "Baja pendiente de liquidación", "Se ha notificado al cliente por email sus deudas pendientes.");
      location.href = fichaUrl;
    } catch (err) {
      boton.disabled = false;
      TH.mostrarError(err, document.getElementById("error-form"));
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
    if (ficha.estado_ficha === "BAJA") {
      TH.mostrarError(new Error("El cliente ya está dado de baja."), errorPagina);
      return;
    }
    form.addEventListener("submit", enviar);
    document.addEventListener("th:idioma", pintarDeudas);
    dialogo.showModal();
    const comprobando = document.getElementById("comprobando");
    comprobando.classList.remove("oculto");
    try {
      deudas = (await TH.api("GET", "/api/gestion/clientes/" + encodeURIComponent(id) + "/deudas")).resultados;
      pintarDeudas();
    } catch (err) {
      TH.mostrarError(err, document.getElementById("error-form"));
    } finally {
      comprobando.classList.add("oculto");
    }
  });
})();
