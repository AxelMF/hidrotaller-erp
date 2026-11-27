# HidroTaller ERP — Servicios Hidráulicos y Mecánica (MVP)

ERP / CRM web *mobile-first* para talleres de servicios hidráulicos y mecánica en República Dominicana:
clientes, flota (Altec, Terex, Socage, montacargas…), mantenimiento preventivo por **horas y kilometraje**,
órdenes de trabajo con fotos e **informe técnico PDF**, facturación fiscal **NCF (DGII)** con ITBIS 18 %,
cuentas por cobrar con **recordatorios por WhatsApp**, inventario y **reporte 607 en Excel**.

**Stack:** React 18 · Vite · TypeScript · Tailwind CSS · Lucide · React Router · Firebase (Auth, Firestore, Storage) · jsPDF + jspdf-autotable · SheetJS (xlsx).

---

## 1. Probar en 1 minuto (Modo Demo)

```bash
npm install
npm run dev
```

Abra http://localhost:5173 y pulse uno de los tres roles en **"Modo Demo / Vista Previa Local"**.
Se cargan datos de prueba automáticamente (6 clientes, 10 equipos, 11 órdenes, 8 facturas, 4 secuencias NCF, 19 artículos).
Todo se guarda en `localStorage` del navegador. Puede cambiar de rol en el menú lateral (**"Ver como"**) y
resetear los datos desde la pantalla de inicio o en **Configuración → Datos de prueba**.

> Si las variables `VITE_FIREBASE_*` no están definidas, la app funciona solo en Modo Demo.
> Cuando existen, aparece además el inicio de sesión con Firebase.

---

## 2. Conectar Firebase

1. Cree un proyecto en <https://console.firebase.google.com>.
2. **Authentication → Método de acceso →** habilite **Correo electrónico/contraseña**.
3. **Firestore Database →** Crear base de datos (modo producción, región `us-east1` o la más cercana).
4. **Storage →** Comenzar (plan Blaze requerido para buckets nuevos; el uso de prueba entra en la cuota gratuita).
5. **Configuración del proyecto → Tus apps → Web (`</>`)**: registre la app y copie el objeto `firebaseConfig`.
6. Copie `.env.example` a `.env.local` y complete:

   ```env
   VITE_FIREBASE_API_KEY=AIza...
   VITE_FIREBASE_AUTH_DOMAIN=su-proyecto.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=su-proyecto
   VITE_FIREBASE_STORAGE_BUCKET=su-proyecto.firebasestorage.app
   VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
   VITE_FIREBASE_APP_ID=1:123456789:web:abc123
   ```

7. Publique las reglas (desde la consola copiando el contenido, o con la CLI):

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add          # seleccione su proyecto
   firebase deploy --only firestore:rules,storage
   ```

   - `firestore.rules` → permisos por rol (`admin`, `operations`, `accounting`).
   - `storage.rules` → fotos de órdenes (`workOrders/{id}/…`) y logo (`company/…`), máx. 5 MB, solo imágenes.

8. **CORS de Storage** (necesario para incrustar las fotos en el PDF del informe técnico).
   Edite `storage-cors.json` con su dominio de Cloudflare Pages y ejecute (Google Cloud SDK):

   ```bash
   gsutil cors set storage-cors.json gs://su-proyecto.firebasestorage.app
   ```

   Si no se configura, el PDF se genera igual pero omite las fotos.

9. `npm run dev` → **Crear usuario** (elija rol) → entre. Si el usuario se creó desde la consola de Firebase
   y no tiene perfil, en su primer ingreso se crea como **admin** (fase de prueba).
10. Como admin, en el **Inicio** (base vacía) o en **Configuración → Datos de prueba**, pulse
    **"Cargar / Resetear datos de prueba en Firestore"**: crea las colecciones `clients`, `equipment`,
    `workOrders`, `ncfSequences`, `invoices`, `inventory`, `settings`, `counters` (y su perfil en `users`).

### Asignar roles
**Configuración → Usuarios y roles** (solo admin). Los otros usuarios se registran desde la pantalla de inicio
o se crean en *Authentication* y se les asigna el rol aquí.

| Rol | Acceso |
|---|---|
| `admin` — Dueño / Técnico principal | Todo, incluida configuración, usuarios y datos de prueba |
| `operations` — Operaciones / Administración | Clientes, equipos, mantenimiento, órdenes, facturas, cobros, inventario, reportes |
| `accounting` — Contabilidad | Clientes, facturación NCF, secuencias, cobros/pagos, anulaciones, reportes 607, datos de empresa |

---

## 3. Publicar en GitHub + Cloudflare Pages

1. Cree un repositorio y suba **el contenido de esta carpeta** (raíz del repo = donde está `package.json`):

   ```bash
   git init && git add . && git commit -m "HidroTaller ERP MVP"
   git branch -M main
   git remote add origin https://github.com/<usuario>/hidrotaller-erp.git
   git push -u origin main
   ```

2. Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git** → elija el repo.
3. Configuración de compilación:
   - **Framework preset:** Vite (o *None*)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `/` (o la subcarpeta si el repo contiene más proyectos)
4. **Settings → Environment variables** (Production y Preview): agregue las seis variables `VITE_FIREBASE_*`
   y `NODE_VERSION=20`. Las variables `VITE_*` se incrustan en tiempo de compilación: tras cambiarlas, haga
   **Retry deployment**.
5. Firebase Console → **Authentication → Configuración → Dominios autorizados**: agregue
   `su-proyecto.pages.dev` (y su dominio personalizado).
6. `public/_redirects` (`/* /index.html 200`) evita errores 404 al recargar rutas como `/facturas/123`.

Cada `git push` a `main` vuelve a desplegar automáticamente.

---

## 4. Funcionalidades

- **Dashboard:** por cobrar, vencidas / vencen hoy, equipos con mantenimiento vencido/próximo, trabajos en curso vs. completados en la semana, stock bajo, alertas NCF y accesos rápidos (Nuevo Trabajo, Nueva Factura, Actualizar Horas/Km, Buscar Cliente).
- **Clientes:** RNC/cédula, WhatsApp, correo, días de crédito, NCF por defecto; estado de cuenta (facturado, pagado, saldo, vencido), equipos, historial de trabajos y facturas; exportar estado de cuenta a Excel.
- **Flota:** medición dual independiente **Km** (motor) y **Horas** (hidráulico/PTO), historial de lecturas con fecha, fuente (WhatsApp, teléfono, visita, orden) y quién registró; reglas configurables por equipo (plantillas: 1er chequeo hidráulico 250 h, filtros de retorno cada 500 h, motor cada 5,000/10,000 km, montacargas por horas).
- **Mantenimiento:** semáforo Verde/Amarillo/Rojo, lecturas desactualizadas (+14 días), botón **Pedir lectura por WhatsApp**, actualización rápida y "Agendar servicio" (crea la orden con la regla marcada).
- **Órdenes de trabajo:** varias por cliente en la misma semana (aviso automático), lectura Km/Horas al servicio, descripción, hallazgos con urgencia (Baja/Media/Crítica), recomendaciones, repuestos con **descuento automático de inventario** (también al editar o eliminar), mano de obra, fotos desde la cámara (antes/durante/después/pieza dañada) y **Informe Técnico PDF** con logo, datos, hallazgos, repuestos, plan preventivo, galería y firmas.
- **Facturación DGII:** secuencias B01/B02/B14/B15 con alertas por agotamiento (≤10 % o ≤10) y vencimiento (≤30 días); emisión desde una o varias órdenes y/o artículos de mostrador; NCF asignado automáticamente dentro de una **transacción** (sin duplicados); ITBIS 18 % por renglón; vencimiento según crédito; pagos parciales/totales; anulación (libera órdenes, conserva NCF para el 608); **PDF de factura**.
- **Cobros:** saldos por cliente ordenados por atraso, **recordatorio WhatsApp** (`wa.me`) y correo con detalle de facturas y montos, Excel de antigüedad de saldos (corriente, 1-30, 31-60, 61-90, +90).
- **Inventario:** SKU, categoría, marcas compatibles, stock/mínimo, costo/precio, margen, entradas/salidas, alerta de reposición, Excel.
- **Reportes:** **607 DGII** (columnas de la herramienta de envío, formas de pago, resumen y anulados), facturas del mes, cuentas por cobrar e inventario.

---

## 5. Estructura

```
src/
  components/        Layout (sidebar + barra inferior), UI base, formularios y modales
  config/            Navegación y permisos por rol
  context/           AuthContext (Firebase / Demo), DataContext (tiempo real), Toasts
  data/seed.ts       Datos de prueba (fechas relativas a hoy)
  pages/             Un archivo por pantalla
  services/
    firebase.ts         Inicialización con variables VITE_FIREBASE_*
    backend.ts          Interfaz común del motor de datos (incluye transacciones)
    firebaseBackend.ts  Firestore + Storage
    demoBackend.ts      localStorage (Modo Demo)
    operations.ts       Lógica de negocio (stock, NCF, pagos, lecturas)
  types/             Modelos: Client → Equipment → WorkOrder → Invoice / NcfSequence, InventoryItem
  utils/             pdfGenerator, excel, whatsapp, maintenance, invoice, format, image
firestore.rules · storage.rules · storage-cors.json · firebase.json · public/_redirects
```

### Modelo de datos (Firestore)

| Colección | Relación / campos clave |
|---|---|
| `users/{uid}` | `email, displayName, role` |
| `clients` | `name, rncOrCedula, phone, email, address, creditDays, ncfTypeDefault` |
| `equipment` | `clientId → clients`, `brand, model, year, plateOrSerial, currentKm, currentHours, maintenanceRules[], readingHistory[]` |
| `workOrders` | `clientId, equipmentId`, `orderNumber, status, recordedKm/Hours, findings, urgencyLevel, partsUsed[] (inventoryId), photos[] (URLs Storage), invoiceId` |
| `ncfSequences` | `type, prefix, startNumber, endNumber, currentNumber, expirationDate, active` |
| `invoices` | `clientId, sequenceId, workOrderIds[]`, `ncf, items[], subtotal, itbis, total, amountPaid, balance, payments[], status` |
| `inventory` | `sku, name, category, compatibleBrands[], stock, minStock, cost, price` |
| `settings/company` | datos fiscales, logo (dataURL para PDF + URL Storage), tasa ITBIS |
| `counters/workOrders` | consecutivo de órdenes |

---

## 6. Notas de la fase de prueba

- Las reglas permiten que un usuario nuevo elija su rol al registrarse. Antes de producción, restrinja el
  `create` de `users/{uid}` a un rol básico y deje la asignación de roles solo al admin.
- El reporte 607 sigue la estructura de columnas de la herramienta de la DGII; valide con su contador y
  con la versión vigente de la herramienta antes de enviarlo.
- El Modo Demo guarda fotos comprimidas en `localStorage` (≈5 MB). Si se llena, resetee los datos demo.
