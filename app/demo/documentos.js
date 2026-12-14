/* PDF y ZIP autónomos para los documentos de la demostración. */
(function (demo) {
  "use strict";

  const codificador = new TextEncoder();
  const codificar = (texto) => codificador.encode(texto);

  function archivo(partes, tipo, nombre) {
    return Object.assign(new Blob(partes, { type: tipo }), { nombre });
  }

  function literalPdf(texto) {
    return Array.from(String(texto).replace(/€/g, "EUR").replace(/[–—]/g, "-"), (caracter) => {
      const codigo = caracter.codePointAt(0);
      if (codigo < 32 || codigo > 255) return "?";
      if (codigo >= 127) return "\\" + codigo.toString(8).padStart(3, "0");
      if ("\\()".includes(caracter)) return "\\" + caracter;
      return caracter;
    }).join("");
  }

  function bloques(texto, ancho) {
    return String(texto).split(/\r?\n/).flatMap((parrafo) => {
      const lineas = [];
      let resto = parrafo;
      while (resto.length > ancho) {
        const separador = resto.lastIndexOf(" ", ancho);
        const corte = separador > 0 ? separador : ancho;
        lineas.push(resto.slice(0, corte));
        resto = resto.slice(corte).trimStart();
      }
      return [...lineas, resto];
    });
  }

  function pdf(titulo, contenido, nombre) {
    const lineas = contenido.flatMap((linea) => bloques(linea, 83));
    const objetos = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ];
    const paginas = [];
    for (let inicio = 0; inicio < Math.max(1, lineas.length); inicio += 35) {
      const pagina = objetos.length + 1;
      paginas.push(pagina + " 0 R");
      const rotulo = inicio ? titulo + " · " + paginas.length : titulo;
      const cuerpo = [
        "0.12 0.22 0.30 rg",
        "BT /F2 12 Tf 52 788 Td (TURBINEH) Tj ET",
        "BT /F2 19 Tf 52 750 Td (" + literalPdf(rotulo) + ") Tj ET",
        "0.78 0.82 0.86 RG 52 730 m 543 730 l S",
        "BT /F1 11 Tf 52 698 Td 17 TL",
        ...lineas.slice(inicio, inicio + 35).map((linea) => "(" + literalPdf(linea) + ") Tj T*"),
        "ET",
        "BT /F1 9 Tf 52 52 Td (" + literalPdf("Documento ficticio de demostración") + ") Tj ET",
      ].join("\n");
      objetos.push(
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (pagina + 1) + " 0 R >>",
        "<< /Length " + cuerpo.length + " >>\nstream\n" + cuerpo + "\nendstream",
      );
    }
    objetos[1] = "<< /Type /Pages /Kids [ " + paginas.join(" ") + " ] /Count " + paginas.length + " >>";
    let fichero = "%PDF-1.4\n";
    const offsets = objetos.map((objeto, indice) => {
      const offset = fichero.length;
      fichero += (indice + 1) + " 0 obj\n" + objeto + "\nendobj\n";
      return String(offset).padStart(10, "0") + " 00000 n \n";
    });
    const tabla = fichero.length;
    fichero += "xref\n0 " + (objetos.length + 1) + "\n0000000000 65535 f \n" + offsets.join("")
      + "trailer\n<< /Size " + (objetos.length + 1) + " /Root 1 0 R >>\nstartxref\n" + tabla + "\n%%EOF\n";
    return archivo([fichero], "application/pdf", nombre);
  }

  async function sha256(blob) {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
    return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  const tablaCrc = Uint32Array.from({ length: 256 }, (_, indice) => {
    let crc = indice;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    return crc;
  });

  function crc32(datos) {
    let crc = 0xffffffff;
    for (const byte of datos) crc = (crc >>> 8) ^ tablaCrc[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  }

  function cabecera(tamano, firma, campos) {
    const bytes = new Uint8Array(tamano);
    const vista = new DataView(bytes.buffer);
    vista.setUint32(0, firma, true);
    for (const [offset, valor, largo] of campos) {
      if (largo === 4) vista.setUint32(offset, valor, true);
      else vista.setUint16(offset, valor, true);
    }
    return bytes;
  }

  async function zip(ficheros, nombre) {
    const locales = [];
    const directorio = [];
    let offset = 0;
    let tamDirectorio = 0;
    for (const [ruta, contenido] of ficheros) {
      const datos = typeof contenido === "string" ? codificar(contenido) : new Uint8Array(await contenido.arrayBuffer());
      const rutaBytes = codificar(ruta);
      const crc = crc32(datos);
      const longitud = datos.length;
      const local = cabecera(30, 0x04034b50, [
        [4, 20], [6, 0x800], [12, 0x21], [14, crc, 4], [18, longitud, 4], [22, longitud, 4], [26, rutaBytes.length],
      ]);
      const central = cabecera(46, 0x02014b50, [
        [4, 20], [6, 20], [8, 0x800], [14, 0x21], [16, crc, 4], [20, longitud, 4], [24, longitud, 4],
        [28, rutaBytes.length], [42, offset, 4],
      ]);
      locales.push(local, rutaBytes, datos);
      directorio.push(central, rutaBytes);
      offset += local.length + rutaBytes.length + longitud;
      tamDirectorio += central.length + rutaBytes.length;
    }
    const fin = cabecera(22, 0x06054b50, [
      [8, ficheros.length], [10, ficheros.length], [12, tamDirectorio, 4], [16, offset, 4],
    ]);
    return archivo([...locales, ...directorio, fin], "application/zip", nombre);
  }

  demo.documentos = { pdf, sha256, zip };
})(THDemo);
