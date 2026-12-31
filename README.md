# HidroTaller ERP — Servicios Hidráulicos y Mecánica (MVP)

ERP / CRM web *mobile-first* para talleres de servicios hidráulicos y mecánica en República Dominicana:
clientes, flota (Altec, Terex, Socage, montacargas…), mantenimiento preventivo por **horas y kilometraje**,
órdenes de trabajo con fotos e **informe técnico PDF**, facturación fiscal **NCF (DGII)** con ITBIS 18 %,
cuentas por cobrar con **recordatorios por WhatsApp**, inventario y **reporte 607 en Excel**.

**Stack:** React 18 · Vite · TypeScript · Tailwind CSS · Lucide · React Router · Supabase (Postgres, Auth, Storage, Realtime) · jsPDF + jspdf-autotable · SheetJS (xlsx).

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

> Si las variables `VITE_SUPABASE_*` no están definidas, la app funciona solo en Modo Demo.
> Cuando existen, aparece además el inicio de sesión.

---

## 2. Supabase (base de datos real)

El proyecto usa **Supabase**: Postgres, Auth, Storage y tiempo real. Proyecto actual: `hidrotaller-erp` (us-east-1).

- `supabase/migrations/` → tablas, permisos por rol (RLS), transacciones, bucket privado `fotos`.
- `supabase/functions/create-user/` → crea usuarios con rol; solo responde a un administrador.

Variables (`.env.local`, ver `.env.example`):

```env
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

La clave publicable puede estar en el navegador: los permisos los aplica la base de datos.
**Nunca** use la *secret key* / `service_role` en la app.

### Primer administrador
1. Supabase → **Authentication → Users → Add user → Create new user**, marque **Auto Confirm User**.
2. **SQL Editor** (con su correo):

   ```sql
   update public.profiles set role = 'admin' where email = 'correo@empresa.do';
   ```

Los demás usuarios se crean en la app: **Configuración → Usuarios y roles**. Quien se registre por otra vía queda
como `pending` y no ve ningún dato hasta que un administrador le asigne rol.

### Demo para Ventas
En el login, el botón pequeño **Demo Ventas** pide credenciales de un usuario con rol **Ventas (solo demo)**, que se
crea en Configuración → Usuarios y roles. Ese usuario trabaja con datos de ejemplo guardados en su navegador y la base
de datos no le permite ver ni cambiar nada real.

### Crear otro proyecto desde cero
Ejecute el SQL de `supabase/migrations/` en el SQL Editor y despliegue la función `create-user`.

### Asignar roles
**Configuración → Usuarios y roles** (solo admin). "Sin acceso" bloquea a un usuario sin borrarlo.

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
4. **Settings → Environment variables** (Production y Preview): agregue las dos variables `VITE_SUPABASE_*`
   y `NODE_VERSION=20`. Las variables `VITE_*` se incrustan en tiempo de compilación: tras cambiarlas, haga
   **Retry deployment**.
5. `public/_redirects` (`/* /index.html 200`) evita errores 404 al recargar rutas como `/facturas/123`.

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
  context/           AuthContext (Supabase / Demo), DataContext (tiempo real), Toasts
  data/seed.ts       Datos de prueba (fechas relativas a hoy)
  pages/             Un archivo por pantalla
  services/
    supabase.ts         Cliente y mensajes de error
    backend.ts          Interfaz común del motor de datos (incluye transacciones)
    supabaseBackend.ts  Postgres + Storage + tiempo real
    demoBackend.ts      localStorage (Modo Demo)
    operations.ts       Lógica de negocio (stock, NCF, pagos, lecturas)
  types/             Modelos: Client → Equipment → WorkOrder → Invoice / NcfSequence, InventoryItem
  utils/             pdfGenerator, excel, whatsapp, maintenance, invoice, format, image
supabase/migrations · supabase/functions/create-user · public/_redirects
```

### Modelo de datos

En la base los nombres van en `snake_case` (`workOrders` → `work_orders`, `users` → `profiles`).

| Colección | Relación / campos clave |
|---|---|
| `users/{uid}` | `email, displayName, role` |
| `clients` | `name, rncOrCedula, phone, email, address, creditDays, ncfTypeDefault` |
| `equipment` | `clientId → clients`, `brand, model, year, plateOrSerial, currentKm, currentHours, maintenanceRules[], readingHistory[]` |
| `workOrders` | `clientId, equipmentId`, `orderNumber, status, recordedKm/Hours, findings, urgencyLevel, partsUsed[] (inventoryId), photos[] (rutas en Storage), invoiceId` |
| `ncfSequences` | `type, prefix, startNumber, endNumber, currentNumber, expirationDate, active` |
| `invoices` | `clientId, sequenceId, workOrderIds[]`, `ncf, items[], subtotal, itbis, total, amountPaid, balance, payments[], status` |
| `inventory` | `sku, name, category, compatibleBrands[], stock, minStock, cost, price` |
| `settings/company` | datos fiscales, logo (dataURL), tasa ITBIS |
| `counters/workOrders` | consecutivo de órdenes |

---

## 6. Notas de la fase de prueba

- Plan gratis de Supabase: el proyecto se pausa tras un período sin uso y no incluye respaldos automáticos.
  Para uso real con clientes conviene el plan Pro.
- El reporte 607 sigue la estructura de columnas de la herramienta de la DGII; valide con su contador y
  con la versión vigente de la herramienta antes de enviarlo.
- El Modo Demo guarda fotos comprimidas en `localStorage` (≈5 MB). Si se llena, resetee los datos demo.
