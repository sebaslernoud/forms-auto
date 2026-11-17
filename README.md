# Novedades RR.HH.

Aplicación web que convierte un PDF escaneado con formularios de novedades de personal completados a mano en un **Excel de carga masiva** para GMS RRHH, con dos hojas:

- **"Novedades a cargar"**: filas listas para importar en el sistema de liquidación.
- **"Revisar - no subir"**: filas con dudas o con datos que no tienen sentido, con el motivo explicado.

**Principio rector:** *la IA lee e interpreta; el código verifica y calcula.* Gemini transcribe cada página y deduce el código de novedad. El código de la aplicación confirma ese código contra las reglas de cada tipo de formulario, calcula cantidades y fechas, y manda a "Revisar" todo lo dudoso.

> ✅ **Estado:** en producción en **Google Cloud Run**, con la **API de Gemini en plan pago**. Este README está escrito para quien mantiene el sistema. El uso diario de RR.HH. está en el manual de uso (`docs/manual-de-uso.md`).

---

## Índice

1. [Ficha del sistema](#1-ficha-del-sistema)
2. [Cómo funciona](#2-cómo-funciona)
3. [Operar el servicio publicado](#3-operar-el-servicio-publicado)
4. [Desarrollo local](#4-desarrollo-local)
5. [Variables de entorno](#5-variables-de-entorno)
6. [Gemini en plan pago](#6-gemini-en-plan-pago)
7. [Seguridad y datos personales](#7-seguridad-y-datos-personales)
8. [Costos](#8-costos)
9. [Mantenimiento](#9-mantenimiento)
10. [Cómo agregar reglas a un tipo de formulario](#10-cómo-agregar-reglas-a-un-tipo-de-formulario)
11. [Historial de decisiones](#11-historial-de-decisiones)
12. [Anexo: instalación desde cero](#anexo-instalación-desde-cero)

---

## 1. Ficha del sistema

| Dato | Valor |
|---|---|
| Página | https://novedades-rrhh-p4vimsxn2a-rj.a.run.app |
| Proyecto de Google Cloud | `novedades-rrhh-sc` |
| Región | `southamerica-east1` (São Paulo) |
| Servicio de Cloud Run | `novedades-rrhh` |
| Cuenta de servicio | `novedades-app@novedades-rrhh-sc.iam.gserviceaccount.com` |
| Clave de Gemini | Secreto `gemini-api-key` en Secret Manager (plan pago) |
| Modelo | `gemini-3.5-flash-lite` (variable `GEMINI_MODEL`) |
| Acceso | Código de acceso compartido (variable `ACCESS_CODE`, no se escribe acá) |
| Repositorio | `sebaslernoud/forms-auto` (privado), rama `main` |
| Historial de decisiones | [DECISIONES.md](DECISIONES.md) |

Otros documentos, en `docs/`. Esa carpeta está en `.gitignore`: **no se sube a GitHub**, vive solo en la PC de quien mantiene el sistema.

- `manual-de-uso.md`: guía para RR.HH.
- `proyecto-novedades-rrhh.md`: descripción funcional del proyecto.
- `publicacion/`: opciones de publicación evaluadas (servidor interno, Cloudflare Access, IP fija).
- `Especificacion-Tecnica-Formularios-Digitales-RRHH.docx` y `Campos-por-formulario.xlsx`: especificación para digitalizar los formularios.

---

## 2. Cómo funciona

```text
[Navegador]                         [Cloud Run: Express]                         [Gemini]
    │  POST /api/procesar (multipart, PDF)     │                                     │
    │ ───────────────────────────────────────▶ │ 1. Validar tamaño/tipo/código acceso│
    │                                          │ 2. pdf-lib: contar y separar páginas│
    │ ◀─ {"tipo":"inicio","paginas":40}        │    (prefiltro de dorsos en blanco)  │
    │                                          │ 3. Por página (concurrencia + RPM): │
    │                                          │    generateContent(PDF 1 pág) ─────▶│
    │                                          │ ◀───────────── JSON según esquema ──│
    │                                          │    validar con ajv (reintento 1x)   │
    │ ◀─ {"tipo":"progreso",...} (por página)  │                                     │
    │ ◀─ {"tipo":"latido"} (cada 15 s)         │                                     │
    │                                          │ 4. Motor de reglas → filas          │
    │                                          │    Carga / Revisar                  │
    │                                          │ 5. exceljs → Buffer → base64        │
    │ ◀─ {"tipo":"resultado", excel, resumen}  │                                     │
    │ 6. Mostrar todas las filas; RR.HH. corrige│                                     │
    │    en pantalla las que hay que revisar   │                                     │
    │  POST /api/excel (JSON, filas corregidas)│                                     │
    │ ───────────────────────────────────────▶ │ 7. Revalidar cada fila y armar Excel│
    │ ◀─ .xlsx (una hoja si no queda pendiente)│                                     │
```

- Todo se procesa **en memoria**. No se guardan PDFs, Excel ni respuestas de la IA.
- **Tipos de formulario con reglas propias:**
  - Comunicación vacacional (2).
  - Retiro o ingreso fuera de horario (26 o 42, más una 28 por renglón de devolución, hasta 4).
  - Licencia especial (41, con CODIGOFUTURO según el tipo).
  - Franco compensatorio (38 y una 28 por día trabajado, hasta 4).
  - Franco autorizado (40).
  - Cambio de turno: dos filas 37, con la devolución en FechaNov28 y la Observación "A x B - Día del Cambio: … - Día de devolución: …". La devolución puede ser anterior al cambio o el mismo día.
  - Cambio de horario (22): formulario de cambio de turno con una sola persona. Una fila 22 el día del cambio, con la Observación "Cambio de horario el dd/mm/aaaa."; si trae una devolución en otra fecha, va a Revisar.
  - Los demás tipos se procesan con una regla genérica.
- **Excel de 16 columnas**, igual a la plantilla de carga masiva de GMS: Legajo, Concepto, Cantidad, FechaDesde, FechaHasta, Observaciones, AnioNovedad, mesNovedad, FechaValidarFichadas, FechaNov28, HORADESDE, HORAHASTA, CODIGOFUTURO, CODIGOMOTIVOHE, LEGAJOCOBERTURA y CANTIDADHE. Las tres últimas están reservadas para uso futuro y van vacías.
- **Revisión en pantalla:** al terminar se ven todas las filas en tres pestañas ("Para revisar", "Listas" y "Todas"). Cada fila a revisar muestra sus motivos y se corrige en un panel lateral; al guardar pasa a "Listas". También se pueden editar las filas listas o eliminar filas.
- **Descarga:** el Excel se descarga al final con `POST /api/excel`, que vuelve a validar todas las filas en el servidor (legajo, código de la tabla, fechas dd/mm/aaaa, horas HH:MM, obligatorios y largo de Observaciones).
  - Si no queda nada por revisar, el Excel sale **con una sola hoja**, listo para subir.
  - Si quedan filas pendientes, incluye la hoja "Revisar - no subir", que hay que resolver antes de subir: el sistema de carga masiva solo acepta una hoja.
- Las filas y las correcciones viven solo en la memoria del navegador: no se guardan en el navegador ni en el servidor. Si se recarga la página se pierden (la página avisa antes de salir).

Estructura del código:

```text
src/
├── server.js              Express: estáticos, /api/config, /api/procesar, /api/excel, /healthz
├── config.js              Variables de entorno y constantes
├── logger.js              Logs JSON sin datos personales
├── http/                  Rutas de procesamiento y de Excel corregido, NDJSON, código de acceso y rate limit
├── pdf/separarPaginas.js  PDF → páginas (+ prefiltro de dorsos en blanco)
├── ia/                    Cliente de Gemini, prompt, esquema y llamada por página
├── reglas/                Motor de reglas de negocio (un archivo por tipo)
├── util/                  Fechas, horas y legajos
└── excel/generarExcel.js  Hojas "Novedades a cargar" y "Revisar - no subir"
public/                    Frontend (HTML, CSS y módulos JS sin frameworks ni build)
└── js/                    app (pasos), api, tabla, editor (panel de corrección) y dom
```

---

## 3. Operar el servicio publicado

Todos los comandos son para **PowerShell** y se corren desde la carpeta del proyecto, con `gcloud` logueado en el proyecto `novedades-rrhh-sc`:

```powershell
gcloud auth login
gcloud config set project novedades-rrhh-sc
```

Cada cambio crea una **revisión** nueva (`novedades-rrhh-00009-…`). **El link de la página no cambia**, siempre que se use el mismo servicio (`novedades-rrhh`) y la misma región (`southamerica-east1`). Si una revisión nueva no arranca, Cloud Run sigue atendiendo con la anterior.

### 3.1 Publicar cambios de código

Después de hacer commit y push a `main`:

```powershell
gcloud run deploy novedades-rrhh --source . --region southamerica-east1
```

No hace falta repetir los parámetros del primer despliegue. Cloud Run conserva la cuenta de servicio, el secreto de Gemini, las variables, el timeout y la memoria de la revisión anterior. El despliegue tarda unos minutos.

### 3.2 Cambiar variables (código de acceso, modelo, límites)

No hace falta redesplegar el código:

```powershell
# Cambiar el código de acceso
gcloud run services update novedades-rrhh --region southamerica-east1 --update-env-vars 'ACCESS_CODE=Nuevo-Codigo-Largo-2026'

# Cambiar de modelo cuando Google retire el actual
gcloud run services update novedades-rrhh --region southamerica-east1 --update-env-vars 'GEMINI_MODEL=nuevo-modelo'

# Varias variables a la vez
gcloud run services update novedades-rrhh --region southamerica-east1 --update-env-vars 'MODO_PRUEBA=false,GEMINI_CONCURRENCIA=4,GEMINI_RPM=60'
```

> ⚠️ **Comillas en PowerShell.**
> - Poné **todo el grupo de variables entre comillas simples**. Sin comillas, PowerShell separa en las comas y `gcloud` recibe una sola variable con todo el texto (por ejemplo `MODO_PRUEBA="false gemini_concurrencia=4 …"`). El servidor valida la configuración al arrancar, sale con error y Cloud Run informa *"The user-provided container failed to start and listen on the port…"*.
> - Un valor **no puede tener comas**, porque `gcloud` las usa para separar variables.
> - Con comillas dobles, PowerShell reemplaza lo que empiece con `$`. Por eso conviene usar comillas simples.
> - En **cmd** se usan comillas dobles y hay que evitar `%`, `&`, `|`, `<`, `>` y `^`.

Si una revisión falla al arrancar, el motivo está en sus logs, en la línea "Error de configuración" (ver [3.5](#35-ver-logs)).

### 3.3 Volver a una revisión anterior

```powershell
gcloud run revisions list --service novedades-rrhh --region southamerica-east1
gcloud run services update-traffic novedades-rrhh --region southamerica-east1 --to-revisions NOMBRE-DE-LA-REVISION=100
```

### 3.4 Comprobar que funciona

- Abrí https://novedades-rrhh-p4vimsxn2a-rj.a.run.app/api/config. Tiene que responder un JSON con `"requiereCodigo":true` y `"modoPrueba":false`.
- **No uses `/healthz` en producción:** Cloud Run reserva esa ruta y responde 404 aunque la aplicación funcione bien. Sirve solo en local o en Docker.
- Procesá un PDF de prueba conocido y compará el resultado.

### 3.5 Ver logs

En la consola, entrá a **Cloud Run → novedades-rrhh → Registros**, o usá:

```powershell
gcloud run services logs read novedades-rrhh --region southamerica-east1
```

Los logs nunca incluyen nombres, legajos, fechas de formularios ni el nombre del PDF: solo cantidad de páginas, tiempos y códigos de error.

---

## 4. Desarrollo local

### 4.1 Requisitos

- **Node.js 22 o superior**: https://nodejs.org
- Una **clave de la API de Gemini** (https://aistudio.google.com → Get API key). Si es la misma clave de producción o de un proyecto con facturación, **cada página procesada en local tiene costo**. Usá PDFs chicos para probar.

### 4.2 Configurar y arrancar

En PowerShell, desde la carpeta del proyecto:

```powershell
Copy-Item .env.example .env
notepad .env              # pegá la clave en GEMINI_API_KEY= y guardá
npm install
npm run dev               # abre el servidor en http://localhost:8080
```

- Abrí http://localhost:8080, elegí un PDF y hacé clic en **Procesar PDF**. Con `npm run dev`, el servidor se reinicia solo cuando cambia el código.
- Si PowerShell responde *"running scripts is disabled on this system"*, usá `npm.cmd install` y `npm.cmd run dev`, o habilitá los scripts para tu usuario con `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`.

> El archivo `.env` está excluido de git y de la imagen de Docker. Nunca lo subas a un repositorio.

### 4.3 Probar la imagen de Docker (opcional)

Sirve para probar antes de un cambio grande. Requiere Docker Desktop abierto.

```powershell
docker build -t novedades-rrhh .
docker run --rm --env-file .env -p 8080:8080 novedades-rrhh
```

Abrí http://localhost:8080 y procesá un PDF de prueba. Si funciona acá, funciona igual en Cloud Run.

---

## 5. Variables de entorno

| Variable | Obligatoria | Por defecto | En producción | Descripción |
|---|---|---|---|---|
| `GEMINI_BACKEND` | No | `apikey` | `apikey` | `apikey` = API de Gemini (AI Studio). `vertex` = Vertex AI (con cuenta de servicio). |
| `GEMINI_API_KEY` | Sí, con `apikey` | — | Secreto `gemini-api-key` | Clave de la API de Gemini. En Cloud Run viene de Secret Manager. |
| `GOOGLE_CLOUD_PROJECT` | Sí, con `vertex` | — | — | ID del proyecto, solo para Vertex AI. |
| `GOOGLE_CLOUD_LOCATION` | No | `global` | — | Ubicación del endpoint de Vertex AI. |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | No | *(vacío)* | — | Solo para Vertex AI en plataformas sin cuenta de servicio asignada. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` | ID del modelo. Verificar que siga vigente. |
| `GEMINI_THINKING_LEVEL` | No | `low` | `low` | `low`, `medium` o `high`. Subir a `medium` si hay errores de lectura. |
| `GEMINI_CONCURRENCIA` | No | `4` | `4` | Páginas procesadas en paralelo (1 a 8). |
| `GEMINI_RPM` | No | `60` | `60` | Máximo de llamadas a Gemini por minuto (`0` = sin límite). |
| `GEMINI_TIMEOUT_MS` | No | `120000` | `120000` | Timeout por llamada. |
| `GEMINI_MAX_REINTENTOS` | No | `4` | `4` | Intentos totales ante errores transitorios. |
| `MAX_UPLOAD_MB` | No | `30` | `30` | Tamaño máximo del PDF (por debajo de los 32 MiB de Cloud Run). |
| `MAX_PAGINAS` | No | `80` | `80` | Páginas máximas por PDF. |
| `MAX_PROCESOS_SIMULTANEOS` | No | `2` | `2` | PDFs procesándose a la vez. |
| `ACCESS_CODE` | No | *(vacío)* | *(definido, secreto)* | Si tiene valor, la web pide este código. Vacío = web abierta. |
| `MODO_PRUEBA` | No | `true` | `false` | Si es `true`, muestra el aviso "Modo de prueba: no subir formularios reales". |
| `PREFILTRO_BLANCO` | No | `true` | `true` | No envía a Gemini las páginas que parecen dorsos en blanco. |
| `PORT` | No | `8080` | Lo define Cloud Run | Puerto del servidor. |
| `TZ_NEGOCIO` | No | `America/Argentina/Buenos_Aires` | Igual | Zona horaria para "hoy" (AnioNovedad y mesNovedad). |

Los valores "En producción" que no figuran en la configuración del servicio son los valores por defecto. Para ver la configuración real: `gcloud run services describe novedades-rrhh --region southamerica-east1`.

---

## 6. Gemini en plan pago

La clave de producción pertenece a un proyecto con **facturación activa**. Según los términos de la API de Gemini (https://ai.google.dev/gemini-api/terms), en el plan pago:

- **Google no usa** los formularios ni las respuestas para mejorar sus productos, y no los revisan personas con ese fin.
- Google **sí conserva las solicitudes por un tiempo limitado** para detectar abusos. Si RR.HH. o legales exigen retención cero o residencia de datos en una región, la opción es Vertex AI (`GEMINI_BACKEND=vertex`, con endpoint regional).
- **No inscribirse en el "Contributor Tier".** Es más barato, pero a cambio Google vuelve a usar los datos.

**Cómo verificar que la clave sigue en plan pago:** en https://aistudio.google.com/apikey, la clave tiene que figurar como paga (Paid / Nivel 1), no como "Free". Si la facturación se desactiva, la clave vuelve al plan gratuito sin aviso en la aplicación.

**Límites de uso:**
- Google limita las **peticiones por minuto (RPM)** y **por día (RPD)** de cada modelo. Los vigentes se ven en https://aistudio.google.com/rate-limit.
- Cada página **no en blanco** es una petición. Con el prefiltro activo, los dorsos en blanco no se envían.
- `GEMINI_RPM` tiene que quedar por debajo del RPM permitido. Si igual se supera, la aplicación espera lo que indica Google y reintenta.
- Si se agota la **cuota diaria**, el proceso se corta con el mensaje "Se agotó la cuota diaria de Gemini; probá mañana o revisá los límites del proyecto". Las páginas ya leídas salen igual, y las restantes van a "Revisar" para cargarlas a mano.

---

## 7. Seguridad y datos personales

Los formularios contienen datos personales y, en las licencias, a veces datos de salud, que la Ley 25.326 considera sensibles.

**Medidas implementadas:**

- Sin persistencia: los PDFs, el Excel y las respuestas de la IA solo viven en memoria durante la petición.
- Límites de tamaño, de páginas, de procesos simultáneos y **20 procesamientos por hora por IP** (200 descargas de Excel por hora por IP).
- Se verifica que el archivo empiece con `%PDF-`, sin confiar en el tipo declarado.
- Headers de seguridad con `helmet` y una CSP estricta (`default-src 'self'`, sin scripts inline ni CDNs).
- Mensajes de error genéricos, sin detalles internos.
- Si el usuario cierra la pestaña, se cancelan las llamadas pendientes a Gemini.
- Código de acceso comparado en tiempo constante. No se guarda en el navegador.
- Logs sin datos personales.
- Gemini en plan pago (ver sección 6).
- Una sola instancia de Cloud Run (`--max-instances 1`): acota el gasto y hace exacto el control de procesos simultáneos.

**Sobre el código de acceso:**
- Es robusto frente a intentos de adivinarlo: es largo y los intentos están limitados por IP.
- Su debilidad es que es **una clave compartida**. No registra quién usa el sistema, y para sacarle el acceso a una persona hay que cambiarlo para todos (sección 3.2).
- **Cambialo cada vez que alguien con acceso deja el área**, y comunicalo por un canal privado.
- Hoy está como variable de entorno: lo ve cualquiera con acceso de lectura al proyecto de Google Cloud.
- Mejoras recomendadas a futuro:
  - Pasarlo a Secret Manager, como la clave de Gemini.
  - Reemplazarlo por un login por correo con Cloudflare Access: identifica a cada persona y permite quitar accesos individuales. Requiere un subdominio de la empresa (ver `docs/publicacion/opciones-de-publicacion.md`).

---

## 8. Costos

**Supuestos de volumen:** 4 PDFs por día × 20 páginas × 22 días hábiles ≈ **1.760 páginas por mes**. Cerca de la mitad son dorsos en blanco que el prefiltro no envía. Por página enviada, unos **5.000 tokens de entrada y 1.500 de salida**.

**Cómo estimar el costo de Gemini:**

```text
páginas enviadas × (5.000 × precio de entrada + 1.500 × precio de salida) / 1.000.000
```

- Los precios por millón de tokens dependen del modelo configurado y cambian con el tiempo: consultalos en https://ai.google.dev/gemini-api/docs/pricing.
- El rango va de "el prefiltro descarta todos los dorsos" (≈ 880 páginas) a "se envían todas" (≈ 1.760).
- Con `GEMINI_THINKING_LEVEL=medium`, el costo de salida puede duplicarse o triplicarse.

| Concepto | Estimación mensual |
|---|---|
| Gemini (plan pago) | Según la fórmula y el precio vigente del modelo |
| Cloud Run, Cloud Build, Artifact Registry y Secret Manager | ≈ USD 0 a 2 (capa gratuita) |

- **Gasto real:** en la consola de Google Cloud, **Facturación → Informes**, filtrando por el proyecto `novedades-rrhh-sc`.
- **Alerta de presupuesto:** está configurada en Facturación → Presupuestos y alertas. **Avisa por correo, no corta el servicio.**

---

## 9. Mantenimiento

**Ciclo de vida del modelo:**
- Google retira las versiones de Gemini periódicamente. Las llamadas a un modelo retirado fallan, y la aplicación muestra "El modelo de IA configurado no está disponible; revisar GEMINI_MODEL".
- Si el modelo configurado tiene fecha de retiro, cambiá `GEMINI_MODEL` (sección 3.2).
- Después de cambiar el modelo, procesá un PDF conocido y compará el resultado antes de volver al uso normal.

**Revisión trimestral:**
- [ ] El modelo configurado sigue vigente (https://ai.google.dev/gemini-api/docs/models).
- [ ] Precios y gasto real dentro de lo esperado (sección 8).
- [ ] La clave de Gemini sigue en plan pago (sección 6).
- [ ] La alerta de presupuesto sigue activa.
- [ ] Cambiar el código de acceso si pasó mucho tiempo o cambió el equipo (sección 3.2).
- [ ] Actualizar dependencias (`npm outdated`) y redesplegar si hace falta.

---

## 10. Cómo agregar reglas a un tipo de formulario

Hay alrededor de 10 tipos de formulario. Seis tienen reglas propias: vacaciones, retiro/ingreso, licencia especial, franco compensatorio, franco autorizado y cambio de turno. Los demás se procesan con la regla genérica (`src/reglas/generico.js`), que alcanza cuando el formulario genera una sola fila con datos directos. Solo hace falta agregar reglas si un tipo genera varias filas, alterna fechas entre personas o tiene cálculos propios. En ese caso:

1. **Completá la ficha** del nuevo tipo:
   ```text
   Nombre interno: snake_case (ej. "horas_extra")
   Cómo reconocerlo: título impreso, frases típicas, casilleros
   Datos a transcribir: lista de campos con su formato
   Filas a generar: código(s) de novedad y reglas de cada columna
   Validaciones y motivos de revisión específicos
   Ejemplo resuelto: formulario → filas esperadas
   ```
2. Agregá el valor al `enum` de `tipoFormulario` y un bloque nuevo (`type: ['object', 'null']`) en `src/ia/esquemaExtraccion.js`.
3. Agregá la descripción del tipo en "TIPOS DE FORMULARIO" de `src/ia/promptSistema.js`.
4. Creá `src/reglas/{nombre}.js` y registralo en `REGLAS` de `src/reglas/index.js`, con el nombre de su bloque.
5. Si usa un código de novedad nuevo, agregalo a `src/reglas/codigos.js`. Desde ahí se generan la tabla del prompt y el `enum` del esquema.
6. Pasale a `finalizarFormulario` los códigos esperados para el doble control.
7. Registrá la decisión en [DECISIONES.md](DECISIONES.md), probá en local y publicá (sección 3.1).

Mientras un tipo no tenga reglas propias, se procesa con la regla genérica. Nunca se pierde un formulario.

---

## 11. Historial de decisiones

Las decisiones de negocio y de diseño tomadas durante el desarrollo, cada una con su motivo (por ejemplo: por qué el cambio de turno genera 2 filas 37, por qué no hay controles de reintegro o los topes legales de las licencias), están en **[DECISIONES.md](DECISIONES.md)**. También está ahí la verificación de los criterios de aceptación.

Cada cambio de reglas pedido por RR.HH. se agrega como una decisión nueva al final de esa tabla.

---

## Anexo: instalación desde cero

Solo hace falta para rehacer el despliegue en otro proyecto de Google Cloud. El servicio actual ya está instalado así.

### A.1 Requisitos

- **Google Cloud CLI** (`gcloud`). En PowerShell: `winget install Google.CloudSDK`, o con el instalador de https://cloud.google.com/sdk/docs/install. Cerrá y volvé a abrir la terminal después de instalarla.
- Una **cuenta de facturación**: Cloud Run la exige aunque el uso entre en la capa gratuita.
- Una **clave de Gemini en plan pago**: en https://aistudio.google.com, entrá al proyecto de la clave y activá la facturación (Billing → Set up billing).

### A.2 Proyecto y facturación

1. Entrá a https://console.cloud.google.com. Podés reutilizar el proyecto que creó AI Studio o crear uno nuevo. Anotá el **ID del proyecto**.
2. En **Facturación**, vinculá una cuenta de facturación.
3. En la terminal:
   ```powershell
   gcloud auth login
   gcloud config set project ID_DEL_PROYECTO
   ```

### A.3 Habilitar las APIs

```powershell
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
```

> No hace falta `aiplatform.googleapis.com`: la API de Gemini de AI Studio no la usa.

### A.4 Guardar la clave de Gemini en Secret Manager

La clave no va en variables de entorno a la vista: se guarda como **secreto**.

```powershell
"PEGAR_ACA_LA_CLAVE" | gcloud secrets create gemini-api-key --data-file=-
```

Para cambiarla más adelante: `"NUEVA_CLAVE" | gcloud secrets versions add gemini-api-key --data-file=-`. Después, volvé a desplegar.

### A.5 Cuenta de servicio de la aplicación

```powershell
gcloud iam service-accounts create novedades-app --display-name="App Novedades RRHH"
gcloud secrets add-iam-policy-binding gemini-api-key --member="serviceAccount:novedades-app@ID_DEL_PROYECTO.iam.gserviceaccount.com" --role="roles/secretmanager.secretAccessor"
```

La cuenta solo puede leer ese secreto. No hace falta crear claves JSON.

### A.6 Primer despliegue

Desde la carpeta del proyecto, en una sola línea. Reemplazá `ID_DEL_PROYECTO` y `UN-CODIGO-LARGO`:

```powershell
gcloud run deploy novedades-rrhh --source . --region southamerica-east1 --service-account novedades-app@ID_DEL_PROYECTO.iam.gserviceaccount.com --allow-unauthenticated --timeout 1800 --memory 1Gi --cpu 1 --concurrency 4 --min-instances 0 --max-instances 1 --set-secrets GEMINI_API_KEY=gemini-api-key:latest --set-env-vars 'GEMINI_MODEL=gemini-3.5-flash-lite,MODO_PRUEBA=false,GEMINI_CONCURRENCIA=4,GEMINI_RPM=60,ACCESS_CODE=UN-CODIGO-LARGO'
```

- La primera vez pregunta si querés crear un repositorio de Artifact Registry: respondé **Y**.
- Al terminar, muestra la **URL pública** del servicio (`https://novedades-rrhh-....run.app`).
- `--allow-unauthenticated` hace que la web sea pública. Por eso se despliega **con `ACCESS_CODE`**: sin el código, cualquiera con la URL podría procesar PDFs y generar costos.
- `--max-instances 1` limita costos y hace exacto el control de procesos simultáneos en memoria.
- Si el despliegue falla por permisos de Cloud Build, otorgá el rol `roles/run.builder` a la cuenta de servicio que indica el mensaje de error y repetí.
- Revisá en AI Studio los límites del plan pago y ajustá `GEMINI_RPM` si hace falta.

### A.7 Alerta de presupuesto

En **Facturación → Presupuestos y alertas**, creá un presupuesto mensual (por ejemplo, USD 10) con alertas por mail al 50 %, 90 % y 100 %. La alerta **avisa, no corta** el servicio.
