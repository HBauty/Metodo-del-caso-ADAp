/* Controles compartidos de la interfaz de la demostración (sin dependencias). */
(function () {
  "use strict";
  window.THControls = {};

  const pagina = document.body.dataset.pagina;
  if (pagina !== "login" && pagina !== "registro") return;
  const email = document.getElementById("email");
  // Las cuentas de la demo son ficticias: el placeholder de producción (@turbine.es) no sirve aquí.
  email.placeholder = "nombre@" + THDemo.dominioPublico;
  if (pagina !== "login") return;

  const form = document.getElementById("form-login");
  const caja = document.createElement("div");
  caja.className = "aviso aviso--info demo-cuentas";
  const titulo = document.createElement("strong");
  titulo.textContent = "Demo · contraseña: " + THDemo.clavePublica;
  const botones = document.createElement("div");
  botones.className = "demo-cuentas__botones";
  for (const cuenta of THDemo.rolesDemo) {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "boton boton--neutro";
    boton.textContent = cuenta.rol + " · " + cuenta.nombre;
    boton.addEventListener("click", () => {
      email.value = cuenta.email;
      document.getElementById("clave").value = THDemo.clavePublica;
      form.requestSubmit();
    });
    botones.append(boton);
  }
  const reiniciar = document.createElement("button");
  reiniciar.type = "button";
  reiniciar.className = "boton boton--neutro";
  reiniciar.textContent = "Restablecer datos de la demo";
  reiniciar.addEventListener("click", async () => {
    await THDemo.restablecer();
    TH.mensaje("exito", "Datos de la demo restablecidos");
  });
  botones.append(reiniciar);
  caja.append(titulo, botones);
  form.append(caja);
})();
