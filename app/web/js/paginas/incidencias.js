/* 19 Incidencias de correo (CU-17): 1 abrir la incidencia, 2 ver la comunicación y el error, 3 corregir el contacto
   (3a dejarla abierta), 4-6 reenviar y ver el resultado (4a fallo, 4b aceptado sin confirmar, 5 cerrada). */
(function () {
  "use strict";

  const API = "/api/comunicaciones/incidencias";
  const filas = document.getElementById("filas");
  const tabla = document.querySelector(".tabla--incidencias");
  const mas = document.getElementById("mas");
  const detalle = document.getElementById("detalle");
  const form = document.getElementById("form-contacto");
  const email = document.getElementById("email");
  const errorEmail = document.getElementById("error-email");
  const errorPagina = document.getElementById("error-pagina");
  const estadoLista = document.getElementById("estado-lista");
  const botones = [document.getElementById("dejar"), document.getElementById("reenviar")];

  const ESTADOS = { ABIERTA: ["Abierta", "error"], EN_PROCESO: ["Reintentando", "aviso"], RESUELTA: ["Cerrada", "exito"] };
  const INTENTOS = {
    REBOTE: ["Rebote", "error"], ERROR_TEMPORAL: ["Error temporal", "error"],
    ACEPTADO_SIN_CONFIRMAR: ["Aceptado sin confirmar", "aviso"], ENTREGADO: ["Entregado", "exito"],
  };

  let incidencias = [];
  let cursor = null;
  let actual = null;
  let cargando = false;

  function insignia([texto, tipo]) {
    const s = document.createElement("span");
    s.className = "insignia insignia--" + tipo;
    s.textContent = TH.t(texto);
    return s;
  }

  function fechaHora(iso) {
    const d = new Date(iso);
    const dos = (n) => String(n).padStart(2, "0");
    return `${dos(d.getDate())}/${dos(d.getMonth() + 1)} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
  }

  function pintarLista() {
    filas.replaceChildren();
    for (const inc of incidencias) {
      const fila = filas.insertRow();
      fila.className = "navegable";
      fila.classList.toggle("seleccionada", !!actual && actual.id === inc.id);
      fila.tabIndex = 0;
      fila.setAttribute("aria-selected", String(!!actual && actual.id === inc.id));
      fila.insertCell().textContent = inc.referencia;
      fila.insertCell().textContent = inc.cliente ? inc.cliente.nombre : "—";
      fila.insertCell().append(insignia(ESTADOS[inc.estado] || [inc.estado, "neutra"]));
      fila.addEventListener("click", () => abrir(inc.id));
      fila.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(inc.id); } });
    }
    if (!incidencias.length) {
      const celda = filas.insertRow().insertCell();
      celda.colSpan = 3;
      celda.textContent = TH.t(cargando ? "Cargando incidencias…" : "No hay incidencias de correo.");
    }
    tabla.setAttribute("aria-busy", String(cargando));
    mas.classList.toggle("oculto", !cursor);
    estadoLista.textContent = cargando ? "" : TH.t(incidencias.length === 1 ? "{n} incidencia mostrada" : "{n} incidencias mostradas", { n: incidencias.length });
  }

  function pintarDetalle() {
    if (!actual) { detalle.classList.add("oculto"); return; }
    const d = actual;
    detalle.classList.remove("oculto");
    document.getElementById("titulo-detalle").textContent = TH.t("Incidencia · {referencia}", { referencia: d.referencia });
    document.getElementById("error-registrado").textContent = TH.t("Error registrado: {error}", { error: d.error || d.descripcion });
    document.getElementById("destinatario").textContent = TH.t("Destinatario: {email}", { email: d.destinatario || "—" });
    if (document.activeElement !== email) email.value = d.contacto ? d.contacto.email : "";
    const lista = document.getElementById("intentos");
    lista.replaceChildren(...d.intentos.map((i) => {
      const li = document.createElement("li");
      const fecha = document.createElement("time");
      fecha.dateTime = i.fecha;
      fecha.textContent = fechaHora(i.fecha);
      const origen = document.createElement("span");
      origen.textContent = TH.t(i.origen_texto);
      li.append(fecha, origen, insignia(INTENTOS[i.estado] || [i.estado, "neutra"]));
      return li;
    }));
    const ultimo = d.intentos[d.intentos.length - 1];
    document.getElementById("nota-4b").classList.toggle("oculto", !ultimo || ultimo.estado !== "ACEPTADO_SIN_CONFIRMAR");
    const abierta = d.puede_reenviar;
    email.disabled = !abierta;
    document.getElementById("acciones").classList.toggle("oculto", !abierta);
    const cerrada = document.getElementById("cerrada");
    cerrada.classList.toggle("oculto", abierta);
    const entregada = d.notificacion && d.notificacion.estado_entrega === "ENTREGADA";
    const [titulo, texto] = entregada
      ? ["Entrega confirmada → incidencia cerrada", "Se actualiza la comunicación y se informa al administrador."]
      : ["Incidencia cerrada", "La comunicación ya no requiere reenvío y se ha informado al administrador."];
    cerrada.className = "aviso incidencias__cerrada " + (entregada ? "aviso--exito" : "aviso--info") + (abierta ? " oculto" : "");
    cerrada.querySelector("strong").dataset.i18nEs = titulo;
    cerrada.querySelector("span").dataset.i18nEs = texto;
    TH.traducir(cerrada);
  }

  function actualizarFila(d) {
    const i = incidencias.findIndex((x) => x.id === d.id);
    if (i >= 0) incidencias[i] = { ...incidencias[i], estado: d.estado, referencia: d.referencia };
  }

  async function abrir(id) {
    errorEmail.classList.add("oculto");
    email.removeAttribute("aria-invalid");
    try {
      actual = await TH.api("GET", `${API}/${encodeURIComponent(id)}`);
      const url = new URL(location.href);
      url.searchParams.set("id", id);
      history.replaceState(null, "", url);
      errorPagina.classList.add("oculto");
    } catch (err) {
      actual = null;
      TH.mostrarError(err, errorPagina);
    }
    pintarLista();
    pintarDetalle();
  }

  async function cargar(ampliar = false) {
    cargando = true;
    pintarLista();
    try {
      const pagina = await TH.api("GET", API + (ampliar && cursor ? "?cursor=" + encodeURIComponent(cursor) : ""));
      incidencias = ampliar ? [...incidencias, ...pagina.resultados] : pagina.resultados;
      cursor = pagina.siguiente;
    } catch (err) {
      TH.mostrarError(err, errorPagina);
    } finally {
      cargando = false;
      pintarLista();
    }
  }

  async function accion(ruta, cuerpo) {
    botones.forEach((b) => { b.disabled = true; });
    try {
      actual = await TH.api("POST", `${API}/${encodeURIComponent(actual.id)}/${ruta}`, cuerpo);
      actualizarFila(actual);
      errorEmail.classList.add("oculto");
      email.removeAttribute("aria-invalid");
      return actual;
    } catch (err) {
      if (err.detalles && err.detalles.email) {
        errorEmail.textContent = TH.t(err.message);
        errorEmail.classList.remove("oculto");
        email.setAttribute("aria-invalid", "true");
        email.focus();
      } else TH.mostrarError(err, errorPagina);
      return null;
    } finally {
      botones.forEach((b) => { b.disabled = false; });
      pintarLista();
      pintarDetalle();
    }
  }

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    if (!sesion.permisos.includes("incidencias.gestionar")) {
      document.getElementById("columnas").classList.add("oculto");
      TH.mostrarError(new Error("No tienes permiso para esta operación."), errorPagina);
      return;
    }
    // CU-17 pasos 3-6: corrige el contacto (si cambió) y reintenta en el acto
    form.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const nuevo = email.value.trim();
      const cuerpo = actual.contacto && nuevo && nuevo.toLowerCase() !== actual.contacto.email ? { email: nuevo } : {};
      const d = await accion("reenviar", cuerpo);
      if (!d) return;
      const ultimo = d.intentos[d.intentos.length - 1];
      if (d.estado === "RESUELTA") TH.mensaje("exito", "Entrega confirmada → incidencia cerrada");
      else if (ultimo && ultimo.estado === "ACEPTADO_SIN_CONFIRMAR") TH.mensaje("aviso", "Aceptado sin confirmar", "No se da por entregado hasta que el proveedor lo confirme.");
      else TH.mensaje("error", "El reenvío ha fallado", "Se conserva la incidencia y se programa otro intento periódico.");
    });
    // CU-17 3a: el error no puede corregirse todavía
    document.getElementById("dejar").addEventListener("click", async () => {
      if (await accion("dejar-abierta")) TH.mensaje("info", "La incidencia permanece abierta");
    });
    mas.addEventListener("click", () => cargar(true));
    document.addEventListener("th:idioma", () => { pintarLista(); pintarDetalle(); });
    cargar().then(() => {
      const id = TH.param("id") || (incidencias[0] && incidencias[0].id);
      if (id) abrir(id);
    });
  });
})();
