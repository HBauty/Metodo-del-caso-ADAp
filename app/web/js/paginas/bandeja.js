/* FR22 y CU-01 paso 4: tareas activas de los módulos visibles en la sesión. */
(function () {
  "use strict";

  const resumen = document.getElementById("resumen");
  const tarjetas = Array.from(resumen.querySelectorAll("[data-conteo]"));
  const titulo = document.getElementById("titulo-tareas");
  const tabla = document.getElementById("tabla-tareas");
  const filas = document.getElementById("filas-tareas");
  const aviso = document.getElementById("aviso-bandeja");
  const error = document.getElementById("error-bandeja");
  const reintentar = document.getElementById("reintentar");
  const quitarFiltro = document.getElementById("quitar-filtro");
  const estado = document.getElementById("estado-bandeja");

  const MODULOS = {
    facturacion: { nombre: "Facturación", permisos: ["facturas.consultar"] },
    comunicaciones: { nombre: "Comunicaciones", permisos: ["incidencias.gestionar", "facturas.consultar"] },
    gestion: { nombre: "Gestión de clientes", permisos: ["revisiones.resolver"] },
  };
  const TARJETAS = {
    aprobaciones_pendientes: ["facturacion", "aprobaciones.resolver"],
    facturas_vencidas: ["facturacion", "facturas.consultar"],
    pagos_por_conciliar: ["facturacion", "cobros.consultar"],
    incidencias_abiertas: ["comunicaciones", "incidencias.gestionar"],
    revisiones_pendientes: ["gestion", "revisiones.resolver"],
  };
  const TIPOS = {
    aprobacion: "Aprobación",
    conciliacion: "Conciliación",
    incidencia_correo: "Incidencia",
    revision_anual: "Revisión anual",
    seguimiento_pausado: "Seguimiento pausado",
  };
  const ESTADOS = {
    PENDIENTE: ["Pendiente", "aviso"],
    VENCIDA: ["Vencida", "error"],
    VENCE_PRONTO: ["Vence pronto", "aviso"],
    DISCREPANCIA: ["Parcial", "aviso"],
    ABIERTA: ["Abierta", "error"],
    EN_PROCESO: ["En proceso", "aviso"],
    PAUSADO: ["Pausado", "neutra"],
  };
  const FILTROS = { aprobacion: "Aprobaciones pendientes", revision_anual: "Revisiones anuales" };

  const modulos = new Map();
  let permisos = new Set();
  let filtro = null;

  function mostrarResumen() {
    let visibles = 0;
    for (const tarjeta of tarjetas) {
      const clave = tarjeta.dataset.conteo;
      const [modulo, permiso] = TARJETAS[clave];
      const fuente = modulos.get(modulo);
      const total = fuente?.datos?.conteos[clave];
      const propias = clave === "aprobaciones_pendientes" && total > 0;
      const visible = Boolean(fuente && (permisos.has(permiso) || propias));
      tarjeta.classList.toggle("oculto", !visible);
      if (!visible) continue;
      visibles++;
      const valor = tarjeta.querySelector(".bandeja__total");
      valor.textContent = total === undefined ? "—" : new Intl.NumberFormat(TH.idioma).format(total);
      const etiqueta = fuente.fallo ? TH.t("No disponible") : total === undefined ? TH.t("Cargando tareas…") : "";
      valor.title = etiqueta;
    }
    resumen.classList.toggle("oculto", visibles === 0);
  }

  function detalle(tarea) {
    if (tarea.tipo === "revision_anual") return TH.t(tarea.titulo);
    if (tarea.importe != null) {
      const importe = TH.formatoImporte(tarea.importe, tarea.moneda);
      return tarea.referencia ? `${tarea.referencia} · ${importe}` : importe;
    }
    return tarea.resumen || tarea.detalle;
  }

  function agregarTarea(tarea) {
    const fila = filas.insertRow();
    const tipo = tarea.tipo === "deuda" ? ESTADOS[tarea.estado]?.[0] : TIPOS[tarea.tipo];
    const enlace = document.createElement("a");
    enlace.href = tarea.enlace;
    enlace.textContent = tipo ? TH.t(tipo) : tarea.titulo;
    fila.insertCell().append(enlace);
    fila.insertCell().textContent = tarea.cliente || "—";
    fila.insertCell().textContent = detalle(tarea);
    fila.insertCell().textContent = TH.formatoFecha(tarea.fecha);

    let insignia = ESTADOS[tarea.estado];
    if (tarea.tipo === "revision_anual") insignia = ["Pendiente", "neutra"];
    if (tarea.tipo === "conciliacion" && !tarea.cliente) insignia = ["Sin asociar", "neutra"];
    const [texto, color] = insignia || [tarea.estado || "—", "neutra"];
    const etiqueta = document.createElement("span");
    etiqueta.className = "insignia insignia--" + color;
    etiqueta.textContent = TH.t(texto);
    fila.insertCell().append(etiqueta);
  }

  function renderizar() {
    mostrarResumen();
    const fallos = [];
    const tareas = [];
    let cargando = false;
    for (const [id, fuente] of modulos) {
      if (fuente.fallo) fallos.push(TH.t(MODULOS[id].nombre));
      if (fuente.datos) tareas.push(...fuente.datos.tareas);
      cargando ||= fuente.cargando;
    }
    const visibles = (filtro ? tareas.filter((t) => t.tipo === filtro) : tareas).sort((a, b) => (
      a.prioridad - b.prioridad || (b.fecha || "").localeCompare(a.fecha || "")
    ));

    const mensaje = fallos.length ? TH.t("No se pudo cargar: {modulos}.", {
      modulos: new Intl.ListFormat(TH.idioma).format(fallos),
    }) : "";
    aviso.classList.toggle("oculto", !mensaje);
    if (error.textContent !== mensaje) error.textContent = mensaje;
    titulo.textContent = TH.t(FILTROS[filtro] || "Tareas recientes");
    quitarFiltro.classList.toggle("oculto", !filtro);
    tabla.setAttribute("aria-busy", String(cargando));
    filas.replaceChildren();
    for (const tarea of visibles) agregarTarea(tarea);
    if (!visibles.length) {
      const celda = filas.insertRow().insertCell();
      celda.colSpan = 5;
      let texto = filtro ? "No hay tareas de este tipo." : "No hay tareas recientes.";
      if (cargando) texto = "Cargando tareas…";
      else if (fallos.length && !filtro) texto = "No hay tareas disponibles.";
      celda.textContent = TH.t(texto);
    }
    estado.textContent = cargando ? "" : TH.t(
      visibles.length === 1 ? "{n} tarea mostrada" : "{n} tareas mostradas", { n: visibles.length },
    );
  }

  function cargar(ids) {
    const peticiones = ids.map((id) => {
      const fuente = { cargando: true, datos: null, fallo: false };
      modulos.set(id, fuente);
      return { id, fuente };
    });
    renderizar();
    for (const { id, fuente } of peticiones) {
      TH.api("GET", `/api/${id}/bandeja`).then((datos) => {
        if (!Array.isArray(datos?.tareas) || !datos.conteos) throw new Error("Respuesta de bandeja incompleta");
        fuente.datos = datos;
      }).catch(() => {
        fuente.fallo = true;
      }).finally(() => {
        fuente.cargando = false;
        renderizar();
      });
    }
  }

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    permisos = new Set(sesion.permisos);
    if (!permisos.has("aprobaciones.resolver")) {
      const enlace = resumen.querySelector('[data-conteo="aprobaciones_pendientes"] a');
      enlace.setAttribute("href", "#tareas");
      enlace.dataset.filtro = "aprobacion";
    }
    resumen.addEventListener("click", (evento) => {
      const enlace = evento.target.closest("[data-filtro]");
      if (!enlace) return;
      evento.preventDefault();
      filtro = enlace.dataset.filtro;
      renderizar();
      titulo.focus();
    });
    quitarFiltro.addEventListener("click", () => {
      filtro = null;
      renderizar();
      titulo.focus();
    });
    reintentar.addEventListener("click", () => cargar(Array.from(modulos.keys()).filter((id) => modulos.get(id).fallo)));
    document.addEventListener("th:idioma", renderizar);
    cargar(Object.keys(MODULOS).filter((id) => MODULOS[id].permisos.some((permiso) => permisos.has(permiso))));
  });
})();
