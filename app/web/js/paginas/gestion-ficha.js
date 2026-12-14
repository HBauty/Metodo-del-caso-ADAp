/* Paquete B · utilidades comunes de las pantallas de Gestión: cabecera de la ficha (06, 08, 09),
   insignias de suscripción y textos de tarifas. Solo formatea datos de la API; nunca calcula importes. */
(function () {
  "use strict";

  const ESTADO_SUSCRIPCION = {
    ACTIVA: ["Activa", "exito"], PAUSADA: ["Pausada", "aviso"], CANCELADA: ["Cancelada", "neutra"],
  };
  const TIPO_CONTACTO = { FACTURACION: "Facturación / cobros", PRINCIPAL: "Dirección", TECNICO: "Técnico", OTRO: "Otro" };
  const IDIOMAS = { es: "Español", en: "English" };

  function insignia(texto, tono) {
    const s = document.createElement("span");
    s.className = "insignia insignia--" + tono;
    s.dataset.i18n = texto;
    s.textContent = TH.t(texto);
    return s;
  }

  /* Insignia de la cabecera de la ficha («Suscripción activa»…), o el estado de la baja. */
  function estadoFicha(ficha) {
    if (ficha.estado_ficha === "PENDIENTE_BAJA") return ["Baja pendiente de liquidación", "error"];
    if (ficha.estado_ficha === "BAJA") return ["Dado de baja", "neutra"];
    const s = ficha.suscripcion;
    if (!s) return ["Sin suscripción", "neutra"];
    return {
      ACTIVA: ["Suscripción activa", "exito"], PAUSADA: ["Suscripción pausada", "aviso"], CANCELADA: ["Suscripción cancelada", "neutra"],
    }[s.estado_suscripcion];
  }

  /* «250k–500k €»: solo formato de los límites del tramo (RN6). */
  function tramo(desde, hasta, moneda) {
    const k = (v) => {
      const n = Number(v);
      return n >= 1000 ? Math.round(n / 1000) + "k" : String(Math.round(n));
    };
    const simbolo = { EUR: "€", USD: "$", GBP: "£" }[moneda || "EUR"] || moneda;
    return k(desde) + "–" + k(hasta) + " " + simbolo;
  }

  function puede(sesion, permiso) { return (sesion.permisos || []).includes(permiso); }

  async function cargar(id) { return TH.api("GET", "/api/gestion/clientes/" + encodeURIComponent(id)); }

  /* Monta la cabecera de 06 (también de fondo en 08 y 09) en `contenedor`. */
  function cabecera(contenedor, ficha, sesion, extra) {
    const s = ficha.suscripcion;
    const vigente = s && s.estado_suscripcion !== "CANCELADA";
    const [texto, tono] = estadoFicha(ficha);
    contenedor.innerHTML = `
      <p class="migas"><a href="/clientes.html" data-i18n>Clientes</a>  /  <span>${TH.esc(ficha.nombre_empresa)}</span>${extra ? "  /  <span data-i18n>" + TH.esc(extra) + "</span>" : ""}</p>
      <div class="ficha__cabeza">
        <h1 class="titulo">${TH.esc(ficha.nombre_empresa)}</h1>
        <span class="ficha__estado"></span>
        <div class="ficha__acciones">
          <a class="boton" id="nueva-factura" href="/factura-nueva.html?id_cliente=${encodeURIComponent(ficha.id)}" data-i18n>Nueva factura</a>
          <a class="boton boton--secundario" id="nuevo-acuerdo" href="/acuerdo-nuevo.html?id=${encodeURIComponent(ficha.id)}" data-i18n>Nuevo acuerdo</a>
          <div class="mas-acciones">
            <button type="button" class="boton boton--secundario" id="mas-acciones" aria-haspopup="true" aria-expanded="false" aria-controls="menu-acciones" data-i18n>Más acciones ▾</button>
            <div class="mas-acciones__menu oculto" id="menu-acciones"></div>
          </div>
        </div>
      </div>`;
    contenedor.querySelector(".ficha__estado").replaceWith(Object.assign(insignia(texto, tono), { className: "insignia insignia--" + tono + " ficha__estado" }));
    const activo = ficha.estado_ficha !== "BAJA";
    contenedor.querySelector("#nueva-factura").classList.toggle("oculto", !activo || !puede(sesion, "facturas.crear_manual"));
    contenedor.querySelector("#nuevo-acuerdo").classList.toggle("oculto", ficha.estado_ficha !== "ACTIVO" || vigente || !puede(sesion, "suscripciones.registrar"));

    // «Más acciones»: reanudar una pausa (FR6), reactivar una ficha dada de baja (FR8) y ver sus facturas.
    const menu = contenedor.querySelector("#menu-acciones");
    const boton = contenedor.querySelector("#mas-acciones");
    const opciones = [];
    if (s && s.pausa && s.estado_suscripcion !== "CANCELADA" && puede(sesion, "suscripciones.pausar")) {
      opciones.push(["Reanudar suscripción", () => accion("/api/gestion/suscripciones/" + s.id + "/reactivar", s.version, "Suscripción reanudada")]);
    }
    if (ficha.estado_ficha === "BAJA" && puede(sesion, "clientes.crear")) {
      opciones.push(["Reactivar ficha", () => accion("/api/gestion/clientes/" + ficha.id + "/reactivar", ficha.version, "Ficha reactivada")]);
    }
    if (puede(sesion, "facturas.consultar")) {
      opciones.push(["Ver facturas", () => { location.href = "/facturas.html?q=" + encodeURIComponent(ficha.nombre_empresa); }]);
    }
    for (const [etiqueta, fn] of opciones) {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitem");
      b.dataset.i18n = etiqueta;
      b.textContent = TH.t(etiqueta);
      b.addEventListener("click", fn);
      menu.append(b);
    }
    if (!opciones.length) {
      const p = document.createElement("p");
      p.className = "mas-acciones__vacio";
      p.dataset.i18n = "No hay más acciones disponibles.";
      p.textContent = TH.t(p.dataset.i18n);
      menu.append(p);
    }
    menu.setAttribute("role", "menu");
    const cerrar = () => { menu.classList.add("oculto"); boton.setAttribute("aria-expanded", "false"); };
    boton.addEventListener("click", () => {
      const abrir = menu.classList.contains("oculto");
      menu.classList.toggle("oculto", !abrir);
      boton.setAttribute("aria-expanded", String(abrir));
      if (abrir) menu.querySelector("button")?.focus();
    });
    menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { cerrar(); boton.focus(); } });
    document.addEventListener("click", (e) => { if (!e.target.closest(".mas-acciones")) cerrar(); });
    TH.traducir(contenedor);
  }

  async function accion(ruta, version, exito) {
    try {
      await TH.api("POST", ruta, { version });
      sessionStorage.setItem("th-gestion-mensaje", JSON.stringify(["exito", exito, ""]));
      location.reload();
    } catch (err) {
      TH.mostrarError(err);
    }
  }

  /* Muestra en la ficha el aviso que deja la pantalla anterior (guardar, pausar, baja, acuerdo, revisión). */
  function mensajePendiente() {
    const m = sessionStorage.getItem("th-gestion-mensaje");
    if (!m) return;
    sessionStorage.removeItem("th-gestion-mensaje");
    const [tipo, titulo, texto] = JSON.parse(m);
    TH.mensaje(tipo, titulo, texto);
  }

  function avisarAlVolver(tipo, titulo, texto) {
    sessionStorage.setItem("th-gestion-mensaje", JSON.stringify([tipo, titulo, texto || ""]));
  }

  window.Gestion = {
    ESTADO_SUSCRIPCION, TIPO_CONTACTO, IDIOMAS, insignia, estadoFicha, tramo, puede, cargar, cabecera, mensajePendiente, avisarAlVolver,
  };
})();
