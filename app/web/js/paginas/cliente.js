/* 06 Ficha de cliente · CU-06 paso 2 (datos fiscales, contactos, suscripción e historial) y acceso a
   06b (Editar), 07 (Nuevo acuerdo), 08 (Pausar), 09 (Dar de baja) y 16 (Revisión anual). */
(function () {
  "use strict";

  const id = TH.param("id");
  const errorPagina = document.getElementById("error-pagina");
  const cuerpo = document.getElementById("cuerpo");
  const filasHistorial = document.getElementById("filas-historial");
  const masHistorial = document.getElementById("mas-historial");
  const dialogo = document.getElementById("dialogo-contacto");
  const formContacto = document.getElementById("form-contacto");
  let sesion = null;
  let ficha = null;
  let cursorHistorial = null;

  const texto = (idCampo, valor) => { document.getElementById(idCampo).textContent = valor || "—"; };
  const ver = (idBoton, visible, href) => {
    const b = document.getElementById(idBoton);
    b.classList.toggle("oculto", !visible);
    if (href) b.href = href;
  };

  function pintarHistorial(facturas, anadir) {
    if (!anadir) filasHistorial.replaceChildren();
    for (const f of facturas) {
      const fila = filasHistorial.insertRow();
      const celda = fila.insertCell();
      if (Gestion.puede(sesion, "facturas.consultar")) {
        const a = document.createElement("a");
        a.href = "/factura.html?id=" + encodeURIComponent(f.id);
        a.textContent = f.numero_factura || "—";
        celda.append(a);
        fila.className = "navegable";
        fila.addEventListener("click", (e) => { if (!e.target.closest("a")) a.click(); });
      } else celda.textContent = f.numero_factura || "—";
      fila.insertCell().textContent = TH.formatoFecha(f.fecha_emision);
      fila.insertCell().textContent = f.concepto;
      fila.insertCell().textContent = TH.formatoImporte(f.importe_total, f.moneda);
      fila.insertCell().append(Gestion.insignia(f.estado, f.tono));
    }
    if (!filasHistorial.rows.length) {
      const c = filasHistorial.insertRow().insertCell();
      c.colSpan = 5;
      c.textContent = TH.t("Este cliente aún no tiene facturas.");
    }
    masHistorial.classList.toggle("oculto", !cursorHistorial);
  }

  function pintar() {
    Gestion.cabecera(document.getElementById("cabecera"), ficha, sesion);
    const activo = ficha.estado_ficha !== "BAJA";
    const s = ficha.suscripcion;
    const q = "?id=" + encodeURIComponent(ficha.id);

    texto("razon_social", ficha.razon_social);
    texto("nif", ficha.nif_identificador_fiscal);
    texto("direccion", ficha.direccion);
    texto("idioma", TH.t(Gestion.IDIOMAS[ficha.idioma_facturacion] || ficha.idioma_facturacion));
    texto("sector", [ficha.sector, ...ficha.etiquetas].filter(Boolean).join(" · "));
    texto("comercial", s && s.comercial.nombre);
    ver("editar", activo && Gestion.puede(sesion, "clientes.editar"), "/cliente-editar.html" + q);
    ver("anadir", activo && Gestion.puede(sesion, "clientes.editar"));

    const lista = document.getElementById("lista-contactos");
    lista.replaceChildren();
    for (const c of ficha.contactos) {
      const li = document.createElement("li");
      const div = document.createElement("div");
      const nombre = document.createElement("strong");
      nombre.textContent = c.nombre;
      const tipo = document.createElement("small");
      tipo.textContent = TH.t(Gestion.TIPO_CONTACTO[c.tipo_contacto] || c.tipo_contacto);
      div.append(nombre, tipo);
      li.append(div, c.activo ? Gestion.insignia("Activo", "exito") : Gestion.insignia("Inactivo", "neutra"));
      lista.append(li);
    }

    if (s) {
      texto("plan", TH.t("Plan {plan} · tramo {tramo}/año", { plan: s.tarifa.nombre, tramo: Gestion.tramo(s.rango_anual_desde, s.rango_anual_hasta, s.moneda) }));
      texto("cuota", TH.formatoImporte(s.cuota_mensual_acordada, s.moneda) + TH.t("/mes") + (s.condiciones_pago ? " · " + TH.t(s.condiciones_pago) : ""));
      let proxima;
      if (s.estado_suscripcion === "CANCELADA") proxima = TH.t("Suscripción cancelada");
      else if (s.pausa && s.estado_suscripcion === "PAUSADA") {
        proxima = s.pausa.fecha_reactivacion_prevista
          ? TH.t("Pausada · reactivación prevista: {fecha}", { fecha: TH.formatoFecha(s.pausa.fecha_reactivacion_prevista) })
          : TH.t("Pausada · sin fecha de reactivación");
      } else if (s.estado_suscripcion === "PAUSADA") proxima = TH.t("Pendiente de aprobación (CU-14)");
      else if (s.pausa) proxima = TH.t("Pausa programada desde {fecha}", { fecha: TH.formatoFecha(s.pausa.fecha_inicio) });
      else proxima = TH.t("Próxima factura: {fecha}", { fecha: TH.formatoFecha(s.proxima_emision) });
      texto("proxima", proxima);
    } else {
      texto("plan", TH.t("Sin acuerdo comercial registrado."));
      document.getElementById("cuota").textContent = "";
      document.getElementById("proxima").textContent = "";
    }
    const vigente = s && s.estado_suscripcion !== "CANCELADA";
    ver("pausar", vigente && s.estado_suscripcion === "ACTIVA" && !s.pausa && Gestion.puede(sesion, "suscripciones.pausar"), "/suscripcion-pausar.html" + q);
    ver("revision", ficha.estado_ficha === "ACTIVO" && vigente && Gestion.puede(sesion, "revisiones.resolver"), "/revision-anual.html?id_cliente=" + encodeURIComponent(ficha.id));
    ver("baja", activo && Gestion.puede(sesion, "clientes.baja"), "/cliente-baja.html" + q);

    cursorHistorial = ficha.historial.siguiente;
    pintarHistorial(ficha.historial.resultados, false);
    cuerpo.classList.remove("oculto");
  }

  async function cargar() {
    try {
      ficha = await Gestion.cargar(id);
      pintar();
    } catch (err) {
      TH.mostrarError(err, errorPagina);
    }
  }

  async function masFacturas() {
    masHistorial.disabled = true;
    try {
      const p = await TH.api("GET", "/api/gestion/clientes/" + encodeURIComponent(id) + "/historial?cursor=" + encodeURIComponent(cursorHistorial));
      cursorHistorial = p.siguiente;
      pintarHistorial(p.resultados, true);
    } catch (err) {
      TH.mostrarError(err);
    } finally {
      masHistorial.disabled = false;
    }
  }

  // CU-06 paso 3: añadir un contacto (con la versión leída de la ficha, 4a).
  async function guardarContacto(e) {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(formContacto));
    const errorContacto = document.getElementById("error-contacto");
    try {
      ficha = await TH.api("PATCH", "/api/gestion/clientes/" + encodeURIComponent(id), { version: ficha.version, contactos_nuevos: [datos] });
      dialogo.close();
      formContacto.reset();
      pintar();
      TH.mensaje("exito", "Cambios guardados", "Registrado en log de auditoría (paso 4).");
    } catch (err) {
      const detalles = {};
      for (const k in err.detalles || {}) detalles[k.split(".").pop()] = err.detalles[k];
      TH.mostrarError(Object.assign(err, { detalles }), errorContacto, formContacto);
    }
  }

  document.addEventListener("th:listo", ({ detail }) => {
    sesion = detail;
    if (!id) {
      TH.mostrarError(new Error("Cliente no encontrado"), errorPagina);
      return;
    }
    document.querySelectorAll(".ficha__pestanas a").forEach((a, _, todos) => a.addEventListener("click", () => {
      todos.forEach((o) => o.removeAttribute("aria-current"));
      a.setAttribute("aria-current", "true");
    }));
    masHistorial.addEventListener("click", masFacturas);
    document.getElementById("anadir").addEventListener("click", () => {
      document.getElementById("error-contacto").classList.add("oculto");
      dialogo.showModal();
    });
    document.getElementById("cancelar-contacto").addEventListener("click", () => dialogo.close());
    formContacto.addEventListener("submit", guardarContacto);
    document.addEventListener("th:idioma", () => ficha && pintar());
    Gestion.mensajePendiente();
    cargar();
  });
})();
