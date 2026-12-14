# Despliegue gratuito de la demostración en Cloudflare Pages

La demostración de TurbineH es un sitio **estático** (HTML + JS + localStorage). No necesita backend Django, ni Worker, ni base de datos: se ejecuta enteramente en el navegador del visitante. Por eso se puede desplegar **gratis en Cloudflare Pages** (sin cargo).

Cloudflare Pages Free incluye: despliegues ilimitados, ancho de banda ilimitado, dominios personalizados y hasta 100 builds al mes.

---

## Qué se despliega

La carpeta `app/demo-dist/` (generada por `npm run build:demo`) contiene:

```
demo-dist/
├── *.html              # Todas las pantallas (login, clientes, facturas, …)
├── css/                # Estilos de producción copiados de app/web/css
├── js/                 # JS de producción (nucleo.js, shell.js, paginas/, i18n/)
├── demo/               # Scripts de la demo (core.js, datos.js, acceso.js, …)
│   ├── demo.css
│   ├── controles.js
│   ├── documento.js
│   ├── documento.html
│   └── _headers        # Cabeceras de seguridad (CSP)
└── _headers
```

---

## Opción A: Despliegue automático desde GitHub (recomendado)

Conecta tu repositorio a Cloudflare Pages para que despliegue en cada `push`.

### 1. Sube el código a GitHub

```bash
# desde la raíz del repositorio
git add app/demo/ app/package.json
git commit -m "Demo: completa archivos faltantes y pruebas"
git push origin main
```

Asegúrate de que `demo-dist/` **no** se suba al repositorio (añádelo a `.gitignore` si no está).

### 2. Conecta en Cloudflare

1. Ve al [panel de Cloudflare](https://dash.cloudflare.com/).
2. **Workers & Pages** → **Create application** → **Pages**.
3. Elige **Connect to Git** y selecciona tu repositorio de GitHub.
4. Selecciona la rama (por ejemplo `main`).

### 3. Configura el build

En la pantalla de ajustes de build, indica:

| Campo | Valor |
|-------|-------|
| **Project name** | `turbineh-demo` |
| **Production branch** | `main` |
| **Root directory** | `app` |
| **Build command** | `npm install && npm run build:demo` |
| **Build output directory** | `demo-dist` |
| **Environment variables** | (ninguna necesaria) |

5. Haz clic en **Save and Deploy**.

### 4. Resultado

Cloudflare Pages te asignará una URL gratuita del tipo:
`https://turbineh-demo.<cuenta>.pages.dev`

Cada `push` a `main` desencadena un nuevo despliegue automático.

---

## Opción B: Despliegue manual con Wrangler (CLI)

Si no quieres conectar GitHub, puedes subir la carpeta generada directamente desde tu equipo.

### 1. Genera la versión estática

```bash
cd app
npm install
npm run build:demo
```

Esto crea `app/demo-dist/`.

### 2. Despliega a Pages

```bash
cd app
npx wrangler pages deploy demo-dist --project-name=turbineh-demo
```

Primera vez: te pedirá hacer `wrangler login` para autenticarte con Cloudflare.

Después del despliegue, Wrangler mostrará la URL de Pages (ej. `https://turbineh-demo.<cuenta>.pages.dev`).

### 3. Actualizaciones

Cada vez que cambies la demo, repite `npm run build:demo` + `wrangler pages deploy`.

---

## Opción C: Arrastra y suelta (sin CLI)

1. Ejecuta `npm run build:demo` en `app/`.
2. Ve a Cloudflare Dashboard → **Workers & Pages** → tu proyecto → **Deployments**.
3. Arrastra la carpeta `demo-dist/` al área de subida.

---

## Cómo funciona la demo en Pages

- Las pantallas cargan `demo/core.js`, `datos.js`, `acceso.js`, `gestion.js`, etc. en lugar del núcleo de producción (`/js/nucleo.js`).
- `nucleo.js` detecta `window.THDemo` y delega las llamadas de API (`TH.api`) a la simulación en memoria (`localStorage`).
- No hay servidor: los datos se guardan en el `localStorage` del navegador de cada visitante. Si el visitante borra los datos del sitio, se reinician con las semillas ficticias.
- Los PDF de factura se generan en el navegador (no se necesitan servicios externos).

---

## Cuentas de prueba precargadas

| Correo | Contraseña | Rol |
|--------|------------|-----|
| `marta.ruiz@turbine.example` | `TurbineDemo` | Superadministrador |
| `laura.perez@turbine.example` | `TurbineDemo` | Administrador |
| `carlos.diaz@turbine.example` | `TurbineDemo` | Lector |

---

## Comprobaciones antes de desplegar

```bash
cd app
npm install
npm run build:demo      # genera demo-dist/
npm run test:demo       # 5 pruebas pasan
```

Si `build:demo` o `test:demo` fallan, no despliegue: revise los archivos en `app/demo/`.

---

## Limitación conocida

Al ser un sitio estático sin backend, los cambios de un visitante no se ven desde otro navegador ni dispositivo (cada uno tiene su propio `localStorage`). Para una demo compartida en tiempo real se necesitaría el backend completo (Worker + Container + PostgreSQL), que ya no entra en el plan gratuito de Pages.
