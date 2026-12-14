/* 18 Configuración de recordatorios (CU-05, FR19, FR27). Consulta: Administrador; modificación: Superadministrador (D9). */
(function () {
  "use strict";

  const API = "/api/comunicaciones/recordatorios/configuracion";
  const form = document.getElementById("config");
  const antes = document.getElementById("reglas-antes");
  const frecuencia = document.getElementById("frecuencia");
  const tono = document.getElementById("tono");
  const guardar = document.getElementById("guardar");
  const errorPagina = document.getElementById("error-pagina");
  const OPCIONES = ["envio_automatico", "incluir_soporte", "idioma_cliente", "avisar_responsable"];

  let config = null;

  function reglaTras() {
    return config.reglas.find((r) => r.referencia === "VENCIMIENTO");
  }

  function pintarFrecuencias(actual) {
    const valores = [2, 3]; // FR19: «cada dos o tres días»
    if (actual && !valores.includes(actual)) valores.push(actual);
    frecuencia.replaceChildren(...valores.sort((a, b) => a - b).map((n) => {
      const o = document.createElement("option");
      o.value = n;
      o.textContent = TH.t(n === 1 ? "Cada día" : "Cada {n} días", { n });
      return o;
    }));
    frecuencia.value = actual;
  }

  function pintarEjecucion() {
    const e = config.ejecucion;
    const revision = document.getElementById("ejecucion-revision");
    const envios = document.getElementById("ejecucion-envios");
    const incidencias = document.getElementById("ejecucion-incidencias");
    if (!e) {
      revision.textContent = TH.t("Aún no se ha ejecutado la revisión diaria.");
      envios.textContent = "";
      incidencias.classList.add("oculto");
      return;
    }
    const cuando = e.es_hoy ? TH.t("Hoy {hora}", { hora: e.hora }) : TH.formatoFecha(e.fecha) + " " + e.hora;
    revision.textContent = cuando + " · " + TH.t(e.facturas_revisadas === 1 ? "1 factura revisada" : "{n} facturas revisadas", { n: e.facturas_revisadas });
    envios.textContent = TH.t(e.avisos_enviados === 1 ? "1 aviso enviado" : "{n} avisos enviados", { n: e.avisos_enviados })
      + " · " + TH.t(e.rebotes === 1 ? "1 rebote" : "{n} rebotes", { n: e.rebotes });
    incidencias.textContent = TH.t(e.incidencias === 1 ? "1 incidencia creada (ext. 3a)" : "{n} incidencias creadas (ext. 3a)", { n: e.incidencias });
    incidencias.classList.toggle("oculto", !e.incidencias);
  }

  function pintar() {
    antes.replaceChildren(...config.reglas.filter((r) => r.referencia === "EMISION").map((r) => {
      const etiqueta = document.createElement("label");
      etiqueta.className = "casilla";
      const casilla = document.createElement("input");
      casilla.type = "checkbox";
      casilla.checked = r.activa;
      casilla.dataset.regla = r.id;
      const texto = document.createElement("span");
      texto.textContent = TH.t(r.nombre);
      etiqueta.append(casilla, texto);
      return etiqueta;
    }));
    const tras = reglaTras();
    pintarFrecuencias(tras ? tras.frecuencia_dias : 3);
    if (tras) tono.value = tras.tono;
    for (const o of OPCIONES) form.elements[o].checked = !!config.opciones[o];
    const editable = config.puede_configurar;
    form.querySelectorAll("input, select").forEach((e) => { e.disabled = !editable; });
    guardar.classList.toggle("oculto", !editable);
    document.getElementById("solo-lectura").classList.toggle("oculto", editable);
    pintarEjecucion();
  }

  async function cargar() {
    try {
      config = await TH.api("GET", API);
      errorPagina.classList.add("oculto");
      pintar();
    } catch (err) {
      TH.mostrarError(err, errorPagina);
    }
  }

  function cambios() {
    // Solo se envía lo que cambió: cada cambio sube la versión y queda auditado.
    const reglas = [...antes.querySelectorAll("input[data-regla]")]
      .map((c) => [config.reglas.find((x) => x.id === c.dataset.regla), c.checked])
      .filter(([r, activa]) => r.activa !== activa)
      .map(([r, activa]) => ({ id: r.id, version: r.version, activa }));
    const tras = reglaTras();
    if (tras && (tras.frecuencia_dias !== Number(frecuencia.value) || tras.tono !== tono.value)) {
      reglas.push({ id: tras.id, version: tras.version, frecuencia_dias: Number(frecuencia.value), tono: tono.value });
    }
    const cuerpo = { reglas };
    if (OPCIONES.some((o) => form.elements[o].checked !== !!config.opciones[o])) {
      cuerpo.opciones = { version: config.opciones.version };
      for (const o of OPCIONES) cuerpo.opciones[o] = form.elements[o].checked;
    }
    return cuerpo;
  }

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    if (!sesion.permisos.includes("recordatorios.suspender") && !sesion.permisos.includes("recordatorios.configurar")) {
      form.parentElement.classList.add("oculto");
      TH.mostrarError(new Error("No tienes permiso para esta operación."), errorPagina);
      return;
    }
    form.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      guardar.disabled = true;
      try {
        config = await TH.api("PUT", API, cambios());
        pintar();
        TH.mensaje("exito", "Configuración guardada");
      } catch (err) {
        if (err.estado === 409) {
          TH.mensaje("aviso", "Otra persona ha cambiado la configuración", "Se han cargado los datos actuales.");
          await cargar();
        } else TH.mostrarError(err, errorPagina, form);
      } finally {
        guardar.disabled = false;
      }
    });
    document.addEventListener("th:idioma", () => config && pintar());
    cargar();
  });
})();
