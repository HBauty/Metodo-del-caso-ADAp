import { cpSync, copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
const fuente = join(app, "web");
const destino = join(app, "demo-dist");
const recursos = new URL("./", import.meta.url);
const scripts = ["core.js", "datos.js", "acceso.js", "gestion.js", "documentos.js", "finanzas.js", "comunicaciones.js"];
const paginas = readdirSync(fuente).filter((archivo) => archivo.endsWith(".html"));
const referencia = '<script src="/js/nucleo.js"></script>';
const encabezado = [
  '<link rel="stylesheet" href="/demo/demo.css">',
  ...scripts.map((archivo) => `<script src="/demo/${archivo}"></script>`),
  referencia,
  '<script src="/demo/controles.js"></script>',
].join("\n");

// Validar las entradas antes de sustituir la salida generada.
const htmlDemo = paginas.map((archivo) => {
  const html = readFileSync(join(fuente, archivo), "utf8");
  if (!html.includes(referencia)) throw new Error(`Falta la referencia a nucleo.js en ${archivo}`);
  return [archivo, html.replace(referencia, encabezado)];
});
const archivosDemo = [
  ...scripts, "controles.js", "demo.css", "documento.js", "documento.html", "_headers",
].map((archivo) => [archivo, new URL(archivo, recursos)]);
for (const [, archivo] of archivosDemo) readFileSync(archivo);

rmSync(destino, { recursive: true, force: true });
cpSync(fuente, destino, { recursive: true });
mkdirSync(join(destino, "demo"));
for (const [archivo, contenido] of htmlDemo) writeFileSync(join(destino, archivo), contenido);
for (const [nombre, archivo] of archivosDemo) {
  if (nombre === "documento.html") {
    const html = readFileSync(archivo, "utf8").replace(referencia, encabezado);
    writeFileSync(join(destino, "demo", nombre), html);
  } else {
    copyFileSync(archivo, nombre === "_headers" ? join(destino, nombre) : join(destino, "demo", nombre));
  }
}
console.log(`Demo estática generada en ${destino}`);
