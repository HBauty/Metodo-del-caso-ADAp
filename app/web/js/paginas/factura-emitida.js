/* Pantalla 12c Factura emitida · CU-12 pasos 6-7 (7a) y CU-10 paso 4. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const id = TH.param("id");
  let f = null;

  function renderizar() {
    FC.migas($("migas"), [f.numero]);
    const estado = FC.ESTADOS[f.estado];
    $("emitida-titulo").textContent = TH.t("{numero} emitida y enviada", { numero: f.numero });
    $("emitida-envio").textContent = TH.t('PDF almacenado y enviado a {email} · estado "{estado}"', {
      email: f.envio.destinatario || f.contacto_facturacion || "—", estado: estado ? TH.t(estado[0]) : f.estado,
    });
    $("emitida-vence").textContent = TH.t("Vence en {n} días · recordatorios programados", { n: f.dias_vencimiento });
    $("fallo").classList.toggle("oculto", f.envio.estado !== "REBOTE");
    $("ver").href = "/factura.html?id=" + encodeURIComponent(f.id);
  }

  document.addEventListener("th:listo", async () => {
    try {
      f = await TH.api("GET", FC.API + "/" + encodeURIComponent(id || ""));
    } catch (err) {
      TH.mostrarError(err, $("error-pagina"));
      return;
    }
    if (f.estado_emision === "BORRADOR") {
      location.replace("/factura-vista-previa.html?id=" + encodeURIComponent(f.id));
      return;
    }
    $("centro").classList.remove("oculto");
    renderizar();
    document.addEventListener("th:idioma", renderizar);
  });
})();
