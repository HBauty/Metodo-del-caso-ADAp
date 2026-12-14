/* Pantalla 11 Detalle de factura (CU-16 pasos 3-5) y estado 11b Recordatorios suspendidos (CU-05 1a/1b/1c, CONTRATOS §7).
   La lista de avisos enviados y próximos la da el paquete D: GET /api/comunicaciones/facturas/<id>/recordatorios. */
(function () {
  "use strict";

  const ESTADOS_REC = { PROGRAMADOS: ["Programados", "exito"], SUSPENDIDOS: ["Suspendidos", "aviso"], EN_DISPUTA: ["En disputa", "aviso"], DETENIDOS: ["Detenidos", "neutra"] };
  const ENVIO_TEXTO = { ENTREGADA: "Entregado a {email}", ENVIADA: "Enviado a {email}", REBOTE: "Rebote al enviar a {email}", PENDIENTE: "Pendiente de envío a {email}" };
  const ENTREGA = { ENTREGADA: ["Enviado", "exito"], ENVIADA: ["Enviado", "exito"], FALLIDA: ["Fallido", "error"], PENDIENTE: ["Pendiente", "neutra"] };

  const $ = (id) => document.getElementById(id);
  const id = TH.param("id");
  let factura = null;
  let calendario = null;

  function ddmm(iso) { return iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : ""; }

  function textoAviso(a) {
    if (a.tono === "amistoso") return TH.t("Aviso amistoso (día {n})", { n: a.dias });
    if (a.tono === "formal") return TH.t("Aviso formal (+{n} días)", { n: a.dias });
    if (a.tono === "urgente") return TH.t("Aviso urgente");
    return TH.t("Aviso de cobro");
  }

  function boton(el, visible, href) {
    el.classList.toggle("oculto", !visible);
    if (href) el.href = href;
  }

  function renderizar() {
    const f = factura;
    const borrador = f.estado_emision === "BORRADOR";
    const ac = f.acciones;
    FC.migas($("migas"), [f.numero]);
    $("titulo").textContent = f.numero;
    $("estado").replaceChildren(FC.insignia(FC.ESTADOS[f.estado]));
    boton($("descargar"), ac.descargar_pdf);
    boton($("rectificar"), ac.rectificar, "/factura-rectificativa.html?id=" + encodeURIComponent(f.id));
    boton($("comprobante"), ac.comprobante, "/comprobante.html?factura=" + encodeURIComponent(f.id));
    boton($("editar"), ac.editar, "/factura-borrador.html?id=" + encodeURIComponent(f.id));
    boton($("vista-previa"), ac.emitir, "/factura-vista-previa.html?id=" + encodeURIComponent(f.id));

    FC.hoja($("pdf"), f, {
      titulo: borrador ? TH.t("FACTURA (BORRADOR)") : TH.t("FACTURA {numero}", { numero: f.numero }),
      enlace: f.tiene_pdf ? FC.API + "/" + f.id + "/pdf?ver=1" : ac.emitir ? FC.API + "/" + f.id + "/vista-previa" : null,
      pie: f.tiene_pdf ? "Vista previa del PDF almacenado" : "Vista previa del borrador",
    });

    $("d-cliente").textContent = f.cliente.nombre;
    $("d-fechas").textContent = TH.formatoFecha(f.fecha_emision) + " · " + TH.formatoFecha(f.fecha_vencimiento);
    $("d-idioma").textContent = TH.t(f.idioma_nombre);
    const email = f.envio.destinatario || f.contacto_facturacion || "—";
    $("d-envio").textContent = f.envio.estado ? TH.t(ENVIO_TEXTO[f.envio.estado] || "{email}", { email }) : "—";

    renderizarRecordatorios();
  }

  function renderizarRecordatorios() {
    const f = factura;
    const r = f.recordatorios;
    const ac = f.acciones;
    $("recordatorios").classList.toggle("oculto", f.estado_emision === "BORRADOR");
    $("estado-rec").replaceChildren(FC.insignia(ESTADOS_REC[r.estado]));
    const pausado = r.estado === "SUSPENDIDOS" || r.estado === "EN_DISPUTA";
    $("recordatorios").classList.toggle("recordatorios--pausados", pausado);
    document.querySelector(".factura__rejilla").classList.toggle("factura__rejilla--pausa", pausado);
    boton($("suspender"), ac.suspender);
    boton($("disputa"), ac.disputa);
    boton($("reanudar"), ac.reanudar);
    $("pausa").classList.toggle("oculto", !pausado);
    $("avisos").classList.toggle("oculto", pausado);
    $("notas").classList.toggle("oculto", pausado);
    const nota = document.querySelector(".anotacion-cu");
    if (nota) nota.textContent = pausado ? "CU-05 ext. 1b / 1c" : "CU-16 · CU-05"; // 11b es un estado de 11
    if (pausado) {
      const disputa = r.estado === "EN_DISPUTA";
      $("pausa-titulo").textContent = TH.t(disputa ? "Ext. 1a · En disputa" : "Ext. 1b · Suspensión manual");
      const vars = { por: r.por || "—", fecha: ddmm(r.fecha), hasta: TH.formatoFecha(r.hasta) };
      $("pausa-texto").textContent = TH.t(disputa ? "Pausado por {por} el {fecha} hasta el {hasta}. Acción registrada." : "Suspendido por {por} el {fecha}. Acción registrada.", vars)
        + (r.motivo ? " " + TH.t("Motivo: {motivo}", { motivo: r.motivo }) : "");
    }
    $("intervalo").textContent = TH.t("Intervalo tras vencimiento: cada {n} días (configurable)", { n: r.intervalo_dias });

    const lista = $("avisos");
    lista.replaceChildren();
    const avisos = calendario
      ? calendario.recordatorios.map((a) => [a, ENTREGA[a.estado_entrega]]).concat(calendario.proximos.map((a) => [a, ["Programado", "neutra"]]))
      : [];
    for (const [a, estado] of avisos) {
      const li = document.createElement("li");
      const fecha = document.createElement("span");
      fecha.className = "recordatorios__fecha";
      fecha.textContent = ddmm(a.fecha);
      const texto = document.createElement("span");
      texto.className = "recordatorios__texto";
      texto.textContent = textoAviso(a);
      li.append(fecha, texto, FC.insignia(estado));
      lista.append(li);
    }
  }

  async function cargarCalendario() {
    try {
      calendario = await TH.api("GET", "/api/comunicaciones/facturas/" + encodeURIComponent(id) + "/recordatorios");
    } catch (_) {
      calendario = null; // el detalle sigue siendo útil aunque falle la consulta de avisos
    }
  }

  async function cargar() {
    try {
      factura = await TH.api("GET", FC.API + "/" + encodeURIComponent(id));
    } catch (err) {
      TH.mostrarError(err, $("error-pagina")); // CU-16 2a (404) / 3a (403)
      return;
    }
    if (factura.estado_emision !== "BORRADOR") await cargarCalendario();
    $("rejilla").classList.remove("oculto");
    renderizar();
  }

  /* Acciones de seguimiento (CONTRATOS §7): siempre con la versión leída (NFR8). */
  async function accion(ruta, cuerpo, dialogo, errorEl) {
    try {
      factura = await TH.api("POST", FC.API + "/" + encodeURIComponent(id) + "/" + ruta, Object.assign({ version: factura.version }, cuerpo));
      if (dialogo) dialogo.close();
      await cargarCalendario();
      renderizar();
      TH.mensaje("exito", "Acción registrada");
    } catch (err) {
      TH.mostrarError(err, errorEl, dialogo && dialogo.querySelector("form")); // sin contenedor: aviso flotante
      if (err.estado === 409) cargar();
    }
  }

  function prepararDialogo(dlg, formId, errorId, ruta, campos) {
    const form = $(formId);
    form.querySelector('[value="cancelar"]').addEventListener("click", () => dlg.close());
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const cuerpo = {};
      for (const c of campos) cuerpo[c] = form.elements[c].value;
      accion(ruta, cuerpo, dlg, $(errorId));
    });
    return () => {
      form.reset();
      $(errorId).classList.add("oculto");
      dlg.showModal();
    };
  }

  document.addEventListener("th:listo", () => {
    if (!id) {
      TH.mostrarError(new Error("No hay resultados: la factura no existe."), $("error-pagina"));
      return;
    }
    $("descargar").addEventListener("click", () => TH.descargar(FC.API + "/" + encodeURIComponent(id) + "/pdf").catch((e) => TH.mostrarError(e)));
    $("suspender").addEventListener("click", prepararDialogo($("dlg-suspender"), "form-suspender", "error-suspender", "suspender-recordatorios", ["motivo"]));
    $("disputa").addEventListener("click", prepararDialogo($("dlg-disputa"), "form-disputa", "error-disputa", "disputa", ["motivo", "hasta"]));
    $("reanudar").addEventListener("click", () => accion("reanudar-recordatorios", {}));
    document.addEventListener("th:idioma", () => factura && renderizar());
    FC.mostrarAvisoPendiente();
    cargar();
  });
})();
