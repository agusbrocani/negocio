# Cerrajería Oscar: ventas, stock y trabajos

App web para el mostrador: registrar ventas (con botones, búsqueda o lector de códigos de barras), ventas del día, trabajos con señas y saldos, órdenes de compra, artículos y precios (con importación de la lista del proveedor en Excel), reportes, usuarios y registro de cambios.

Se instala en **una** computadora del local (el "servidor") con Docker. Las demás computadoras la usan desde el navegador, sin instalar nada.

## Qué computadora hace de servidor y cuáles la usan

| | Requisitos |
|---|---|
| **Servidor** (donde corre Docker) | Windows 10 de 64 bits (22H2) u 11, una Mac con una versión de macOS que Docker Desktop soporte (las tres últimas), o Linux, con [Docker Desktop](https://www.docker.com/products/docker-desktop/). Conviene que sea la que más tiempo está prendida. |
| **Computadoras que la usan** | Cualquiera de la red del local con uno de estos navegadores: Chrome o Edge 109 o más nuevo, Firefox 115 ESR o más nuevo, Safari 15 o más nuevo. |

**Windows 7** no puede ser el servidor, porque Docker no funciona en Windows 7. Sí puede usar la app: Chrome 109 y Edge 109 son las últimas versiones para Windows 7, y Firefox 115 ESR también funciona ahí. La app está probada en Chromium 109 y en Firefox 115 ESR.

## Instalar y abrir

1. Instalá Docker Desktop y abrilo. En su configuración, activá **Start Docker Desktop when you sign in**, así la app se levanta sola cuando se prende la computadora.
2. Copiá `.env.example` como `.env` y cambiá `DB_CLAVE` por una clave tuya.
3. En una terminal, dentro de esta carpeta:

   ```
   docker compose up -d --build
   ```

   La primera vez tarda unos minutos. Las siguientes, segundos.
4. Abrí **http://localhost:8080**.

Con `SEED_DEMO=false` (lo normal) la base arranca vacía. Al registrarse llega un mail con un enlace para confirmarlo: **la primera cuenta que confirma su mail queda como Administrador**. Las siguientes esperan a que un administrador les asigne un rol en Usuarios. Mientras no configures el correo, ese mail queda en el buzón de prueba (ver [Mails](#mails-para-confirmar-la-cuenta-y-recuperar-la-contraseña)).

### Probar con datos de ejemplo

Con `SEED_DEMO=true` en `.env`, la primera vez se cargan artículos, proveedores, ventas de dos semanas, trabajos, órdenes e ítems no cargados. Las cuentas tienen la contraseña `demo1234`:

| Mail | Rol |
|---|---|
| admin@ejemplo.com | Administrador |
| vendedor@ejemplo.com | Vendedor |
| nueva@ejemplo.com | sin rol: sirve para ver cómo se asigna uno |

Para borrar todo y empezar de nuevo (**se pierden todos los datos**): `docker compose down -v` y después `docker compose up -d`.

## Usarla desde las otras computadoras

1. En el servidor, averiguá su dirección IP: en Windows, `ipconfig` (la "Dirección IPv4", por ejemplo `192.168.0.20`); en macOS, Configuración del Sistema → Red.
2. En las otras computadoras, abrí `http://192.168.0.20:8080` (con la IP del servidor) y guardala en favoritos.
3. Si no abre desde otra computadora, en el servidor con Windows hay que permitir el puerto en el firewall. En una terminal de PowerShell abierta como administrador:

   ```
   New-NetFirewallRule -DisplayName "Cerrajeria 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private
   ```

   La red del local tiene que estar marcada como **privada** en Windows.
4. Conviene que el servidor tenga siempre la misma IP. Se configura en el router, como "reserva de DHCP" o "IP fija".

La app se usa con `http` dentro del local. No la publiques en internet así. Para eso hace falta un dominio con `https` y poner `COOKIE_SECURE=true`.

## Mails para confirmar la cuenta y recuperar la contraseña

La app manda dos mails: al registrarse, uno con un enlace para confirmar el mail (vence en 24 horas), y en Recuperar Contraseña, uno con un enlace para crear una contraseña nueva (vence en una hora y sirve una sola vez).

De entrada, los mails no salen a internet: quedan en un buzón de prueba que se ve en **http://localhost:8025** desde el servidor. Así se puede crear la primera cuenta y probar Recuperar Contraseña sin configurar nada. Pero quien se registre desde otra computadora no va a recibir su mail.

Para que lleguen de verdad, completá en `.env` los datos del correo saliente (SMTP) de tu proveedor y reiniciá con `docker compose up -d`. Por ejemplo, con una cuenta de Gmail que tenga "contraseña de aplicación":

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=tu-cuenta@gmail.com
SMTP_PASS=la-contraseña-de-aplicación
SMTP_FROM=Cerrajería Oscar <tu-cuenta@gmail.com>
APP_URL=http://192.168.0.20:8080
```

`APP_URL` es la dirección que va en el enlace del mail. Poné la del servidor, para que el enlace funcione desde cualquier computadora del local.

## Copias de seguridad

Hacé una copia seguido (por ejemplo, todos los días al cerrar) y guardala fuera de la computadora, en un pendrive o en la nube. Estos comandos funcionan igual en PowerShell, en la terminal de Mac y en Linux:

```
docker compose exec -T db pg_dump -U cerrajeria -d cerrajeria -f /tmp/copia.sql
docker compose cp db:/tmp/copia.sql ./copia-2026-12-24.sql
```

Para volver a una copia (**reemplaza todo lo que haya**):

```
docker compose down -v
docker compose up -d --wait db
docker compose cp ./copia-2026-12-24.sql db:/tmp/copia.sql
docker compose exec -T db psql -U cerrajeria -d cerrajeria -q -f /tmp/copia.sql
docker compose up -d
```

Si cambiaste `DB_USUARIO` o `DB_NOMBRE` en `.env`, usá esos valores en lugar de `cerrajeria`.

## Actualizar a una versión nueva

Con los archivos nuevos en esta carpeta: `docker compose up -d --build`. Los datos quedan en el volumen de la base y los cambios en la estructura se aplican solos al arrancar. Antes, hacé una copia de seguridad.

Si un cambio en la estructura no se puede aplicar a los datos que hay, no se aplica nada: la base queda como estaba y la API no arranca. `docker compose logs api` dice qué revisar.

## Cómo está hecha

```
docker-compose.yml          cuatro servicios: db, api, web y correo
docker-compose.pruebas.yml  el entorno aparte para las pruebas
backend/                    API en Node + Express, con PostgreSQL
  migraciones/              estructura de la base (se aplica sola al arrancar)
  src/rutas/                una ruta por área: ventas, trabajos, órdenes, artículos…
  src/controladores/        una operación por caso de uso, en trabajos y órdenes
  src/dominio/              las clases con las reglas de trabajos y órdenes
  src/repositorios/         traen esas clases de la base y las guardan
  pruebas/                  pruebas de la API
frontend/                   web en React, compilada con Vite y servida con nginx
  src/paginas/              una pantalla por archivo
  pruebas/                  pruebas de la web
e2e/                        pruebas de punta a punta con Playwright
docs/commits.md             cómo se nombran los commits
.claude/                    skills y hook para trabajar con Claude Code
```

- **db**: PostgreSQL. Sólo se puede conectar desde el servidor, en el puerto 5433, por ejemplo con pgAdmin o DBeaver.
- **api**: la lógica y las reglas. Valida todo lo que llega, guarda quién hizo cada cambio y maneja las sesiones con una cookie que vence a los 30 días sin usarse: mientras se usa, se renueva.
- **web**: nginx sirve la app y pasa `/api` a la API. Es el único servicio que se ve desde la red.
- **correo**: el buzón de prueba (Mailpit).

### Versiones

Todo usa versiones con soporte largo (LTS) o la rama estable, probadas juntas. Cada versión está fijada exacta, así una reinstalación usa exactamente lo mismo.

| Pieza | Versión | Por qué |
|---|---|---|
| Node.js | 24 (LTS) | LTS activa, con soporte hasta abril de 2028. |
| PostgreSQL | 17 | Versión mayor con soporte hasta 2029. |
| nginx | 1.30 | Rama estable. |
| Express | 5.2.1 | Rama 5, la actual con soporte. |
| pg | 8.23.1 | Cliente de PostgreSQL. |
| zod | 4.6.7 | La rama 3 tiene una falla de seguridad sin arreglo (GHSA-mrhx-c7xc-m3w5), que se corrigió en la 4.6.6. |
| nodemailer | 10.6.11 | Las versiones hasta la 10.1.3 tienen fallas de seguridad. La rama 11 recién salió y todavía no tiene uso suficiente. |
| multer | 2.5.0 | Subida del Excel. |
| SheetJS (xlsx) | 0.20.3 | Se instala desde el sitio de SheetJS: la versión publicada en npm quedó vieja y tiene fallas conocidas. |
| React | 18.3.1 | La rama 18 es la más probada en navegadores viejos. |
| React Router | 7.18.7 | La rama 6 tiene una falla de seguridad que sólo se corrigió en la 7 (7.18.3 o más nueva). |
| Vite | 7.3.8 | Compila para Chrome 109, Firefox 115 y Safari 15, y agrega sólo los polyfills que hacen falta. |
| TypeScript | 5.9.3 | Última de la rama 5. |
| Mailpit | 1.35 | Buzón de prueba. |
| Vitest | 4.1.12 | Pruebas de la API y de la web. La rama 5 es la última y todavía no tiene uso suficiente. |
| Testing Library | 16.3.3 (React), 14.6.15 (user-event) | Compatibles con React 18. |
| jest-dom | 6.10.0 | La 8 es una versión mayor recién salida. |
| jsdom | 28.1.0 | La 30 pide Node 22.22 o más nuevo; la 28 anda con el Node 22.12 que pide el proyecto. |
| Playwright | 1.65.2 | Corre en su imagen oficial de Docker, con Chromium, Firefox y WebKit. La 1.66 es la última. |

`npm audit` no encuentra fallas conocidas ni en la API, ni en la web, ni en las pruebas de punta a punta.

La API y la web fijan Vite en 7.3.8 con `overrides` en su package.json: Vitest acepta también Vite 8, y npm se trababa ("Cannot read properties of null (reading 'edgesOut')") tratando de resolverlo.

### Trabajar en el código

Hace falta Node 24.

```
cd backend && npm ci && npm run typecheck
cd frontend && npm ci && npm run build
```

Para la web con recarga en caliente: con los contenedores levantados, `cd frontend && npm run dev` abre http://localhost:5173 y usa la API del contenedor.

### Pruebas

Hay tres tipos. Todas usan un entorno aparte (`docker-compose.pruebas.yml`), con su propia base en memoria: no tocan los datos del local.

| Qué prueban | Dónde | Con qué | Cantidad |
|---|---|---|---|
| La API: cada ruta, regla y error, contra una base PostgreSQL de verdad, y las clases del dominio | `backend/pruebas/` | Vitest | 448 |
| La web: cada pantalla y componente, con la API simulada | `frontend/pruebas/` | Vitest, Testing Library y jsdom | 760 |
| La app entera, de punta a punta, en Chromium, Firefox y WebKit (el motor de Safari) | `e2e/pruebas/` | Playwright | 77 en cada navegador (231 en total) |

Las pruebas de la API y de la web exigen el 100% de cobertura en sentencias, ramas, funciones y líneas: si algo queda sin probar, fallan aunque todas pasen. El código que nunca se puede ejecutar se saca, en lugar de marcarlo para que la cobertura no lo cuente.

Para correr todo hace falta Docker Desktop abierto y Node 24. La primera vez, `npm ci` en `backend/` y en `frontend/`. Después, en la carpeta principal:

```
npm test
```

O por partes:

```
npm run pruebas:levantar    levanta el entorno de pruebas
npm run test:back           pruebas de la API, con cobertura
npm run test:front          pruebas de la web, con cobertura
npm run pruebas:reiniciar   vuelve a cargar los datos de ejemplo de la app de prueba
npm run test:e2e            pruebas de punta a punta (corren dentro de Docker: no hay que instalar navegadores)
npm run pruebas:bajar       baja el entorno y borra los datos de prueba
```

- La cobertura queda en `backend/cobertura/index.html` y `frontend/cobertura/index.html`.
- El informe de Playwright queda en `e2e/informe/` (`cd e2e && npm ci && npm run informe` lo abre), con capturas y trazas de lo que falló.
- Mientras se trabaja, `npm run test:mirar` en `backend/` o `frontend/` vuelve a correr las pruebas cada vez que se guarda un archivo.
- Conviene usar siempre los `npm run`, no `npx vitest`. En Windows, si la carpeta se abre como `c:\...` (con minúscula, como suele hacer la terminal de VS Code), Vitest no corre ninguna prueba o mide 0% de cobertura. Los `npm run` lo arrancan con `pruebas/correr-vitest.mjs`, que lo evita.
- Las pruebas de punta a punta piden enlaces por mail, y la app frena a la computadora que pide más de 20 en 15 minutos: si corrés `npm run test:e2e` más de dos veces seguidas, antes hacé `npm run pruebas:reiniciar`.
- Las pruebas de punta a punta dejan sus datos en la app de prueba. `npm run pruebas:reiniciar` la vuelve a los datos de ejemplo; `npm test` lo hace solo antes de correrlas.

## Reglas del negocio que conviene saber

- **Cuentas.** Para entrar hay que confirmar el mail con el enlace que llega al registrarse. Si no llegó o venció, al intentar entrar aparece un botón para mandarlo de nuevo. Después, un administrador asigna el rol.
- **Seguridad del acceso.** 10 intentos fallidos desde una computadora frenan esa computadora 15 minutos, y 20 con una misma cuenta, desde cualquier computadora, frenan la cuenta 15 minutos. Eso queda en el Registro de Cambios, y crear una contraseña nueva con el enlace del mail la libera. Desde una computadora se pueden pedir hasta 20 enlaces por mail cada 15 minutos, y a un mismo mail le llegan hasta 3. Para recuperar la contraseña sirve sólo el último enlace, y cuando la contraseña cambia llega un mail de aviso. Una contraseña tiene entre 8 y 72 caracteres, y no puede ser igual al mail ni de las más usadas. Los frenos se guardan en la memoria de la API: si se reinicia, empiezan de cero.
- **Stock.** Un producto descuenta su propio stock. Una copia de llave descuenta de la llave virgen que gasta ("Descuenta de otro artículo"). Un servicio no descuenta nada. El stock puede quedar negativo: se vende igual y figura en faltantes.
- **Ítems no cargados.** Lo que se vende sin estar en el catálogo queda para que un administrador lo regularice: vincularlo a un artículo, crear el artículo o marcarlo como algo único. Eso no cambia lo que se cobró.
- **Anular una venta** devuelve el stock y descuenta los pagos de ese día.
- **Trabajos.** Los productos que usa un trabajo se descuentan del stock cuando se entrega. Si se cancela un trabajo con seña, la devolución queda registrada.
- **Órdenes de compra.** La cantidad sugerida repone hasta el doble del mínimo, descontando lo que ya está pedido. Lo que llega suma al stock.
- **Lista de precios.** Al importar el Excel, el precio se recalcula con la ganancia de cada artículo o, si no tiene, con la del proveedor. La app recuerda las columnas de cada proveedor. Se puede deshacer la última importación.
- **Reportes.** "Ventas" incluye lo cobrado en trabajos. La ganancia no cuenta lo vendido sin costo cargado.
