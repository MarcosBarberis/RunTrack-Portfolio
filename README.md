<div align="center">

<img src="RunTrack.Front/runtrack-frontend/public/media/brand/logo.png" alt="AF Running" width="300" />

# RunTrack

### Plataforma de gestión para grupos de running

Planificación de entrenamientos, asistencia, cuotas, documentación médica y métricas de rendimiento en un solo lugar.
Desarrollada a medida y en producción para el grupo de entrenamiento **AF Running**.

[![CI](https://github.com/MarcosBarberis/RunTrack-Portfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/MarcosBarberis/RunTrack-Portfolio/actions/workflows/ci.yml)
![.NET 8](https://img.shields.io/badge/.NET-8-512BD4?logo=dotnet&logoColor=white)
![C#](https://img.shields.io/badge/C%23-12-239120?logo=csharp&logoColor=white)
![React 18](https://img.shields.io/badge/React-18-087EA4?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white)
![SQL Server](https://img.shields.io/badge/SQL%20Server-EF%20Core%208-CC2927?logo=microsoftsqlserver&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT-000000?logo=jsonwebtokens&logoColor=white)

**[▶ Probar la demo](https://marcosbarberis.github.io/RunTrack-Portfolio/)** ·
[Capturas](#capturas) ·
[Arquitectura](#arquitectura) ·
[Decisiones técnicas](#desafíos-y-decisiones-técnicas) ·
[Correr en local](#correr-en-local)

<img src="docs/screenshots/coach-dashboard.webp" alt="Panel de rendimiento del coach" width="900" />

</div>

---

## Qué resuelve

La coach de AF Running entrena a decenas de corredores y necesita saber, cada semana, quién vino, quién está al día con la cuota, a quién se le vence el apto médico y cómo evoluciona el grupo. RunTrack reúne todo eso en un panel y le da a cada runner su propio espacio para ver el plan y cargar sus resultados.

- **Para el coach:** alta y baja de corredores, categorías, planificación de entrenamientos, control de asistencia, registro de pagos, seguimiento de deslinde y EMMAC, reportes filtrables, comunicados por correo y una campanita con los mensajes que dejan los runners.
- **Para el runner:** ingreso con Google, plan según su categoría, registro de asistencia y resultados (distancia, tiempo, esfuerzo, molestias), entrenamientos libres, estado de su cuota y racha semanal.
- **Reglas automáticas:** la cuota pasa de *al día* a *por vencer* y *vencida*, y al día siguiente del vencimiento el plan se bloquea solo. El EMMAC vence en el próximo cumpleaños y avisa 30 días antes. La racha suma una semana cuando el runner carga al menos 2 de cada 3 entrenamientos.

> **Demo:** la versión publicada corre 100 % en el navegador con datos ficticios. El botón de Google está simulado: entrá como coach (o con `coach` / `demo1234`) o como runner. Para probar el primer ingreso de un runner que todavía no vinculó Google, usá el DNI `28555444`.

## Capturas

Capturas del sistema en producción. Los DNI, el nombre de la coach y las fotos del grupo están desenfocados.

| Panel de rendimiento | Sesiones, RPE y comentarios |
|---|---|
| <img src="docs/screenshots/coach-dashboard.webp" alt="Dashboard con KPIs y gráficos semanales" /> | <img src="docs/screenshots/coach-dashboard-rpe.webp" alt="Sesiones y RPE por semana" /> |
| **Cuotas** y bloqueo automático | **Documentación** (deslinde y EMMAC) |
| <img src="docs/screenshots/coach-billing.webp" alt="Estado de cuotas por runner" /> | <img src="docs/screenshots/coach-documents.webp" alt="Control de documentación" /> |
| **Corredores** con alerta de cumpleaños | **Planificación** de entrenamientos |
| <img src="docs/screenshots/coach-runners.webp" alt="Listado de corredores" /> | <img src="docs/screenshots/coach-training-events.webp" alt="Planificación de entrenamientos" /> |
| **Asistencia** con exportación a CSV | **Entrenamientos** registrados por los runners |
| <img src="docs/screenshots/coach-attendance.webp" alt="Reporte de asistencia" /> | <img src="docs/screenshots/coach-workouts.webp" alt="Seguimiento de entrenamientos" /> |

<table>
  <tr>
    <th>Plan del runner</th>
    <th>Rachas</th>
    <th>Carga de un entrenamiento</th>
    <th>Entrenamiento libre</th>
  </tr>
  <tr>
    <td width="25%"><img src="docs/screenshots/runner-plan.webp" alt="Plan del runner con estado de cuota" /></td>
    <td width="25%"><img src="docs/screenshots/runner-streak.webp" alt="Racha actual y mejor racha" /></td>
    <td width="25%"><img src="docs/screenshots/runner-event.webp" alt="Registro de asistencia y resultados" /></td>
    <td width="25%"><img src="docs/screenshots/runner-free-workout.webp" alt="Carga de un entrenamiento libre" /></td>
  </tr>
</table>

| Landing del grupo | Top 5 de rachas | Categorías |
|---|---|---|
| <img src="docs/screenshots/home.webp" alt="Página de inicio" /> | <img src="docs/screenshots/coach-top-streaks.webp" alt="Ranking de rachas históricas" /> | <img src="docs/screenshots/coach-categories.webp" alt="ABM de categorías" /> |

## Funcionalidades

<details open>
<summary><b>Rol Coach</b></summary>

| Módulo | Qué permite |
|---|---|
| Panel | KPIs (sesiones, km, ritmo, RPE, tasa de dolor) con comparación contra el período anterior, períodos rápidos y gráficos, filtrables por runner y categoría |
| Corredores | Alta, edición, baja lógica o eliminación segura, categoría, objetivo, ranking de rachas, cumpleaños del mes y estado de las cuentas |
| Entrenamientos | Planificación con fecha, hora, lugar, categoría y notas; cancelación sin borrar historial |
| Asistencia | Resumen de lo cargado por entrenamiento, por runner y por día de la semana (con el grupo o por su cuenta) |
| Cuotas | Registro de pagos (1 a 12 meses), estado automático y bloqueo del plan |
| Documentos | Deslinde (sin vencimiento) y EMMAC (vence en el cumpleaños) con alertas |
| Comunicados | Correos con formato a todos, a una categoría, a quienes deben la cuota o documentación, o a runners elegidos; historial de envíos |
| Campanita | Mensajes y molestias que los runners dejan al cargar un entrenamiento |
| Reportes | Listas paginadas y exportación a CSV de entrenamientos y asistencia |

</details>

<details>
<summary><b>Rol Runner</b></summary>

- Ingreso con Google; la primera vez vincula su cuenta con el DNI.
- Plan de entrenamientos de su categoría: próximos días, pendientes de carga y anteriores con filtros.
- Registro de asistencia y resultados: distancia, tiempo, RPE de 1 a 5, molestias y notas.
- Entrenamientos libres fuera del plan.
- Estado de la cuota y de la documentación, con avisos antes del vencimiento.
- Racha semanal con protector mensual, hitos y detalle de la semana en curso.
- Fecha de nacimiento y aceptación de términos en el primer ingreso.

</details>

<details>
<summary><b>Reglas de negocio</b></summary>

**Entrenamientos**
- No se cargan entrenamientos futuros.
- La carga se habilita hasta 2 días después del evento.
- Un solo registro por runner y entrenamiento.

**Membresía**
- Ciclo de 30 días desde el último pago.
- *Por vencer* desde 5 días antes del vencimiento.
- Sin período de gracia: al día siguiente del vencimiento el plan se bloquea automáticamente (configurable con `Membership:GraceDays`).

**Documentación**
- Deslinde obligatorio, sin vencimiento.
- EMMAC vigente hasta el próximo cumpleaños, con alerta 30 días antes.

**Runners**
- DNI único. Solo los runners activos pueden ingresar; un runner dado de baja pierde el acceso aunque tenga una sesión abierta.

</details>

## Arquitectura

```mermaid
flowchart LR
    subgraph Usuarios
        C([Coach])
        R([Runner])
    end

    subgraph Front["Frontend · React + TypeScript + Vite"]
        UI[Páginas por rol]
        RQ[TanStack Query]
        AC[ApiClient]
    end

    subgraph Api["API · ASP.NET Core 8"]
        AU[JWT + políticas por rol]
        CT[Controllers]
        PO[Services / Policies<br/>reglas de negocio]
        EF[EF Core DbContext]
    end

    DB[(SQL Server)]

    C --> UI
    R --> UI
    UI --> RQ --> AC
    AC -- "REST · Bearer token" --> AU --> CT --> PO --> EF --> DB
```

**Backend:** API REST en capas (controllers, servicios con las reglas de negocio, `DbContext` y entidades de dominio). Las reglas que se repiten, como la ventana de carga de entrenamientos, viven en una política inyectable (`IRunnerActionsPolicy`) para que todos los endpoints las apliquen igual.

**Frontend:** SPA en React con rutas protegidas por rol, estado de servidor con TanStack Query, gráficos con Recharts y estilos con Tailwind.

### Modelo de datos

```mermaid
erDiagram
    CATEGORY ||--o{ RUNNER : agrupa
    CATEGORY ||--o{ TRAINING_EVENT : "dirigido a"
    RUNNER ||--o{ ATTENDANCE : registra
    TRAINING_EVENT ||--o{ ATTENDANCE : tiene
    RUNNER ||--o{ WORKOUT_LOG : carga
    TRAINING_EVENT ||--o{ WORKOUT_LOG : origina
    RUNNER ||--o{ NOTIFICATION : recibe

    RUNNER {
        int Id
        string FullName
        string Dni "único"
        date BirthDate
        date LastPaymentDate
        date WaiverDeliveredAt
        date EmacDeliveredAt
        int CurrentStreak
        int BestStreak
    }
    TRAINING_EVENT {
        int Id
        date Date
        time Time
        string Title
        string Location
        bool IsActive
    }
    ATTENDANCE {
        int Id
        int Status "único por evento y runner"
    }
    WORKOUT_LOG {
        int Id
        decimal DistanceKm
        int DurationMin
        int Rpe
        bool HadPain
    }
```

## Desafíos y decisiones técnicas

**Bloqueo automático por cuota.** El estado de la membresía no se guarda: se calcula en cada consulta a partir de la fecha del último pago, el ciclo y los días de gracia. Así nunca queda desincronizado y no hace falta un proceso nocturno que lo actualice.

**Vigencia del EMMAC atada al cumpleaños.** El apto médico vence en el próximo cumpleaños del runner, no a los 365 días. La fecha se deriva de la entrega y la fecha de nacimiento, y por eso el sistema pide la fecha de nacimiento en el primer ingreso.

**Racha por semanas.** `WeeklyStreak` calcula la racha desde el historial, sin guardar estado aparte: una semana se cumple con al menos 2 de cada 3 entrenamientos oficiales (`ceil(2N/3)`), así todas las categorías suman igual. Se respeta el plazo de carga de 2 días y hay un protector por mes que evita cortar la racha por una semana floja. El coach ve un ranking con el porcentaje de asistencia de las últimas 8 semanas.

**Autenticación con Google, JWT y autorización por rol.** Coach y runners entran con Google (el coach también con usuario y contraseña, hash BCrypt). La primera vez, el runner ingresa su DNI y recibe un token que solo sirve para vincular su cuenta de Google; después entra siempre con Google. Todos reciben un token firmado. El token del runner lleva su `runner_id`, de modo que los endpoints de "mis datos" nunca confían en un parámetro del cliente. Además:
- Toda la API exige autenticación por defecto (*fallback policy*); lo público se marca explícitamente.
- Los endpoints del coach usan la política `CoachOnly`.
- Cada request de un runner verifica que siga activo.
- El login tiene *rate limiting* por IP para frenar intentos de fuerza bruta.
- Los secretos (clave JWT, hash del coach, conexión) vienen de variables de entorno; la API no arranca si la clave JWT falta o es débil.

**Comunicados por correo.** El coach escribe un mensaje con formato y vista previa y lo envía a todos, a una categoría, a quienes deben la cuota o tienen documentación pendiente, o a runners elegidos. El envío se procesa en segundo plano y queda un historial con el estado de cada destinatario.

**Eliminar sin perder historial.** Solo se borra definitivamente lo que no tiene datos asociados (`DeleteGuard`); si un corredor o un entrenamiento ya tiene cargas, la API explica por qué y sugiere desactivarlo.

**Pruebas automatizadas.** La CI corre pruebas de integración de la API (xUnit + `WebApplicationFactory`) sobre reglas de cuotas, rachas, cuentas, reportes y separación de roles; valida las migraciones contra SQL Server y recorre la app en un navegador real con Playwright.

**Demo sin backend.** Para mostrar el proyecto sin exponer datos de los corredores, el frontend tiene un modo demo (`VITE_DEMO_MODE=true`) que reemplaza las llamadas HTTP por una API simulada en el navegador ([`src/demo/mockApi.ts`](RunTrack.Front/runtrack-frontend/src/demo/mockApi.ts)). Replica las reglas de negocio principales sobre datos ficticios y se publica automáticamente en GitHub Pages en cada push.

## Correr en local

### Requisitos

- .NET 8 SDK
- SQL Server (o SQL Server Express)
- Node.js 20+

### API

```bash
cd RunTrack.Api
cp appsettings.Development.example.json appsettings.Development.json   # editá la conexión si hace falta
dotnet ef database update
dotnet run
```

Swagger queda disponible en `http://localhost:5053/swagger`. Con la configuración de ejemplo, el coach entra con `coach` / `demo1234`.

En producción, la configuración va en variables de entorno:

| Variable | Descripción |
|---|---|
| `ConnectionStrings__DefaultConnection` | Cadena de conexión a SQL Server |
| `Jwt__SecretKey` | Clave de firma, mínimo 32 caracteres |
| `CoachAuth__Username` | Usuario del coach |
| `CoachAuth__PasswordHash` | Hash BCrypt de la contraseña del coach |
| `Cors__AllowedOrigins__0` | URL del frontend |
| `Accounts__GoogleClientId` | ID de cliente OAuth de Google (vacío = sin Google) |
| `Email__FromAddress`, `Email__Smtp__*` | Envío de códigos y comunicados por correo |

### Frontend

```bash
cd RunTrack.Front/runtrack-frontend
cp .env.example .env
npm install
npm run dev
```

Para usarlo sin backend, poné `VITE_DEMO_MODE=true` en `.env`.

## Estructura del repositorio

```text
RunTrack.Api/                 API ASP.NET Core 8
├── Auth/                     Opciones de login, claims y rate limiting
├── Controllers/              Endpoints REST por módulo
├── Services/                 JWT, cuentas, correos, rachas y reglas de negocio
├── Domain/Entities/          Entidades de dominio
├── Data/                     DbContext y configuración de EF Core
└── Migrations/               Migraciones de base de datos
RunTrack.Front/runtrack-frontend/
├── src/pages/                Pantallas del coach y del runner
├── src/components/           Layout, guards de ruta y modales
├── src/services/api.ts       Cliente HTTP y sesión
└── src/demo/                 API simulada para la demo
tests/RunTrack.Api.Tests/     Pruebas de integración de la API (xUnit)
e2e/                          Prueba de punta a punta con Playwright
database/                     Script SQL del esquema y migraciones manuales
docs/screenshots/             Capturas del sistema (datos sensibles desenfocados)
tools/                        Generador de la galería y los videos ficticios de la landing
.github/workflows/            CI y publicación de la demo
```

## Autor

**Marcos Barberis** · Analista en Sistemas

Diseñé y desarrollé RunTrack de punta a punta: relevamiento con el cliente, modelo de datos, API, frontend y despliegue.

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Marcos%20Barberis-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/marcos-david-barberis-valle-437462307/)
[![Email](https://img.shields.io/badge/Email-mlvb2105%40gmail.com-EA4335?logo=gmail&logoColor=white)](mailto:mlvb2105@gmail.com)

---

<sub>Este repositorio es la versión de portfolio de un sistema en producción. El código es público con fines de demostración. La marca y el logo de AF Running pertenecen a su titular y se muestran con su autorización. Los datos de la demo son ficticios y en las capturas se desenfocaron los datos personales. Todos los derechos reservados.</sub>
