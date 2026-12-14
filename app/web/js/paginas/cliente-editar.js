/* 06b Editar ficha · CU-06 pasos 3-4 y ext. 4a (Optimistic Offline Lock: se envía la `version` leída).
   Sin `?id=` la misma pantalla da de alta un cliente con la plantilla (FR9) y avisa del NIF duplicado (FR8). */
(function () {
  "use strict";

  const id = TH.param("id");
  const form = document.getElementById("form");
  const errorPagina = document.getElementById("error-pagina");
  const conflicto = document.getElementById("conflicto");
  const recargar = document.getElementById("recargar");
  const duplicado = document.getElementById("duplicado");
  const guardar = document.getElementById("guardar");
  const TEXTOS = ["razon_social", "nif_identificador_fiscal", "direccion", "nombre_empresa", "nombre_comercial", "pais", "moneda", "sector",
    "fecha_contratacion", "condiciones_pago_particulares"];
  let ficha = null;

  function etiquetaContacto(casilla, nombre, span) {
    span.textContent = nombre + " · " + TH.t(casilla.checked ? "activo" : "marcar inactivo");
  }

  function rellenar() {
    for (const campo of TEXTOS) form.elements[campo].value = ficha[campo] || "";
    form.idioma_facturacion.value = ficha.idioma_facturacion in Gestion.IDIOMAS ? ficha.idioma_facturacion : "es";
    form.etiquetas.value = ficha.etiquetas.join(", ");
    const lista = document.getElementById("lista-contactos");
    lista.replaceChildren();
    for (const c of ficha.contactos) {
      const label = document.createElement("label");
      label.className = "casilla";
      const casilla = document.createElement("input");
      casilla.type = "checkbox";
      casilla.checked = c.activo;
      casilla.dataset.id = c.id;
      casilla.dataset.activo = String(c.activo);
      const span = document.createElement("span");
      etiquetaContacto(casilla, c.nombre, span);
      casilla.addEventListener("change", () => etiquetaContacto(casilla, c.nombre, span));
      label.append(casilla, span);
      lista.append(label);
    }
  }

  async function cargarFicha() {
    ficha = await Gestion.cargar(id);
    const miga = document.getElementById("miga-cliente");
    miga.textContent = ficha.nombre_empresa;
    miga.href = "/cliente.html?id=" + encodeURIComponent(id);
    const final = document.getElementById("miga-final");
    final.innerHTML = '  /  <span data-i18n>Editar</span>';
    TH.traducir(final);
    document.getElementById("titulo").textContent = ficha.nombre_empresa;
    document.getElementById("cancelar").href = miga.href;
    rellenar();
  }

  function cambios() {
    const datos = {};
    for (const campo of TEXTOS) datos[campo] = form.elements[campo].value.trim();
    datos.idioma_facturacion = form.idioma_facturacion.value;
    datos.etiquetas = form.etiquetas.value.split(",").map((e) => e.trim()).filter(Boolean);
    return datos;
  }

  function mostrarDuplicado(err) {
    const d = err.detalles || {};
    document.getElementById("duplicado-texto").textContent = d.nombre_empresa || "";
    const abrir = document.getElementById("abrir-duplicado");
    abrir.href = "/cliente.html?id=" + encodeURIComponent(d.id_cliente);
    const reactivar = document.getElementById("reactivar-duplicado");
    reactivar.classList.toggle("oculto", !d.reactivable);
    reactivar.onclick = async () => {
      try {
        await TH.api("POST", "/api/gestion/clientes/" + encodeURIComponent(d.id_cliente) + "/reactivar", {});
        Gestion.avisarAlVolver("exito", "Ficha reactivada");
        location.href = abrir.href;
      } catch (e) {
        TH.mostrarError(e, errorPagina);
      }
    };
    duplicado.classList.remove("oculto");
  }

  async function enviar(e) {
    e.preventDefault();
    errorPagina.classList.add("oculto");
    duplicado.classList.add("oculto");
    guardar.disabled = true;
    try {
      if (id) {
        const datos = cambios();
        datos.version = ficha.version;
        datos.contactos = [...form.querySelectorAll("#lista-contactos input")]
          .filter((c) => String(c.checked) !== c.dataset.activo)
          .map((c) => ({ id: c.dataset.id, activo: c.checked }));
        await TH.api("PATCH", "/api/gestion/clientes/" + encodeURIComponent(id), datos);
        document.getElementById("guardado").classList.remove("oculto");
        Gestion.avisarAlVolver("exito", "Cambios guardados", "Registrado en log de auditoría (paso 4).");
        location.href = "/cliente.html?id=" + encodeURIComponent(id);
      } else {
        const datos = cambios();
        datos.contactos = [{
          nombre: form.nombre.value.trim(), email: form.email.value.trim(), telefono: form.telefono.value.trim(),
          tipo_contacto: "FACTURACION", idioma: form.idioma_facturacion.value,
        }];
        const creado = await TH.api("POST", "/api/gestion/clientes", datos);
        Gestion.avisarAlVolver("exito", "Cliente creado");
        location.href = "/cliente.html?id=" + encodeURIComponent(creado.id);
      }
    } catch (err) {
      guardar.disabled = false;
      if (err.codigo === "conflicto_concurrencia") {
        // CU-06 4a: no se sobrescribe; el usuario recarga los datos actuales.
        conflicto.classList.remove("oculto");
        recargar.classList.remove("oculto");
        return;
      }
      if (err.codigo === "nif_duplicado") {
        mostrarDuplicado(err);
        form.nif_identificador_fiscal.setAttribute("aria-invalid", "true");
        return;
      }
      const detalles = {};
      for (const k in err.detalles || {}) detalles[k.split(".").pop()] = err.detalles[k];
      if (Object.keys(detalles).some((k) => !["razon_social", "nif_identificador_fiscal", "direccion", "nombre", "email"].includes(k))) {
        document.getElementById("mas-datos").open = true;
      }
      TH.mostrarError(Object.assign(err, { detalles }), errorPagina, form);
      const lista = Object.values(detalles).map((v) => TH.t(v)).join(" ");
      if (lista) errorPagina.insertAdjacentText("beforeend", lista);
    }
  }

  document.addEventListener("th:listo", async ({ detail: sesion }) => {
    form.addEventListener("submit", enviar);
    recargar.addEventListener("click", async () => {
      try {
        await cargarFicha();
        conflicto.classList.add("oculto");
        recargar.classList.add("oculto");
        TH.mensaje("info", "Datos recargados");
      } catch (err) {
        TH.mostrarError(err, errorPagina);
      }
    });
    if (!id) {
      // Alta con la plantilla de clientes (FR9).
      if (!Gestion.puede(sesion, "clientes.crear")) {
        TH.mostrarError(new Error("No tienes permiso para esta operación."), errorPagina);
        form.classList.add("oculto");
        return;
      }
      const fijar = (el, texto) => { el.dataset.i18n = el.dataset.i18nEs = texto; };
      document.body.dataset.tituloEs = "Nuevo cliente · TurbineH";
      fijar(document.getElementById("titulo"), "Nuevo cliente");
      fijar(document.getElementById("miga-final"), "Nuevo cliente");
      fijar(document.getElementById("t-form"), "Datos fiscales");
      fijar(guardar, "Crear cliente");
      document.getElementById("miga-cliente").remove();
      document.getElementById("contactos-existentes").classList.add("oculto");
      document.getElementById("contacto-nuevo").classList.remove("oculto");
      document.getElementById("mas-datos").open = true;
      form.pais.value = "España";
      form.moneda.value = "EUR";
      form.fecha_contratacion.value = new Date().toISOString().slice(0, 10);
      try {
        const plantilla = await TH.api("GET", "/api/gestion/clientes/plantilla");
        for (const c of plantilla.campos) if (c.obligatorio && form.elements[c.campo]) form.elements[c.campo].required = true;
      } catch (_) { /* el servidor vuelve a validar la plantilla al crear */ }
      TH.traducir();
      return;
    }
    try {
      await cargarFicha();
    } catch (err) {
      TH.mostrarError(err, errorPagina);
      form.classList.add("oculto");
    }
  });
})();
