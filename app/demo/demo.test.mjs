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
});
