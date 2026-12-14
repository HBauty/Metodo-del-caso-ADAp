/* Pantalla 12b Vista previa y emisión · CU-12 pasos 3-7 (3a datos fiscales, 4a aprobación) y CU-10 3a. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const id = TH.param("id");
  let factura = null;
  let val = null;

  function icono(el, ok, tipo) {
    el.className = "validaciones__icono validaciones__icono--" + (ok ? "exito" : tipo);
    el.textContent = ok ? "✓" : tipo === "aviso" ? "!" : "✕";
  }

  function renderizar() {
    const f = factura;
    const rect = f.tipo_factura === "RECTIFICATIVA";
    FC.migas($("migas"), rect ? [f.factura_original.numero, TH.t("Rectificativa"), TH.t("Vista previa")] : [TH.t("Nueva factura"), TH.t("Vista previa")]);
    FC.hoja($("pdf"), f, { titulo: TH.t("FACTURA (BORRADOR)"), simple: true, enlace: FC.API + "/" + f.id + "/vista-previa" });

    icono($("v-fiscales"), val.datos_fiscales.correctos, "error");
    icono($("v-numeracion"), val.numeracion.correcta, "error");
    $("v-numeracion").title = val.numeracion.numero_previsto;
    icono($("v-importe"), val.importe_vencimiento.correctos, "aviso");

    // CU-12 4a / CU-10 3a
    const estado = val.aprobacion.estado;
    const caja = $("aprobacion");
    const textos = {
      APROBADA: ["exito", "Aprobada por un Administrador (CU-14)", "Ya puedes emitir la factura."],
      RECHAZADA: ["error", "Solicitud rechazada (CU-14)", "Modifica el borrador antes de volver a emitirlo."],
    }[estado] || ["aviso", "Requiere aprobación (4a)", "Pendiente de aprobación por un Admin."];
    caja.className = "aviso aviso--" + textos[0] + (val.requiere_aprobacion ? "" : " oculto");
    $("aprobacion-titulo").textContent = TH.t(textos[1]);
    $("aprobacion-texto").textContent = TH.t(textos[2]);
    $("v-importe").title = val.importe_vencimiento.alertas.map((a) => TH.t(a.mensaje)).join(" · ");

    const solicitar = $("solicitar");
    solicitar.classList.toggle("oculto", !val.requiere_aprobacion || estado === "APROBADA");
    solicitar.disabled = estado === "PENDIENTE";
    solicitar.textContent = TH.t(estado === "PENDIENTE" ? "Aprobación solicitada" : "Solicitar aprobación");

    const emitir = $("emitir");
    emitir.disabled = !val.puede_emitir;
    emitir.classList.toggle("boton--neutro", !val.puede_emitir);
    const nota = !val.datos_fiscales.correctos ? "Corrige los datos fiscales del cliente." : !val.puede_emitir ? "Deshabilitado hasta aprobar" : "";
    $("nota-emitir").textContent = TH.t(nota);
    $("nota-emitir").classList.toggle("oculto", !nota);
    $("editar").href = "/factura-borrador.html?id=" + encodeURIComponent(f.id);
    $("editar").classList.toggle("oculto", !f.acciones.editar);

    // CU-12 3a: se listan los errores
    const errores = Object.values(val.datos_fiscales.errores);
    $("fiscales").classList.toggle("oculto", !errores.length);
    $("fiscales-lista").replaceChildren(...errores.map((e) => Object.assign(document.createElement("li"), { textContent: TH.t(e) })));
  }

  async function cargar() {
    try {
      factura = await TH.api("GET", FC.API + "/" + encodeURIComponent(id));
      if (factura.estado_emision !== "BORRADOR") {
        location.replace("/factura.html?id=" + encodeURIComponent(id)); // ya emitida: se consulta en 11
        return;
      }
      val = await TH.api("GET", FC.API + "/" + encodeURIComponent(id) + "/validaciones");
    } catch (err) {
      TH.mostrarError(err, $("error-pagina"));
      return;
    }
    $("rejilla").classList.remove("oculto");
    renderizar();
  }

  async function ejecutar(boton, accion) {
    boton.disabled = true;
    try {
      await accion();
    } catch (err) {
      TH.mostrarError(err, $("error-pagina"));
      await cargar();
    }
  }

  document.addEventListener("th:listo", () => {
    if (!id) {
      TH.mostrarError(new Error("No hay resultados: la factura no existe."), $("error-pagina"));
      return;
    }
    $("solicitar").addEventListener("click", (e) => ejecutar(e.currentTarget, async () => {
      await TH.api("POST", FC.API + "/" + encodeURIComponent(id) + "/solicitar-aprobacion", {});
      TH.mensaje("exito", "Aprobación solicitada");
      await cargar();
    }));
    // CU-12 pasos 5-7: el usuario confirma la emisión
    $("emitir").addEventListener("click", (e) => ejecutar(e.currentTarget, async () => {
      await TH.api("POST", FC.API + "/" + encodeURIComponent(id) + "/emitir");
      location.href = "/factura-emitida.html?id=" + encodeURIComponent(id);
    }));
    document.addEventListener("th:idioma", () => factura && val && renderizar());
    cargar();
  });
})();
