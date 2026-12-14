/* Registrarse (CU-00) y su caso exitoso · InterfazRegistro del diagrama de secuencia CU-00.
   POST /api/acceso/registro → caso exitoso (pasos 4-5) | 3a dominio no corporativo | 3b ya registrado (redirige a CU-01). */
(function () {
  "use strict";

  const form = document.getElementById("form-registro");
  const boton = document.getElementById("solicitar");
  const exito = document.getElementById("exito");
  const anotacion = document.getElementById("anotacion");
  const avisos = {
    dominio: document.getElementById("aviso-dominio"),
    registrado: document.getElementById("aviso-registrado"),
    error: document.getElementById("aviso-error"),
  };
  const errorClave = document.getElementById("error-clave");
  const errorRepetir = document.getElementById("error-repetir");
  const ESPERA_REDIRECCION = 2500;

  function prepararIdioma() {
    const sel = document.getElementById("idioma");
    sel.value = TH.idioma;
    sel.addEventListener("change", () => TH.cambiarIdioma(sel.value));
    if (TH.param("anotaciones") === "1") document.body.classList.add("con-anotaciones");
  }

  function limpiar() {
    Object.values(avisos).forEach((a) => a.classList.add("oculto"));
    [errorClave, errorRepetir].forEach((e) => e.classList.add("oculto"));
    form.querySelectorAll("[aria-invalid]").forEach((e) => e.removeAttribute("aria-invalid"));
  }

  function marcar(nombre) {
    const campo = form.elements[nombre];
    if (campo) campo.setAttribute("aria-invalid", "true");
  }

  async function solicitar(e) {
    e.preventDefault();
    limpiar();
    const datos = {
      nombre: form.nombre.value.trim(),
      email: form.email.value.trim(),
      clave: form.clave.value,
      repetir_clave: form.repetir_clave.value,
    };
    // CU-00 paso 2: todos los datos son obligatorios y la contraseña se repite igual
    const vacios = Object.keys(datos).filter((k) => !datos[k]);
    if (vacios.length) {
      vacios.forEach(marcar);
      avisos.error.className = "aviso aviso--error acceso__aviso";
      avisos.error.innerHTML = "<strong>" + TH.esc(TH.t("Completa todos los campos.")) + "</strong>";
      form.elements[vacios[0]].focus();
      return;
    }
    if (datos.clave !== datos.repetir_clave) {
      marcar("repetir_clave");
      errorRepetir.classList.remove("oculto");
      form.repetir_clave.focus();
      return;
    }
    boton.disabled = true;
    try {
      await TH.api("POST", "/api/acceso/registro", datos);
      // Caso exitoso (pasos 4-5)
      form.classList.add("oculto");
      exito.classList.remove("oculto");
      anotacion.textContent = "CU-00 pasos 4-5";
      exito.focus();
    } catch (err) {
      if (err.codigo === "dominio_no_corporativo") {          // ext. 3a
        avisos.dominio.classList.remove("oculto");
        marcar("email");
        form.email.focus();
      } else if (err.codigo === "correo_ya_registrado") {      // ext. 3b → CU-01
        avisos.registrado.classList.remove("oculto");
        const destino = (err.detalles && err.detalles.redirigir) || "/login.html";
        setTimeout(() => { location.href = destino + "?email=" + encodeURIComponent(datos.email); }, ESPERA_REDIRECCION);
      } else {
        if (err.detalles && err.detalles.clave) {
          errorClave.textContent = [].concat(err.detalles.clave).map((m) => TH.t(m)).join(" ");
          errorClave.classList.remove("oculto");
        }
        TH.mostrarError(err, avisos.error, form);
        avisos.error.classList.add("acceso__aviso");
      }
    } finally {
      boton.disabled = false;
    }
  }

  function iniciar() {
    prepararIdioma();
    TH.traducir();
    form.addEventListener("submit", solicitar);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
