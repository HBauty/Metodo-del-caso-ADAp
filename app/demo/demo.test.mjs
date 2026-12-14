/* Comprobaciones de la demostración estática (sin servidor).
   Simula el entorno del navegador y ejecuta los scripts del demo para validar
   que THDemo queda correctamente registrado y responde a las operaciones básicas. */
import { describe, it } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";

const BASE = fileURLToPath(new URL(".", import.meta.url));
function leer(archivo) { return readFileSync(join(BASE, archivo), "utf8"); }

function definir(prop, valor) {
  Object.defineProperty(globalThis, prop, { value: valor, configurable: true, writable: true });
}

function entorno() {
  const store = {};
  definir("window", globalThis);
  definir("localStorage", {
    getItem: (k) => store[k] || null,
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  });
  definir("crypto", { randomUUID: () => "00000000-0000-0000-0000-000000000000", subtle: { digest: async () => new Uint8Array(32) } });
  definir("navigator", { locks: undefined, language: "es" });
  definir("location", { origin: "http://localhost", search: "" });
  definir("Blob", class { constructor(p, o) { this.parts = p; this.type = o && o.type; this.nombre = "fichero.bin"; } arrayBuffer() { return Promise.resolve(new ArrayBuffer(0)); } });
  definir("TextEncoder", class { encode(t) { return new Uint8Array([...t].map((c) => c.charCodeAt(0))); } });
  definir("URL", globalThis.URL);
  globalThis.URL.createObjectURL = () => "blob:mock";
  definir("Intl", { DateTimeFormat: class { constructor() {} format() { return "2026-01-01"; } } });
  definir("HTMLElement", class {});
  definir("Element", globalThis.HTMLElement);
  definir("Node", globalThis.HTMLElement);
  definir("document", {
    documentElement: { lang: "es", dataset: {} },
    body: {
      dataset: { publica: "1" }, style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {} },
      appendChild: () => {}, insertBefore: () => {}, removeChild: () => {},
      querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, dispatchEvent: () => true,
    },
    createElement: () => ({
      style: {}, className: "", innerHTML: "", dataset: {},
      addEventListener: () => {}, setAttribute: () => {}, removeAttribute: () => {},
      classList: { add: () => {}, remove: () => {}, toggle: () => {} },
      querySelector: () => null, querySelectorAll: () => [], appendChild: () => {}, replaceWith: () => {},
    }),
    createEvent: () => ({ initEvent: () => {} }),
    readyState: "complete",
    addEventListener: () => {},
  });
}

const scripts = ["core.js", "datos.js", "acceso.js", "gestion.js", "documentos.js", "finanzas.js", "comunicaciones.js", "controles.js"];

describe("demo build scripts", () => {
  it("todos los scripts del demo existen y se leen", () => {
    for (const s of scripts) assert.doesNotThrow(() => leer(s), s + " debe existir");
  });

  it("THDemo registra los modulos acceso y facturacion", () => {
    entorno();
    for (const s of scripts) runInThisContext(leer(s));
    const THDemo = globalThis.window.THDemo;
    assert.ok(typeof THDemo.api === "function");
    assert.ok(typeof THDemo.entrar === "function");
    assert.ok(typeof THDemo.nuevoId === "function");
    assert.ok(typeof THDemo.fechaLocal === "function");
  });

  it("registro y inicio de sesion funcionan en memoria", async () => {
    entorno();
    for (const s of scripts) runInThisContext(leer(s));
    const THDemo = globalThis.window.THDemo;

    const creado = await THDemo.api("POST", "/api/acceso/registro", {
      nombre: "Ana Lopez", email: "ana.lopez@turbine.example", clave: "TurbineDemo", repetir_clave: "TurbineDemo",
    });
    assert.equal(creado.estado, "PENDIENTE");

    const sesion = await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "laura.perez@turbine.example", clave: "TurbineDemo" });
    assert.ok(sesion.usuario);
    assert.ok(sesion.permisos.includes("clientes.consultar"));

    const clientes = await THDemo.api("GET", "/api/gestion/clientes?q=mar");
    assert.ok(Array.isArray(clientes.resultados));

    const bandejaFinanzas = await THDemo.api("GET", "/api/facturacion/bandeja");
    assert.ok(bandejaFinanzas.conteos.aprobaciones_pendientes > 0);
    assert.ok(bandejaFinanzas.conteos.facturas_vencidas > 0);
    assert.ok(bandejaFinanzas.tareas.some((t) => t.tipo === "aprobacion"));
    assert.ok(bandejaFinanzas.tareas.some((t) => t.tipo === "deuda"));

    const conteosPorModulo = {
      facturacion: ["aprobaciones_pendientes", "facturas_vencidas", "pagos_por_conciliar"],
      comunicaciones: ["incidencias_abiertas"],
      gestion: ["revisiones_pendientes"],
    };
    for (const [modulo, claves] of Object.entries(conteosPorModulo)) {
      const bandeja = await THDemo.api("GET", "/api/" + modulo + "/bandeja");
      assert.ok(Array.isArray(bandeja.tareas));
      for (const clave of claves) assert.equal(typeof bandeja.conteos[clave], "number");
    }
  });

  it("fichas de cliente: alta, consulta, edición, notas, pausa, baja y reactivación", async () => {
    entorno();
    for (const s of scripts) runInThisContext(leer(s));
    const THDemo = globalThis.window.THDemo;
    await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "laura.perez@turbine.example", clave: "TurbineDemo" });

    const alta = {
      razon_social: "QA Hotel S.L.", nombre_empresa: "QA Hotel S.L.", nombre_comercial: "QA Hotel", nif_identificador_fiscal: "B99999999",
      pais: "España", moneda: "EUR", direccion: "Calle QA 1, 28001 Madrid", fecha_contratacion: "2026-01-01",
      condiciones_pago_particulares: "Transferencia", idioma_facturacion: "es", etiquetas: [],
      contactos: [{ nombre: "Ana QA", email: "ana@qa.example", tipo_contacto: "FACTURACION", idioma: "es" }],
    };
    const creado = await THDemo.api("POST", "/api/gestion/clientes", alta);
    const ficha = await THDemo.api("GET", "/api/gestion/clientes/" + creado.id);
    assert.equal(ficha.nombre_empresa, "QA Hotel S.L.");
    assert.equal(ficha.ubicacion, "Madrid");
    assert.equal(ficha.historial.total, 0);
    await assert.rejects(THDemo.api("POST", "/api/gestion/clientes", alta), { codigo: "nif_duplicado" });

    const editada = await THDemo.api("PATCH", "/api/gestion/clientes/" + creado.id, { version: ficha.version, sector: "Hotel" });
    assert.equal(editada.sector, "Hotel");
    await assert.rejects(THDemo.api("PATCH", "/api/gestion/clientes/" + creado.id, { version: ficha.version, sector: "X" }), { codigo: "conflicto_concurrencia" });
    assert.ok((await THDemo.api("GET", "/api/gestion/clientes/plantilla")).campos.length);

    await THDemo.api("POST", "/api/gestion/clientes/mar-azul/notas", { texto: "Nota de prueba" });
    assert.equal((await THDemo.api("GET", "/api/gestion/clientes/mar-azul/notas")).resultados.length, 1);
    assert.ok(Array.isArray((await THDemo.api("GET", "/api/gestion/facturas/fac-rio-verde/notas")).resultados));
    assert.ok(Array.isArray((await THDemo.api("GET", "/api/gestion/facturas/fac-rio-verde/notas/mencionables")).resultados));

    const ruta = "/api/gestion/suscripciones/suscripcion-mar-azul/";
    await assert.rejects(THDemo.api("POST", ruta + "pausar", { motivo: "" }), { codigo: "datos_invalidos" });
    const pausada = await THDemo.api("POST", ruta + "pausar", { motivo: "Reformas", fecha_inicio: "2026-01-01", version: 1 });
    assert.equal(pausada.estado_suscripcion, "PAUSADA");
    const reanudada = await THDemo.api("POST", ruta + "reactivar", { version: pausada.version });
    assert.equal(reanudada.estado_suscripcion, "ACTIVA");
    assert.equal(reanudada.pausa, null);

    assert.ok((await THDemo.api("GET", "/api/gestion/clientes/rio-verde/deudas")).resultados.length);
    assert.equal((await THDemo.api("POST", "/api/gestion/clientes/rio-verde/baja", { motivo: "Cierre" })).estado_ficha, "PENDIENTE_BAJA");
    assert.equal((await THDemo.api("POST", "/api/gestion/clientes/" + creado.id + "/baja", { motivo: "Cierre" })).estado_ficha, "BAJA");
    assert.equal((await THDemo.api("POST", "/api/gestion/clientes/" + creado.id + "/reactivar", {})).estado_ficha, "ACTIVO");

    await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "carlos.diaz@turbine.example", clave: "TurbineDemo" });
    await assert.rejects(THDemo.api("GET", "/api/gestion/clientes/sierra-nevada"), { codigo: "permiso_denegado" });
    assert.equal((await THDemo.api("GET", "/api/gestion/clientes/sol")).nombre_empresa, "Apartamentos Sol");
  });

  it("los importes aceptan la coma decimal del formulario en español", async () => {
    entorno();
    for (const s of scripts) runInThisContext(leer(s));
    const THDemo = globalThis.window.THDemo;
    await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "laura.perez@turbine.example", clave: "TurbineDemo" });
    const borrador = await THDemo.api("POST", "/api/facturacion/facturas", { id_cliente: "mar-azul", subtotal: "100,50", concepto: "Coma decimal" });
    assert.equal(borrador.subtotal, "100.50");
  });

  it("crear y emitir una factura borrador", async () => {
    entorno();
    for (const s of scripts) runInThisContext(leer(s));
    const THDemo = globalThis.window.THDemo;

    await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "laura.perez@turbine.example", clave: "TurbineDemo" });

    const borrador = await THDemo.api("POST", "/api/facturacion/facturas", {
      id_cliente: "mar-azul", subtotal: "100.00", concepto: "Factura de prueba demo",
    });
    assert.equal(borrador.estado_emision, "BORRADOR");

    const val = await THDemo.api("GET", "/api/facturacion/facturas/" + borrador.id + "/validaciones");
    assert.equal(val.puede_emitir, true);

    const emitida = await THDemo.api("POST", "/api/facturacion/facturas/" + borrador.id + "/emitir");
    assert.equal(emitida.estado_emision, "EMITIDA");
    assert.ok(emitida.numero_factura);
  });

  it("comprobante desde el detalle de factura (CU-15)", async () => {
    entorno();
    for (const s of scripts) runInThisContext(leer(s));
    const THDemo = globalThis.window.THDemo;
    await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "laura.perez@turbine.example", clave: "TurbineDemo" });

    const clientes = await THDemo.api("GET", "/api/facturacion/comprobantes/clientes");
    assert.ok(clientes.resultados.length);
    const ctx = await THDemo.api("GET", "/api/facturacion/comprobantes/contexto?factura=fac-alameda");
    assert.equal(ctx.factura.id, "fac-alameda");
    assert.equal(ctx.tipo, "COBRO");
    const q = "cliente=" + ctx.cliente.id + "&tipo=" + ctx.tipo;
    const ops = await THDemo.api("GET", "/api/facturacion/comprobantes/operaciones?" + q);
    assert.ok(ops.resultados.some((op) => op.id_operacion === ctx.operacion));
    const vista = await THDemo.api("GET", "/api/facturacion/comprobantes/vista-previa?" + q + "&operacion=" + ctx.operacion);
    assert.equal(vista.confirmada, true);
    const r = await THDemo.api("POST", "/api/facturacion/comprobantes", { cliente: ctx.cliente.id, tipo: ctx.tipo, operacion: ctx.operacion });
    assert.ok(await THDemo.api("GET", r.pdf));

    const sinConfirmar = { cliente: "sol", tipo: "COBRO", operacion: "mov-sol" };
    await assert.rejects(THDemo.api("POST", "/api/facturacion/comprobantes", sinConfirmar), (e) => e.codigo === "operacion_sin_confirmar");
  });

  it("control de versiones rechaza datos en conflicto", async () => {
    entorno();
    for (const s of scripts) runInThisContext(leer(s));
    const THDemo = globalThis.window.THDemo;

    await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "laura.perez@turbine.example", clave: "TurbineDemo" });
    const borrador = await THDemo.api("POST", "/api/facturacion/facturas", {
      id_cliente: "mar-azul", subtotal: "50.00", concepto: "Conflicto de version",
    });

    let error = null;
    try {
      await THDemo.api("PATCH", "/api/facturacion/facturas/" + borrador.id, { version: 999, concepto: "cambio" });
    } catch (err) { error = err; }
    assert.ok(error, "debe lanzar error de conflicto de version");
    assert.equal(error.codigo, "conflicto_concurrencia");
  });

  it("pantallas de demo muestran semillas y permiten acciones locales", async () => {
    entorno();
    for (const s of scripts) runInThisContext(leer(s));
    const THDemo = globalThis.window.THDemo;
    await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "laura.perez@turbine.example", clave: "TurbineDemo" });

    const filtros = await THDemo.api("GET", "/api/gestion/clientes/filtros");
    assert.ok(filtros.ubicaciones.includes("Málaga"));
    assert.ok(filtros.estados_factura.length);
    const clientes = await THDemo.api("GET", "/api/gestion/clientes");
    assert.equal(clientes.resultados.length, 6);

    const config = await THDemo.api("GET", "/api/comunicaciones/recordatorios/configuracion");
    assert.equal(config.reglas.length, 3);
    assert.equal(config.puede_configurar, false);

    const solicitudes = await THDemo.api("GET", "/api/facturacion/aprobaciones");
    assert.equal(solicitudes.resultados.length, 1);
    assert.equal(solicitudes.resultados[0].estado, "PENDIENTE");

    const cobros = await THDemo.api("GET", "/api/facturacion/cobros");
    assert.equal(cobros.resultados.length, 4);
    const parcial = cobros.resultados.find((m) => m.estado === "PARCIAL");
    assert.ok(parcial);
    const revisado = await THDemo.api("POST", "/api/facturacion/cobros/" + parcial.id + "/revisar", {
      accion: "ACEPTAR_PAGO", nota: "Revisión simulada",
    });
    assert.equal(revisado.estado, "PAGADA");

    const incidencias = await THDemo.api("GET", "/api/comunicaciones/incidencias");
    assert.equal(incidencias.resultados.length, 1);
    const resuelta = await THDemo.api("POST", "/api/comunicaciones/incidencias/incidencia-demo/reenviar", {
      email: "administracion@sierra-nevada.example",
    });
    assert.equal(resuelta.estado, "RESUELTA");

    await THDemo.api("POST", "/api/acceso/iniciar-sesion", { email: "marta.ruiz@turbine.example", clave: "TurbineDemo" });
    const editable = await THDemo.api("PUT", "/api/comunicaciones/recordatorios/configuracion", {
      reglas: [{ id: "aviso-vencimiento", version: 1, frecuencia_dias: 2 }],
    });
    assert.equal(editable.reglas.find((r) => r.id === "aviso-vencimiento").frecuencia_dias, 2);
  });
});
