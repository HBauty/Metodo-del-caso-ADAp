/* 16 Revisión anual de tarifa · CU-13 pasos 1-5, ext. 2a (sin datos de cobros) y 3a (rechazo).
   `?id_cliente=` abre la revisión del cliente (pasos 1-2); `?id=` muestra una revisión concreta. */
(function () {
  "use strict";

  const idCliente = TH.param("id_cliente");
  const idRevision = TH.param("id");
  const errorPagina = document.getElementById("error-pagina");
  let datos = null;

  function mes(iso) {
    return new Date(iso + "T00:00:00").toLocaleDateString(TH.idioma === "en" ? "en-GB" : "es-ES", { month: "long", year: "numeric" });
  }

  function pintar() {
    const c = datos.cliente;
    const fichaUrl = "/cliente.html?id=" + encodeURIComponent(c.id);
    const miga = document.getElementById("miga-cliente");
    miga.textContent = c.nombre_empresa;
    miga.href = fichaUrl;
    document.getElementById("titulo").textContent = TH.t("Revisión anual · {cliente}", { cliente: c.nombre_empresa });
    document.getElementById("aviso-titulo").textContent = TH.t("Se ha cumplido 1 año desde el alta ({fecha})", { fecha: TH.formatoFecha(c.fecha_contratacion) });

    // Gráfico de barras de los cobros mensuales: alturas proporcionales (solo presentación); los dos meses más altos, resaltados.
    const grafico = document.getElementById("grafico");
    const cuerpoTabla = document.querySelector("#tabla-cobros tbody");
    grafico.replaceChildren();
    cuerpoTabla.replaceChildren();
    const valores = datos.cobros.map((x) => Number(x.importe));
    const maximo = Math.max(...valores, 0);
    const altos = [...valores].sort((a, b) => b - a).slice(0, 2);
    datos.cobros.forEach((x, i) => {
      const barra = document.createElement("div");
      barra.className = "grafico__barra" + (altos.includes(valores[i]) && maximo > 0 ? " grafico__barra--alta" : "");
      barra.style.height = (maximo ? Math.max(1, Math.round((valores[i] / maximo) * 100)) : 1) + "%";
      barra.title = mes(x.mes) + ": " + TH.formatoImporte(x.importe, datos.tarifa_actual.moneda);
      grafico.append(barra);
      const fila = cuerpoTabla.insertRow();
      fila.insertCell().textContent = mes(x.mes);
      fila.insertCell().textContent = TH.formatoImporte(x.importe, datos.tarifa_actual.moneda);
    });
    grafico.setAttribute("aria-label", TH.t("Cobros del último año"));

    const actual = datos.tarifa_actual;
    document.getElementById("actual").textContent = actual.nombre + " · " + TH.formatoImporte(actual.cuota, actual.moneda) + TH.t("/mes");
    const r = datos.revision;
    const p = r && r.tarifa_propuesta;
    const total = document.getElementById("total");
    if (r && p) {
      total.textContent = TH.t("Total cobrado: {total}  ·  tramo {tramo}", {
        total: TH.formatoImporte(r.ingresos_cobrados_anio, p.moneda).replace(/[.,]00(?= |$)/, ""),
        tramo: Gestion.tramo(p.ingreso_anual_min, p.ingreso_anual_max, p.moneda),
      });
      document.getElementById("propuesta").textContent = p.nombre + " · " + TH.formatoImporte(p.cuota, p.moneda) + TH.t("/mes");
    } else {
      total.textContent = "";
      document.getElementById("propuesta").textContent = "—";
    }
    const efectiva = document.getElementById("efectiva");
    const resuelta = r && r.decision !== "PENDIENTE";
    if (resuelta) {
      const decision = { ACEPTADA: "Propuesta aceptada", AJUSTADA: "Propuesta ajustada", RECHAZADA: "Propuesta rechazada: se mantiene la tarifa" }[r.decision];
      efectiva.textContent = TH.t(decision) + (r.efectiva_desde ? " · " + TH.t("desde {fecha}", { fecha: TH.formatoFecha(r.efectiva_desde) }) : "");
    } else {
      efectiva.textContent = r && r.efectiva_desde ? TH.t("Se aplicará a pagos futuros desde {fecha}", { fecha: TH.formatoFecha(r.efectiva_desde) }) : "";
    }
    document.getElementById("botones").classList.toggle("oculto", !r || resuelta);
    document.getElementById("error-cobros").classList.toggle("oculto", !datos.error_cobros);
    document.getElementById("cuerpo").classList.remove("oculto");
  }

  async function resolver(decision) {
    const botones = document.querySelectorAll("#botones .boton");
    botones.forEach((b) => { b.disabled = true; });
    try {
      await TH.api("POST", "/api/gestion/revisiones/" + encodeURIComponent(datos.revision.id) + "/resolver", { decision });
      // CU-13 paso 5: el sistema confirma la actualización (o registra el rechazo, 3a).
      if (decision === "ACEPTADA") Gestion.avisarAlVolver("exito", "Tarifa actualizada", "Se aplicará a pagos futuros.");
      else Gestion.avisarAlVolver("info", "Decisión registrada", "Se mantiene la tarifa anterior.");
      location.href = "/cliente.html?id=" + encodeURIComponent(datos.cliente.id);
    } catch (err) {
      botones.forEach((b) => { b.disabled = false; });
      TH.mostrarError(err, errorPagina);
    }
  }

  document.addEventListener("th:listo", async ({ detail: sesion }) => {
    if (!Gestion.puede(sesion, "revisiones.resolver") || (!idCliente && !idRevision)) {
      TH.mostrarError(new Error(idCliente || idRevision ? "No tienes permiso para esta operación." : "Revisión anual no encontrada"), errorPagina);
      return;
    }
    document.getElementById("aceptar").addEventListener("click", () => resolver("ACEPTADA"));
    document.getElementById("rechazar").addEventListener("click", () => resolver("RECHAZADA"));
    document.addEventListener("th:idioma", () => datos && pintar());
    const carga = document.getElementById("carga");
    carga.classList.remove("oculto");
    try {
      datos = idCliente
        ? await TH.api("POST", "/api/gestion/clientes/" + encodeURIComponent(idCliente) + "/revision-anual")
        : await TH.api("GET", "/api/gestion/revisiones/" + encodeURIComponent(idRevision));
      pintar();
    } catch (err) {
      TH.mostrarError(err, errorPagina);
    } finally {
      carga.classList.add("oculto");
    }
  });
})();
