/* IniciarSesión (CU-01) y su caso fallido · InterfazLogin del diagrama de secuencia CU-01.
   POST /api/acceso/iniciar-sesion → AccesoConcedido (bandeja) | 2a dominio | 3a credenciales o cuenta inactiva | usuario no existe. */
(function () {
  "use strict";

  const form = document.getElementById("form-login");
  const email = document.getElementById("email");
  const clave = document.getElementById("clave");
  const boton = document.getElementById("entrar");
  const acceso = document.getElementById("acceso");
  const avisos = {
    dominio: document.getElementById("aviso-dominio"),
    credenciales: document.getElementById("aviso-credenciales"),
    noExiste: document.getElementById("aviso-no-existe"),
    error: document.getElementById("aviso-error"),
  };
  const errorEmail = document.getElementById("error-email");
  const subtitulo = document.getElementById("subtitulo");
  const enlaceRegistro = document.getElementById("enlace-registro");
  const anotacion = document.getElementById("anotacion");

  function prepararIdioma() {
    const sel = document.getElementById("idioma");
    sel.value = TH.idioma;
    sel.addEventListener("change", () => TH.cambiarIdioma(sel.value));
    if (TH.param("anotaciones") === "1") document.body.classList.add("con-anotaciones");
  }

  function limpiar() {
    Object.values(avisos).forEach((a) => a.classList.add("oculto"));
    errorEmail.classList.add("oculto");
    email.removeAttribute("aria-invalid");
    clave.removeAttribute("aria-invalid");
  }

  // Estado «caso fallido» del Penpot: sin subtítulo ni enlace, botón «Reintentar».
  function fallo(aviso, conEnlace) {
    acceso.classList.add("acceso--fallo");
    acceso.classList.remove("acceso--inicio");
    subtitulo.classList.add("oculto");
    enlaceRegistro.classList.toggle("oculto", !conEnlace);
    boton.dataset.i18nEs = "Reintentar";
    boton.textContent = TH.t("Reintentar");
    anotacion.textContent = "CU-01 ext. 2a / 3a";
    aviso.classList.remove("oculto");
  }

  async function entrar(e) {
    e.preventDefault();
    limpiar();
    boton.disabled = true;
    try {
      await TH.api("POST", "/api/acceso/iniciar-sesion", { email: email.value.trim(), clave: clave.value });
      location.href = "/bandeja.html"; // CU-01 paso 4: entorno restringido (bandeja de entrada)
    } catch (err) {
      clave.value = "";
      if (err.codigo === "dominio_no_corporativo") {          // ext. 2a
        fallo(avisos.dominio, false);
        errorEmail.classList.remove("oculto");
        email.setAttribute("aria-invalid", "true");
        email.focus();
      } else if (err.codigo === "credenciales_incorrectas") {  // ext. 3a
        fallo(avisos.credenciales, false);
        clave.setAttribute("aria-invalid", "true");
        clave.focus();
      } else if (err.codigo === "usuario_no_existe") {         // secuencia CU-01: usuario no registrado
        fallo(avisos.noExiste, true);
        email.setAttribute("aria-invalid", "true");
        email.focus();
      } else {
        fallo(avisos.error, false);
        TH.mostrarError(err, avisos.error, form);
        avisos.error.classList.add("acceso__aviso", "acceso__aviso--medio");
      }
    } finally {
      boton.disabled = false;
    }
  }

  async function iniciar() {
    prepararIdioma();
    TH.traducir();
    const previo = TH.param("email");   // CU-00 3b redirige aquí con el correo ya registrado
    if (previo) { email.value = previo; clave.focus(); }
    form.addEventListener("submit", entrar);
    try {
      await TH.sesion();                  // ya hay sesión válida: directo a la bandeja
      location.replace("/bandeja.html");
    } catch (_) { /* sin sesión: se queda en el login */ }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
