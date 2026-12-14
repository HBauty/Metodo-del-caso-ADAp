/* Pantalla 10 Facturas y estado 10b sin resultados · CU-16 pasos 1-2 (2a, 3a) y resultado de envío de CU-08. */
(function () {
  "use strict";

  const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const FILTROS = ["q", "estado", "tipo", "periodo"];

  const form = document.getElementById("buscar");
  const filas = document.getElementById("filas");
  const listado = document.getElementById("listado");
  const mas = document.getElementById("mas");
  const vacio = document.getElementById("vacio");
  const sinPermiso = document.getElementById("sin-permiso");
  const errorPagina = document.getElementById("error-pagina");
  const estadoLista = document.getElementById("estado-facturas");
  const periodo = document.getElementById("periodo");

  let facturas = [];
  let cursor = null;
  let resultado = { sin_permiso: false };
  let cargando = false;
  let error = null;
  let solicitud = 0;

  function opcionesPeriodo() {
    // Últimos 24 meses (AAAA-MM), del más reciente al más antiguo
    const hoy = new Date();
    for (let i = 0; i < 24; i++) {
      const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
      const o = document.createElement("option");
      o.value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
      o.dataset.mes = MESES[d.getMonth()];
      periodo.append(o);
    }
  }

  function textosPeriodo() {
    for (const o of periodo.options) if (o.dataset.mes) o.textContent = TH.t(o.dataset.mes) + " " + o.value.slice(0, 4);
  }

  function renderizar() {
    filas.replaceChildren();
    for (const f of facturas) {
      const fila = filas.insertRow();
      fila.className = "navegable";
      const enlace = document.createElement("a");
      enlace.href = "/factura.html?id=" + encodeURIComponent(f.id);
      enlace.textContent = f.numero;
      fila.insertCell().append(enlace);
      fila.insertCell().textContent = f.cliente.nombre;
      fila.insertCell().textContent = TH.t(FC.TIPOS[f.tipo_factura] || f.tipo_factura);
      fila.insertCell().textContent = TH.formatoFecha(f.fecha_emision);
      fila.insertCell().textContent = FC.importe(f.importe_total, f);
      fila.insertCell().append(FC.insignia(FC.ENVIOS[f.envio.estado]));
      fila.insertCell().append(FC.insignia(FC.ESTADOS[f.estado]));
      fila.addEventListener("click", (e) => {
        if (!e.target.closest("a") && !window.getSelection()?.toString()) enlace.click();
      });
    }
    const sinResultados = !cargando && !error && !facturas.length;
    listado.classList.toggle("oculto", sinResultados);
    vacio.classList.toggle("oculto", !sinResultados);
    document.getElementById("nota").classList.toggle("oculto", sinResultados);
    sinPermiso.classList.toggle("oculto", !(sinResultados && resultado.sin_permiso));
    listado.setAttribute("aria-busy", String(cargando));
    mas.classList.toggle("oculto", !cursor);
    mas.disabled = cargando;
    estadoLista.textContent = cargando || error ? "" : TH.t(facturas.length === 1 ? "{n} factura mostrada" : "{n} facturas mostradas", { n: facturas.length });
    if (error) TH.mostrarError(error, errorPagina);
    else errorPagina.classList.add("oculto");
  }

  async function cargar(ampliar) {
    const numero = ++solicitud;
    const parametros = new URLSearchParams();
    for (const n of FILTROS) {
      const v = form.elements[n].value.trim();
      if (v) parametros.set(n, v);
    }
    if (!ampliar) {
      facturas = [];
      cursor = null;
      history.replaceState(null, "", location.pathname + (parametros.toString() ? "?" + parametros : ""));
    } else parametros.set("cursor", cursor);
    cargando = true;
    error = null;
    renderizar();
    try {
      resultado = await TH.api("GET", FC.API + "?" + parametros);
      if (numero !== solicitud) return;
      facturas = facturas.concat(resultado.resultados);
      cursor = resultado.siguiente;
    } catch (err) {
      if (numero === solicitud) error = err;
    } finally {
      if (numero === solicitud) {
        cargando = false;
        renderizar();
      }
    }
  }

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    opcionesPeriodo();
    textosPeriodo();
    for (const n of FILTROS) form.elements[n].value = TH.param(n) || "";
    document.getElementById("nueva").classList.toggle("oculto", !sesion.permisos.includes("facturas.crear_manual"));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      cargar(false);
    });
    for (const n of ["estado", "tipo", "periodo"]) form.elements[n].addEventListener("change", () => cargar(false));
    mas.addEventListener("click", () => cargar(true));
    document.addEventListener("th:idioma", () => {
      textosPeriodo();
      renderizar();
    });
    FC.mostrarAvisoPendiente();
    cargar(false);
  });
})();
