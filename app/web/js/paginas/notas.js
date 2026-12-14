/* FR22. Notas aclaratorias y menciones seleccionadas en la ficha de cliente o factura. */
(function () {
  "use strict";

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    const panel = document.getElementById("notas-aclaratorias");
    const id = TH.param("id");
    if (!panel || !id) return;
    const tipo = panel.dataset.notasDe;
    if (!sesion.permisos.includes(`${tipo}.consultar`)) return;

    const ruta = `/api/gestion/${tipo}/${encodeURIComponent(id)}/notas`;
    panel.innerHTML = `
      <h2 class="tarjeta__titulo" id="titulo-notas" data-i18n>Notas aclaratorias</h2>
      <form class="notas__form">
        <fieldset disabled>
          <div class="campo">
            <label for="texto-nota" data-i18n>Nueva nota</label>
            <textarea class="entrada" id="texto-nota" name="texto" maxlength="2000" rows="3" required></textarea>
          </div>
          <div class="campo notas__menciones">
            <label for="candidato-nota" data-i18n>Menciones (opcional)</label>
            <div class="notas__selector">
              <select class="entrada" id="candidato-nota" name="menciones" disabled></select>
              <button type="button" class="boton boton--neutro" data-anadir disabled data-i18n>Añadir mención</button>
            </div>
            <span class="notas__estado" data-estado-menciones role="status" data-i18n></span>
            <button type="button" class="enlace-boton oculto" data-reintentar-menciones data-i18n>Reintentar</button>
            <ul class="notas__seleccion" data-seleccion></ul>
          </div>
          <button type="submit" class="boton" data-i18n>Guardar nota</button>
        </fieldset>
        <div class="notas__estado" data-estado-guardar role="status" data-i18n></div>
        <div class="error-campo" data-error-guardar role="alert" data-i18n></div>
      </form>
      <div class="notas__estado" data-estado-lista role="status" data-i18n></div>
      <div class="error-campo" data-error-lista role="alert" data-i18n></div>
      <button type="button" class="enlace-boton oculto" data-reintentar-lista data-i18n>Reintentar</button>
      <ul class="notas__lista" data-lista></ul>
      <button type="button" class="boton boton--neutro oculto" data-mas data-i18n>Cargar más notas</button>`;
    TH.traducir(panel);

    const $ = (selector) => panel.querySelector(selector);
    const formulario = $("form");
    const campos = $("fieldset");
    const texto = $("#texto-nota");
    const selector = $("#candidato-nota");
    const botonAnadir = $("[data-anadir]");
    const botonMas = $("[data-mas]");
    const seleccion = new Map();
    let candidatos = [];
    let notas = [];
    let cursor = null;

    function estado(elemento, mensaje) {
      elemento.dataset.i18nEs = mensaje;
      elemento.textContent = TH.t(mensaje);
    }

    function pintarMenciones() {
      const disponible = selector.value;
      const opciones = candidatos.filter((c) => !seleccion.has(c.id));
      selector.replaceChildren(new Option(TH.t("Selecciona un usuario"), ""));
      for (const candidato of opciones) selector.add(new Option(candidato.nombre, candidato.id));
      if (opciones.some((c) => c.id === disponible)) selector.value = disponible;
      selector.disabled = opciones.length === 0 || seleccion.size >= 20;
      botonAnadir.disabled = selector.disabled || !selector.value;
      $("[data-seleccion]").replaceChildren(...Array.from(seleccion.values(), (c) => {
        const fila = document.createElement("li");
        const quitar = document.createElement("button");
        quitar.type = "button";
        quitar.className = "notas__quitar";
        quitar.textContent = "×";
        quitar.setAttribute("aria-label", TH.t("Quitar mención a {nombre}", { nombre: c.nombre }));
        quitar.addEventListener("click", () => {
          seleccion.delete(c.id);
          pintarMenciones();
          selector.focus();
        });
        fila.append(c.nombre, quitar);
        return fila;
      }));
    }

    function pintarNotas() {
      const fechaHora = new Intl.DateTimeFormat(TH.idioma, { dateStyle: "medium", timeStyle: "short" });
      $("[data-lista]").replaceChildren(...notas.map((nota) => {
        const fila = document.createElement("li");
        const cabecera = document.createElement("div");
        const autor = document.createElement("strong");
        const fecha = document.createElement("time");
        const cuerpo = document.createElement("p");
        cabecera.className = "notas__cabecera";
        autor.textContent = nota.autor.nombre;
        fecha.dateTime = nota.fecha;
        fecha.textContent = fechaHora.format(new Date(nota.fecha));
        cuerpo.textContent = nota.texto;
        cabecera.append(autor, fecha);
        fila.append(cabecera, cuerpo);
        if (nota.menciones.length) {
          const menciones = document.createElement("div");
          menciones.className = "notas__estado";
          menciones.textContent = nota.menciones.map((m) => `@${m.nombre || m.id}`).join(" · ");
          fila.append(menciones);
        }
        return fila;
      }));
    }

    async function cargarNotas(mas = false) {
      botonMas.disabled = true;
      $("[data-reintentar-lista]").classList.add("oculto");
      estado($("[data-error-lista]"), "");
      estado($("[data-estado-lista]"), "Cargando notas…");
      try {
        const pagina = await TH.api("GET", mas ? `${ruta}?cursor=${encodeURIComponent(cursor)}` : ruta);
        notas = mas ? [...notas, ...pagina.resultados] : pagina.resultados;
        cursor = pagina.siguiente;
        pintarNotas();
        estado($("[data-estado-lista]"), notas.length ? "" : "Todavía no hay notas.");
        botonMas.classList.toggle("oculto", !cursor);
        campos.disabled = false;
      } catch (_) {
        estado($("[data-estado-lista]"), "");
        estado($("[data-error-lista]"), "No se pudieron cargar las notas.");
        if (!mas) $("[data-reintentar-lista]").classList.remove("oculto");
      } finally {
        botonMas.disabled = false;
      }
    }

    async function cargarMenciones() {
      $("[data-reintentar-menciones]").classList.add("oculto");
      try {
        ({ resultados: candidatos } = await TH.api("GET", `${ruta}/mencionables`));
        pintarMenciones();
        estado($("[data-estado-menciones]"), candidatos.length ? "" : "No hay otros usuarios disponibles para mencionar.");
      } catch (_) {
        estado($("[data-estado-menciones]"), "No se pudieron cargar los usuarios mencionables.");
        $("[data-reintentar-menciones]").classList.remove("oculto");
      }
    }

    selector.addEventListener("change", () => { botonAnadir.disabled = !selector.value; });
    botonAnadir.addEventListener("click", () => {
      const candidato = candidatos.find((c) => c.id === selector.value);
      if (!candidato) return;
      seleccion.set(candidato.id, candidato);
      pintarMenciones();
      (selector.disabled ? texto : selector).focus();
    });
    $("[data-reintentar-lista]").addEventListener("click", () => cargarNotas());
    $("[data-reintentar-menciones]").addEventListener("click", cargarMenciones);
    botonMas.addEventListener("click", () => cargarNotas(true));
    formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      campos.disabled = true;
      estado($("[data-estado-guardar]"), "");
      estado($("[data-error-guardar]"), "");
      try {
        const menciones = [...seleccion.keys()];
        const nota = await TH.api("POST", ruta, { texto: texto.value.trim(), menciones });
        notas.unshift(nota);
        pintarNotas();
        formulario.reset();
        seleccion.clear();
        pintarMenciones();
        estado($("[data-estado-lista]"), "");
        estado($("[data-estado-guardar]"), menciones.length ?
          "Nota guardada. Los avisos se enviarán a los usuarios mencionados." : "Nota guardada.");
      } catch (error) {
        estado($("[data-error-guardar]"), error.estado === 400 ? error.message : "No se pudo guardar la nota.");
      } finally {
        campos.disabled = false;
      }
    });
    document.addEventListener("th:idioma", () => { pintarNotas(); pintarMenciones(); });
    panel.classList.remove("oculto");
    cargarNotas();
    cargarMenciones();
  });
})();
