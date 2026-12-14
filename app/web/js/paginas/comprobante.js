/* CU-15 Generar un comprobante de una operación · pantalla 20 (se entra desde 11 Detalle de factura con ?factura=<id>).
   Paso 1: cliente y operación · pasos 2-3: vista previa (ext. 2a y 3a) · pasos 4-5: generar (ext. 5a) · paso 6: descargar. */
(function () {
  "use strict";

  const API = "/api/facturacion/comprobantes";
  const ETIQUETA = { FACTURA: "Factura", COBRO: "Cobro", NOTIFICACION: "Notificación" };

  const form = document.getElementById("form");
  const cliente = document.getElementById("cliente");
  const operacion = document.getElementById("operacion");
  const datos = document.getElementById("datos");
  const generar = document.getElementById("generar");
  const errorPagina = document.getElementById("error-pagina");
  const avisos = { "2a": document.getElementById("aviso-2a"), "3a": document.getElementById("aviso-3a"), "5a": document.getElementById("aviso-5a") };
  const generado = document.getElementById("generado");
  const descargar = document.getElementById("descargar");

  let clientes = [];
  let operaciones = [];
  let vista = null;
  let pdf = null;

  const fecha = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);  // dd/mm/aaaa, como el Penpot
  const tipo = () => (form.querySelector("input[name=tipo]:checked") || {}).value;
  const traducirEstado = (texto) => String(texto || "").split(" · ").map((p) => TH.t(p)).join(" · ");

  function mostrarAviso(clave) {
    for (const k in avisos) avisos[k].classList.toggle("oculto", k !== clave);
    if (clave) generado.classList.add("oculto");
  }

  function textoOperacion(op) {
    const partes = [TH.t(ETIQUETA[op.tipo]) + " " + fecha(op.fecha)];
    if (op.importe) partes.push(TH.formatoImporte(op.importe, op.moneda));
    if (op.asunto) partes.push(op.asunto);
    partes.push(op.numero_factura || op.referencia);
    return partes.join(" · ");
  }

  function linea(texto) {
    const p = document.createElement("p");
    p.textContent = texto;
    return p;
  }

  function renderizar() {
    const clienteElegido = cliente.value;
    cliente.replaceChildren(...clientes.map((c) => new Option(c.razon_social || c.nombre, c.id)));
    if (clienteElegido) cliente.value = clienteElegido;
    const elegido = operacion.value;
    if (operaciones.length) operacion.replaceChildren(...operaciones.map((op) => new Option(textoOperacion(op), op.id_operacion)));
    else operacion.replaceChildren(new Option(TH.t("No hay operaciones de este tipo."), ""));
    if (operaciones.some((op) => op.id_operacion === elegido)) operacion.value = elegido;
    datos.replaceChildren();
    if (vista) {
      const c = vista.cliente;
      datos.append(
        linea(TH.t("Cliente: {cliente}", { cliente: [c.razon_social || c.nombre, c.nif].filter(Boolean).join(" · ") })),
        linea(TH.t("Referencia: {referencia}", { referencia: vista.referencia })),
        linea(TH.t("Fecha: {fecha} · Estado: {estado}", { fecha: fecha(vista.fecha), estado: traducirEstado(vista.estado_texto) })),
      );
    }
    generar.disabled = !vista || !vista.confirmada;
  }

  async function vistaPrevia() {
    vista = null;
    pdf = null;
    generado.classList.add("oculto");
    mostrarAviso(null);
    if (operacion.value) {
      const q = new URLSearchParams({ cliente: cliente.value, tipo: tipo(), operacion: operacion.value });
      try {
        vista = await TH.api("GET", API + "/vista-previa?" + q);
        if (!vista.confirmada) mostrarAviso("3a");  // 3a: no se puede afirmar un cobro o una entrega sin confirmar
      } catch (err) {
        if (err.codigo === "operacion_inexistente") mostrarAviso("2a");
        else TH.mostrarError(err, errorPagina);
      }
    }
    renderizar();
  }

  async function cargarOperaciones() {
    operaciones = [];
    if (cliente.value && tipo()) {
      try {
        const q = new URLSearchParams({ cliente: cliente.value, tipo: tipo() });
        operaciones = (await TH.api("GET", API + "/operaciones?" + q)).resultados;
      } catch (err) {
        TH.mostrarError(err, errorPagina);
      }
    }
    renderizar();
    await vistaPrevia();
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (!vista) return;
    generar.disabled = true;
    errorPagina.classList.add("oculto");
    try {
      const r = await TH.api("POST", API, { cliente: cliente.value, tipo: tipo(), operacion: operacion.value });
      pdf = r.pdf;
      mostrarAviso(null);
      generado.classList.remove("oculto");
      descargar.focus();
    } catch (err) {
      const ext = { operacion_inexistente: "2a", operacion_sin_confirmar: "3a", error_generacion: "5a" }[err.codigo];
      if (ext) mostrarAviso(ext);
      else TH.mostrarError(err, errorPagina);
    } finally {
      generar.disabled = !vista || !vista.confirmada;
    }
  }

  async function iniciar() {
    let contexto = null;
    try {
      clientes = (await TH.api("GET", API + "/clientes")).resultados;
      const idFactura = TH.param("factura");
      if (idFactura) {
        contexto = await TH.api("GET", API + "/contexto?factura=" + encodeURIComponent(idFactura));
        const enlace = document.getElementById("enlace-factura");
        enlace.href = "/factura.html?id=" + encodeURIComponent(contexto.factura.id);
        enlace.textContent = contexto.factura.numero_factura || "—";
        document.getElementById("miga-factura").classList.remove("oculto");
        if (!clientes.some((c) => c.id === contexto.cliente.id)) clientes.unshift(contexto.cliente);
      }
    } catch (err) {
      if (err.codigo === "operacion_inexistente") mostrarAviso("2a");
      else TH.mostrarError(err, errorPagina);
    }
    renderizar();
    if (contexto) cliente.value = contexto.cliente.id;
    form.querySelector(`input[name=tipo][value="${contexto ? contexto.tipo : "FACTURA"}"]`).checked = true;
    await cargarOperaciones();
    if (contexto && operaciones.some((op) => op.id_operacion === contexto.operacion)) {
      operacion.value = contexto.operacion;
      await vistaPrevia();
    }
  }

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    if (!sesion.permisos.includes("comprobantes.generar")) {
      TH.mostrarError(new Error("No tienes permiso para esta operación."), errorPagina);
      form.classList.add("oculto");
      return;
    }
    cliente.addEventListener("change", cargarOperaciones);
    form.querySelectorAll("input[name=tipo]").forEach((r) => r.addEventListener("change", cargarOperaciones));
    operacion.addEventListener("change", vistaPrevia);
    form.addEventListener("submit", enviar);
    descargar.addEventListener("click", () => pdf && TH.descargar(pdf).catch((err) => TH.mostrarError(err, errorPagina)));
    document.addEventListener("th:idioma", renderizar);
    iniciar();
  });
})();
