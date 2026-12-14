/* TurbineH · núcleo del frontend (sin framework, sin compilación).
   Expone window.TH con:
     TH.api(metodo, ruta, cuerpo?)  -> Promise<datos>   (JSON, CSRF, errores normalizados)
     TH.descargar(ruta)             -> descarga un binario (PDF/ZIP) con la sesión
     TH.t(textoEs, vars?)           -> traducción (NFR4); el texto en español es la clave
     TH.traducir(raiz?)             -> aplica data-i18n, data-i18n-placeholder, data-i18n-title, data-i18n-aria-label
     TH.sesion()                    -> Promise<sesión actual> (GET /api/acceso/sesion, cacheada)
     TH.param(nombre)               -> parámetro de la URL
     TH.mensaje(tipo, titulo, texto)-> aviso flotante (exito | error | aviso | info)
     TH.formatoImporte(valor, moneda), TH.formatoFecha(iso)
     TH.esc(texto)                  -> escapa HTML
   Contrato de errores de la API: {error, mensaje, detalles}. Ver docs/CONVENCIONES.md. */
(function () {
  "use strict";

  const IDIOMAS = ["es", "en"];
  const diccionarios = { es: {}, en: {} };
  let idioma = localStorage.getItem("th-idioma") || ((navigator.language || "es").startsWith("en") ? "en" : "es");
  if (!IDIOMAS.includes(idioma)) idioma = "es";
  document.documentElement.lang = idioma;

  function leerCookie(nombre) {
    const m = document.cookie.match(new RegExp("(?:^|; )" + nombre + "=([^;]*)"));
    return m ? decodeURIComponent(m[1]) : "";
  }

  class ErrorApi extends Error {
    constructor(estado, cuerpo) {
      super((cuerpo && cuerpo.mensaje) || "Error inesperado");
      this.estado = estado;
      this.codigo = (cuerpo && cuerpo.error) || "error";
      this.detalles = (cuerpo && cuerpo.detalles) || {};
    }
  }

  async function asegurarCsrf() {
    if (!leerCookie("csrftoken")) await fetch("/api/acceso/csrf", { credentials: "same-origin" });
  }

  async function api(metodo, ruta, cuerpo) {
    if (window.THDemo) {
      try {
        return await window.THDemo.api(metodo, ruta, cuerpo);
      } catch (error) {
        if (error.codigo === "no_autenticado" && !document.body.dataset.publica) location.href = "/login.html";
        throw error;
      }
    }
    const opciones = { method: metodo, credentials: "same-origin", headers: { Accept: "application/json", "Accept-Language": idioma } };
    if (metodo !== "GET" && metodo !== "HEAD") {
      await asegurarCsrf();
      opciones.headers["X-CSRFToken"] = leerCookie("csrftoken");
      if (cuerpo instanceof FormData) opciones.body = cuerpo;
      else if (cuerpo !== undefined) {
        opciones.headers["Content-Type"] = "application/json";
        opciones.body = JSON.stringify(cuerpo);
      }
    }
    const r = await fetch(ruta, opciones);
    const tipo = r.headers.get("Content-Type") || "";
    const datos = tipo.includes("application/json") ? await r.json() : null;
    if (r.status === 401 || (r.status === 403 && datos && datos.error === "no_autenticado")) {
      if (!document.body.dataset.publica) location.href = "/login.html";
      throw new ErrorApi(r.status, datos);
    }
    if (!r.ok) throw new ErrorApi(r.status, datos);
    return datos;
  }

  async function descargar(ruta, nombre) {
    let blob, nombreArchivo;
    if (window.THDemo) {
      blob = await api("GET", ruta);
      nombreArchivo = blob.nombre;
    } else {
      const r = await fetch(ruta, { credentials: "same-origin" });
      if (!r.ok) {
        let cuerpo = null;
        try { cuerpo = await r.json(); } catch (_) { /* binario */ }
        throw new ErrorApi(r.status, cuerpo);
      }
      blob = await r.blob();
      const cd = r.headers.get("Content-Disposition") || "";
      const m = cd.match(/filename="?([^"]+)"?/);
      nombreArchivo = m && m[1];
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nombre || nombreArchivo || "documento";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function rutaDocumento(ruta) {
    return window.THDemo ? "/demo/documento.html?ruta=" + encodeURIComponent(ruta) : ruta;
  }

  function t(texto, vars) {
    let s = (idioma !== "es" && diccionarios[idioma][texto]) || texto;
    if (vars) for (const k in vars) s = s.split("{" + k + "}").join(vars[k]);
    return s;
  }

  function traducir(raiz) {
    raiz = raiz || document;
    raiz.querySelectorAll("[data-i18n]").forEach((el) => {
      if (!el.dataset.i18nEs) el.dataset.i18nEs = el.dataset.i18n || el.textContent.trim();
      el.textContent = t(el.dataset.i18nEs);
    });
    for (const attr of ["placeholder", "title", "aria-label"]) {
      raiz.querySelectorAll("[data-i18n-" + attr + "]").forEach((el) => {
        const clave = "i18nEs" + attr.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase());
        if (!el.dataset[clave]) el.dataset[clave] = el.getAttribute("data-i18n-" + attr) || el.getAttribute(attr) || "";
        el.setAttribute(attr, t(el.dataset[clave]));
      });
    }
    if (document.title && !document.body.dataset.tituloEs) document.body.dataset.tituloEs = document.title;
    if (document.body.dataset.tituloEs) document.title = t(document.body.dataset.tituloEs);
  }

  function registrarTraducciones(codigo, dic) { Object.assign(diccionarios[codigo] || (diccionarios[codigo] = {}), dic); }

  function cambiarIdioma(nuevo) {
    if (!IDIOMAS.includes(nuevo)) return;
    idioma = nuevo;
    localStorage.setItem("th-idioma", nuevo);
    document.documentElement.lang = nuevo;
    traducir();
    document.dispatchEvent(new CustomEvent("th:idioma", { detail: nuevo }));
  }

  let sesionCache = null;
  function sesion(forzar) {
    if (!sesionCache || forzar) sesionCache = api("GET", "/api/acceso/sesion");
    return sesionCache;
  }

  function param(nombre) { return new URLSearchParams(location.search).get(nombre); }

  function esc(texto) {
    return String(texto == null ? "" : texto).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function mensaje(tipo, titulo, texto, ms) {
    let caja = document.querySelector(".mensajes");
    if (!caja) {
      caja = document.createElement("div");
      caja.className = "mensajes";
      caja.setAttribute("role", "status");
      caja.setAttribute("aria-live", "polite");
      document.body.appendChild(caja);
    }
    const div = document.createElement("div");
    div.className = "aviso aviso--" + tipo;
    div.innerHTML = "<strong>" + esc(t(titulo)) + "</strong>" + (texto ? esc(t(texto)) : "");
    caja.appendChild(div);
    setTimeout(() => div.remove(), ms || 6000);
  }

  /* Muestra un ErrorApi en un contenedor (o como aviso flotante) y marca los campos de `detalles`. */
  function mostrarError(err, contenedor, formulario) {
    const texto = t(err.message || "Error inesperado");
    if (formulario) {
      formulario.querySelectorAll("[aria-invalid]").forEach((e) => e.removeAttribute("aria-invalid"));
      for (const campo in err.detalles || {}) {
        const e = formulario.querySelector('[name="' + campo + '"]');
        if (e) e.setAttribute("aria-invalid", "true");
      }
    }
    if (contenedor) {
      contenedor.className = "aviso aviso--error";
      contenedor.innerHTML = "<strong>" + esc(texto) + "</strong>";
      contenedor.classList.remove("oculto");
      contenedor.setAttribute("role", "alert");
    } else mensaje("error", texto);
  }

  function formatoImporte(valor, moneda) {
    if (valor === null || valor === undefined || valor === "") return "—";
    // Los importes llegan como texto decimal (NFR9). Solo se formatean, nunca se calculan aquí.
    const [ent, dec = "00"] = String(valor).split(".");
    const neg = ent.startsWith("-");
    const digitos = neg ? ent.slice(1) : ent;
    const miles = idioma === "en" ? "," : ".";
    const coma = idioma === "en" ? "." : ",";
    const conMiles = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, miles);
    const s = (neg ? "-" : "") + conMiles + coma + (dec + "00").slice(0, 2);
    const simbolo = { EUR: "€", USD: "$", GBP: "£" }[moneda || "EUR"] || moneda || "€";
    return idioma === "en" ? simbolo + s : s + " " + simbolo;
  }

  function formatoFecha(iso) {
    if (!iso) return "—";
    const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
    return d.toLocaleDateString(idioma === "en" ? "en-GB" : "es-ES");
  }

  window.TH = {
    api, descargar, t, traducir, registrarTraducciones, cambiarIdioma, sesion, param, esc, mensaje, mostrarError,
    formatoImporte, formatoFecha, ErrorApi, rutaDocumento,
    get idioma() { return idioma; },
  };
})();
