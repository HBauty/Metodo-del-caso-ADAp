/* 05 Clientes · CU-06 pasos 1-2: filtrar la cartera autorizada y abrir la ficha de un cliente. */
(function () {
  "use strict";

  const form = document.getElementById("filtros");
  const tabla = document.querySelector(".tabla--clientes");
  const filas = document.getElementById("filas");
  const mas = document.getElementById("mas");
  const errorPagina = document.getElementById("error-pagina");
  const estadoClientes = document.getElementById("estado-clientes");
  const CAMPOS = ["q", "ubicacion", "sector", "estado_factura", "fecha_factura"];

  let clientes = [];
  let cursor = null;
  let cargando = false;
  let error = null;
  let solicitud = 0;

  function opcion(select, valor, texto, traducir) {
    const o = document.createElement("option");
    o.value = valor;
    o.textContent = traducir ? TH.t(texto) : texto;
    if (traducir) o.dataset.i18n = texto;
    select.append(o);
  }

  function renderizar() {
    filas.replaceChildren();
    for (const c of clientes) {
      const fila = filas.insertRow();
      fila.className = "navegable";
      const enlace = document.createElement("a");
      enlace.href = "/cliente.html?id=" + encodeURIComponent(c.id);
      enlace.textContent = c.nombre_empresa;
      fila.insertCell().append(enlace);
      fila.insertCell().textContent = c.nif_identificador_fiscal;
      fila.insertCell().textContent = c.ubicacion || "—";
      fila.insertCell().textContent = c.sector || "—";
      const celda = fila.insertCell();
      const estado = Gestion.ESTADO_SUSCRIPCION[c.estado_suscripcion];
      if (estado) celda.append(Gestion.insignia(estado[0], estado[1]));
      else celda.textContent = "—";
      const u = c.ultima_factura;
      fila.insertCell().textContent = u ? (u.numero_factura || "—") + " · " + TH.t(u.estado) : "—";
      fila.addEventListener("click", (e) => {
        if (!e.target.closest("a") && !window.getSelection()?.toString()) enlace.click();
      });
    }
    if (!clientes.length && !error) {
      const celda = filas.insertRow().insertCell();
      celda.colSpan = 6;
      celda.textContent = TH.t(cargando ? "Cargando clientes…" : "No se encontraron clientes.");
    }
    tabla.setAttribute("aria-busy", String(cargando));
    mas.classList.toggle("oculto", !cursor);
    mas.disabled = cargando;
    estadoClientes.textContent = cargando || error ? "" : TH.t(clientes.length === 1 ? "{n} cliente mostrado" : "{n} clientes mostrados", { n: clientes.length });
    if (error) TH.mostrarError(error, errorPagina);
    else errorPagina.classList.add("oculto");
  }

  async function cargar(ampliar = false) {
    const numero = ++solicitud;
    const parametros = new URLSearchParams();
    for (const campo of CAMPOS) {
      const v = form.elements[campo].value.trim();
      if (v) parametros.set(campo, v);
    }
    if (ampliar) parametros.set("cursor", cursor);
    else {
      clientes = [];
      cursor = null;
      history.replaceState(null, "", "?" + parametros);
    }
    cargando = true;
    error = null;
    renderizar();
    try {
      const pagina = await TH.api("GET", "/api/gestion/clientes?" + parametros);
      if (numero !== solicitud) return;
      clientes = [...clientes, ...pagina.resultados];
      cursor = pagina.siguiente;
    } catch (err) {
      if (numero === solicitud) error = err;
    } finally {
      if (numero === solicitud) {
        cargando = false;
        renderizar();
      }
    }
  }

  async function cargarFiltros() {
    const f = await TH.api("GET", "/api/gestion/clientes/filtros");
    for (const u of f.ubicaciones) opcion(form.ubicacion, u, u);
    for (const s of f.sectores) opcion(form.sector, s, s);
    for (const e of f.estados_factura) opcion(form.estado_factura, e.valor, e.texto, true);
    for (const p of f.periodos) opcion(form.fecha_factura, p.valor, p.texto, true);
    form.fecha_factura.value = "90"; // «Últimos 90 días» (Penpot); acota a «Estado factura» (DECISIONES B7)
  }

  document.addEventListener("th:listo", async ({ detail: sesion }) => {
    document.getElementById("nuevo").classList.toggle("oculto", !Gestion.puede(sesion, "clientes.crear"));
    try {
      await cargarFiltros();
    } catch (err) {
      error = err;
      renderizar();
      return;
    }
    for (const campo of CAMPOS) {
      const v = TH.param(campo);
      if (v !== null) form.elements[campo].value = v;
    }
    form.addEventListener("submit", (e) => { e.preventDefault(); cargar(); });
    mas.addEventListener("click", () => cargar(true));
    document.addEventListener("th:idioma", renderizar);
    Gestion.mensajePendiente();
    cargar();
  });
})();
