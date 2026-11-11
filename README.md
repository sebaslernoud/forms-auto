# Novedades RR.HH.

Aplicación web que convierte un PDF escaneado con formularios de novedades de personal completados a mano en un **Excel de carga masiva** con dos hojas:

- **"Novedades a cargar"**: filas listas para importar en el sistema de liquidación.
- **"Revisar - no subir"**: filas con dudas o con datos que no tienen sentido, con el motivo explicado.

**Principio rector:** *la IA lee e interpreta; el código verifica y calcula.* Gemini transcribe cada página y deduce el código de novedad. El código de la aplicación confirma ese código contra las reglas de cada tipo de formulario, calcula cantidades y fechas, y manda a "Revisar" todo lo dudoso.

> ⚠️ **Modo de prueba.** Esta versión usa por defecto el **tier gratuito de la API de Gemini (Google AI Studio)**. En ese tier, Google puede usar el contenido enviado para mejorar sus productos, y personas pueden revisarlo. **No subas formularios reales** hasta activar la facturación (ver [Pasar a uso real](#9-pasar-a-uso-real-con-datos-personales)).

---

## Índice

1. [Cómo funciona](#1-cómo-funciona)
2. [Correr la aplicación localmente](#2-correr-la-aplicación-localmente)
3. [Probar la imagen de Docker localmente](#3-probar-la-imagen-de-docker-localmente)
4. [Publicar en Google Cloud Run](#4-publicar-en-google-cloud-run)
5. [Variables de entorno](#5-variables-de-entorno)
6. [Límites del tier gratuito de Gemini](#6-límites-del-tier-gratuito-de-gemini)
7. [Seguridad y datos personales](#7-seguridad-y-datos-personales)
8. [Costos estimados](#8-costos-estimados)
9. [Pasar a uso real con datos personales](#9-pasar-a-uso-real-con-datos-personales)
10. [Mantenimiento: ciclo de vida del modelo](#10-mantenimiento-ciclo-de-vida-del-modelo)
11. [Cómo agregar reglas a un tipo de formulario](#11-cómo-agregar-reglas-a-un-tipo-de-formulario)
12. [Decisiones tomadas durante el desarrollo](#12-decisiones-tomadas-durante-el-desarrollo)
13. [Autoverificación de los criterios de aceptación](#13-autoverificación-de-los-criterios-de-aceptación)

---

## 1. Cómo funciona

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
- Tipos de formulario con reglas propias: comunicación vacacional (2), retiro o ingreso fuera de horario (26 o 42, más una 28 por renglón de devolución, hasta 4), licencia especial (41), franco compensatorio (38 y una 28 por día trabajado, hasta 4) y cambio de turno (dos filas 37, con la devolución en FechaNov28). Los demás tipos se procesan con una regla genérica.
- **Revisión en pantalla:** al terminar se ven todas las filas en tres pestañas ("Para revisar", "Listas" y "Todas"). Cada fila a revisar muestra sus motivos y se corrige en un panel lateral; al guardar pasa a "Listas". También se pueden editar las filas listas o eliminar filas.
- **Descarga:** el Excel se descarga al final con `POST /api/excel`, que vuelve a validar todas las filas en el servidor (legajo, código de la tabla, fechas dd/mm/aaaa, horas HH:MM, obligatorios y largo de Observaciones). Si no queda nada por revisar, el Excel sale **con una sola hoja**, listo para subir. Si quedan filas pendientes, incluye la hoja "Revisar - no subir", que hay que resolver antes de subir: el sistema de carga masiva solo acepta una hoja.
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

## 2. Correr la aplicación localmente

### 2.1 Requisitos

- **Node.js 22 o superior**: https://nodejs.org
- Una **cuenta de Google** para obtener la clave de la API de Gemini.

### 2.2 Obtener la clave gratuita de Gemini

1. Entrá a https://aistudio.google.com con tu cuenta de Google.
2. Hacé clic en **Get API key** y luego en **Create API key**. Si te pide un proyecto, creá uno nuevo, por ejemplo `novedades-rrhh`.
3. Copiá la clave. **Es secreta:** no la pegues en mails, chats ni en el código.

### 2.3 Configurar y arrancar

En PowerShell, desde la carpeta del proyecto:

```powershell
Copy-Item .env.example .env
notepad .env              # pegá la clave en GEMINI_API_KEY= y guardá
npm install
npm run dev               # abre el servidor en http://localhost:8080
```

Abrí http://localhost:8080 en el navegador, elegí un PDF y hacé clic en **Procesar PDF**. Con `npm run dev`, el servidor se reinicia solo cuando cambia el código.

> El archivo `.env` está excluido de git y de la imagen de Docker. Nunca lo subas a un repositorio.

---

## 3. Probar la imagen de Docker localmente

Opcional, pero recomendado antes del primer despliegue. Requiere Docker Desktop abierto.

```powershell
docker build -t novedades-rrhh .
docker run --rm --env-file .env -p 8080:8080 novedades-rrhh
```

Abrí http://localhost:8080 y procesá un PDF de prueba. Si funciona acá, funciona igual en Cloud Run.

---

## 4. Publicar en Google Cloud Run

Todo se hace **una sola vez**, salvo el despliegue (4.6), que se repite en cada cambio de código.

### 4.1 Requisitos

- **Google Cloud CLI** (`gcloud`). En PowerShell: `winget install Google.CloudSDK`, o con el instalador de https://cloud.google.com/sdk/docs/install. Cerrá y volvé a abrir la terminal después de instalarla.
- Una **tarjeta** para vincular la facturación. **Cloud Run exige una cuenta de facturación aunque el uso entre en la capa gratuita.** Vincular la facturación de Cloud Run **no** pasa Gemini al tier pago: eso se decide aparte, en AI Studio (sección 9).

### 4.2 Proyecto y facturación

1. Entrá a https://console.cloud.google.com. Podés reutilizar el proyecto que creó AI Studio o crear uno nuevo. Anotá el **ID del proyecto**.
2. En **Facturación**, vinculá una cuenta de facturación.
3. En la terminal:
   ```powershell
   gcloud auth login
   gcloud config set project ID_DEL_PROYECTO
   ```

### 4.3 Habilitar las APIs

```powershell
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
```

> No hace falta `aiplatform.googleapis.com`: la API de Gemini de AI Studio no la usa.

### 4.4 Guardar la clave de Gemini en Secret Manager

La clave no va en variables de entorno a la vista: se guarda como **secreto**.

```powershell
"PEGAR_ACA_LA_CLAVE" | gcloud secrets create gemini-api-key --data-file=-
```

Para cambiarla más adelante: `"NUEVA_CLAVE" | gcloud secrets versions add gemini-api-key --data-file=-`. Después, volvé a desplegar.

### 4.5 Cuenta de servicio de la aplicación

```powershell
gcloud iam service-accounts create novedades-app --display-name="App Novedades RRHH"
gcloud secrets add-iam-policy-binding gemini-api-key --member="serviceAccount:novedades-app@ID_DEL_PROYECTO.iam.gserviceaccount.com" --role="roles/secretmanager.secretAccessor"
```

La cuenta solo puede leer ese secreto. No hace falta crear claves JSON.

### 4.6 Desplegar

Desde la carpeta del proyecto, en una sola línea. Reemplazá `ID_DEL_PROYECTO` y `UN-CODIGO-LARGO`:

```powershell
gcloud run deploy novedades-rrhh --source . --region southamerica-east1 --service-account novedades-app@ID_DEL_PROYECTO.iam.gserviceaccount.com --allow-unauthenticated --timeout 1800 --memory 1Gi --cpu 1 --concurrency 4 --min-instances 0 --max-instances 1 --set-secrets GEMINI_API_KEY=gemini-api-key:latest --set-env-vars "GEMINI_MODEL=gemini-3.8-flash,MODO_PRUEBA=true,ACCESS_CODE=UN-CODIGO-LARGO"
```

- La primera vez pregunta si querés crear un repositorio de Artifact Registry: respondé **Y**.
- Al terminar, muestra la **URL pública** del servicio (`https://novedades-rrhh-....run.app`).
- `--allow-unauthenticated` hace que la web sea pública. Por eso se despliega **con `ACCESS_CODE`**: sin el código, cualquiera con la URL podría agotar la cuota gratuita o generar costos.
- `--max-instances 1` limita costos y hace exacto el control de procesos simultáneos en memoria.
- Si el despliegue falla por permisos de Cloud Build, otorgá el rol `roles/run.builder` a la cuenta de servicio que indica el mensaje de error y repetí.

**Cambios posteriores sin redesplegar código:**

```powershell
# Cambiar el código de acceso
gcloud run services update novedades-rrhh --region southamerica-east1 --update-env-vars ACCESS_CODE=otro-codigo-largo
# Cambiar de modelo cuando Google retire el actual
gcloud run services update novedades-rrhh --region southamerica-east1 --update-env-vars GEMINI_MODEL=nuevo-modelo
```

### 4.7 Alerta de presupuesto (muy recomendado)

En **Facturación → Presupuestos y alertas**, creá un presupuesto mensual (por ejemplo, USD 10) con alertas por mail al 50 %, 90 % y 100 %. La alerta **avisa, no corta** el servicio.

### 4.8 Ver logs

En la consola, entrá a **Cloud Run → novedades-rrhh → Registros**, o usá:

```powershell
gcloud run services logs read novedades-rrhh --region southamerica-east1
```

Los logs nunca incluyen nombres, legajos, fechas de formularios ni el nombre del PDF.

---

## 5. Variables de entorno

| Variable | Obligatoria | Por defecto | Descripción |
|---|---|---|---|
| `GEMINI_BACKEND` | No | `apikey` | `apikey` = API de Gemini (AI Studio). `vertex` = Vertex AI (pago, con cuenta de servicio). |
| `GEMINI_API_KEY` | Sí, con `apikey` | — | Clave de la API de Gemini. En Cloud Run viene de Secret Manager. |
| `GOOGLE_CLOUD_PROJECT` | Sí, con `vertex` | — | ID del proyecto, solo para Vertex AI. |
| `GOOGLE_CLOUD_LOCATION` | No | `global` | Ubicación del endpoint de Vertex AI. |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | No | *(vacío)* | Solo para Vertex AI en plataformas sin cuenta de servicio asignada. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | ID del modelo. Verificar que siga vigente. |
| `GEMINI_THINKING_LEVEL` | No | `low` | `low`, `medium` o `high`. Subir a `medium` si hay errores de lectura. |
| `GEMINI_CONCURRENCIA` | No | `4` | Páginas procesadas en paralelo (1 a 8). |
| `GEMINI_RPM` | No | `60` | Máximo de llamadas a Gemini por minuto (`0` = sin límite). |
| `GEMINI_TIMEOUT_MS` | No | `120000` | Timeout por llamada. |
| `GEMINI_MAX_REINTENTOS` | No | `4` | Intentos totales ante errores transitorios. |
| `MAX_UPLOAD_MB` | No | `30` | Tamaño máximo del PDF (por debajo de los 32 MiB de Cloud Run). |
| `MAX_PAGINAS` | No | `80` | Páginas máximas por PDF. |
| `MAX_PROCESOS_SIMULTANEOS` | No | `2` | PDFs procesándose a la vez. |
| `ACCESS_CODE` | No | *(vacío)* | Si tiene valor, la web pide este código. Vacío = web abierta. |
| `MODO_PRUEBA` | No | `true` | Muestra el aviso "Modo de prueba: no subir formularios reales". |
| `PREFILTRO_BLANCO` | No | `true` | No envía a Gemini las páginas que parecen dorsos en blanco. |
| `PORT` | No | `8080` | Lo define Cloud Run automáticamente. |
| `TZ_NEGOCIO` | No | `America/Argentina/Buenos_Aires` | Zona horaria para "hoy" (AnioNovedad y mesNovedad). |

---

## 6. Límites del tier gratuito de Gemini

El tier gratuito limita las **peticiones por minuto (RPM)** y las **peticiones por día (RPD)** de cada modelo. Google no publica valores fijos y los cambia según la cuenta: los vigentes se ven en https://aistudio.google.com/rate-limit.

- Cada página **no en blanco** es una petición. Con el prefiltro activo, los dorsos en blanco no gastan cuota.
- Ajustá `GEMINI_RPM` un poco por debajo del RPM que muestra AI Studio. Si igual se supera, la aplicación espera lo que indica Google y reintenta.
- Si se agota la **cuota diaria**, el proceso se corta con el mensaje "Se agotó la cuota diaria de Gemini; probá mañana o revisá los límites del proyecto". Si alguna página ya se había leído, esas filas salen igual y las páginas restantes van a "Revisar" para cargarlas a mano.
- **Tiempo orientativo:** con `GEMINI_RPM=8`, un PDF de 20 páginas (10 formularios y 10 dorsos) tarda entre 1 y 2 minutos.

---

## 7. Seguridad y datos personales

Los formularios contienen datos personales y, en las licencias, a veces datos de salud, que la Ley 25.326 considera sensibles.

**Medidas implementadas:**

- Sin persistencia: los PDFs, el Excel y las respuestas de la IA solo viven en memoria durante la petición.
- Límites de tamaño, de páginas, de procesos simultáneos y **20 procesamientos por hora por IP**.
- Se verifica que el archivo empiece con `%PDF-`, sin confiar en el tipo declarado.
- Headers de seguridad con `helmet` y una CSP estricta (`default-src 'self'`, sin scripts inline ni CDNs).
- Mensajes de error genéricos, sin detalles internos.
- Si el usuario cierra la pestaña, se cancelan las llamadas pendientes a Gemini.
- Código de acceso opcional, comparado en tiempo constante.
- Logs sin datos personales.

**Notas para el responsable del sistema:**

- **Tier gratuito:** según los términos de la API de Gemini, el contenido enviado en el tier gratuito se usa para mejorar los productos de Google y puede ser revisado por personas. **Solo se usa con formularios ficticios.**
- **Tier pago** (facturación activada en el proyecto de AI Studio): según esos mismos términos, el contenido no se usa para mejorar productos. Revisá los términos vigentes (https://ai.google.dev/gemini-api/terms) y dejá constancia de la revisión antes de procesar datos reales.
- Si se exige residencia de datos en una región determinada, la API de AI Studio no la garantiza: en ese caso, usá `GEMINI_BACKEND=vertex` con un endpoint regional.
- Al ser una web pública, mantené siempre activo `ACCESS_CODE` y la alerta de presupuesto.

---

## 8. Costos estimados

**Supuestos:** 4 PDFs por día × 20 páginas × 22 días hábiles ≈ 1.760 páginas por mes, de las cuales cerca de la mitad son dorsos en blanco que el prefiltro no envía. Por página enviada, unos 5.000 tokens de entrada y 1.500 de salida.

| Concepto | Estimación mensual |
|---|---|
| Gemini, **tier gratuito** (pruebas) | USD 0, dentro de los límites de RPM y RPD |
| Gemini 3.8 Flash, **tier pago**, precio introductorio hasta el 31/12/2026 (USD 0,75 y 3,75 por millón de tokens de entrada y salida) | ≈ USD 9 a 17 |
| Gemini 3.8 Flash, **tier pago**, precio estándar desde el 01/01/2027 (USD 1,50 y 7,50) | ≈ USD 17 a 33 |
| Cloud Run, Cloud Build, Artifact Registry y Secret Manager | ≈ USD 0 a 2 (capa gratuita) |

El rango del tier pago va de "el prefiltro descarta todos los dorsos" a "se envían todas las páginas". Con `GEMINI_THINKING_LEVEL=medium`, el costo de salida puede duplicarse o triplicarse. Verificá los precios vigentes en https://ai.google.dev/gemini-api/docs/pricing.

---

## 9. Pasar a uso real con datos personales

1. En https://aistudio.google.com, entrá al proyecto de la clave y **activá la facturación** (Billing → Set up billing). La clave y el código siguen siendo los mismos.
2. Revisá los límites del tier pago en https://aistudio.google.com/rate-limit y actualizá el servicio:
   ```powershell
   gcloud run services update novedades-rrhh --region southamerica-east1 --update-env-vars MODO_PRUEBA=false,GEMINI_CONCURRENCIA=4,GEMINI_RPM=60
   ```
3. Procesá un PDF de prueba conocido y compará el resultado con el anterior.
4. Recién entonces, empezá a procesar formularios reales.

---

## 10. Mantenimiento: ciclo de vida del modelo

- Google retira las versiones de Gemini periódicamente. Las llamadas a un modelo retirado fallan, y la aplicación muestra "El modelo de IA configurado no está disponible; revisar GEMINI_MODEL".
- Cada 3 meses, revisá https://ai.google.dev/gemini-api/docs/models y https://ai.google.dev/gemini-api/docs/pricing. Si el modelo configurado tiene fecha de retiro, cambiá `GEMINI_MODEL` (sección 4.6).
- Después de cambiar el modelo, procesá un PDF conocido y compará el resultado antes de volver al uso normal.

---

## 11. Cómo agregar reglas a un tipo de formulario

Hay alrededor de 10 tipos de formulario. Cinco tienen reglas propias y los demás se procesan con la regla genérica (`src/reglas/generico.js`), que alcanza cuando el formulario genera una sola fila con datos directos. Solo hace falta agregar reglas si un tipo genera varias filas, alterna fechas entre personas o tiene cálculos propios. En ese caso:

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

Mientras un tipo no tenga reglas propias, se procesa con la regla genérica. Nunca se pierde un formulario.

---

## 12. Decisiones tomadas durante el desarrollo

Decisiones que el manual v2 dejaba abiertas, o desvíos acordados respecto de él:

| # | Decisión | Motivo |
|---|---|---|
| 1 | **API de Gemini de AI Studio** (`GEMINI_BACKEND=apikey`) en lugar de Vertex AI. Vertex sigue disponible con `GEMINI_BACKEND=vertex`, sin tocar código. | Vertex AI no tiene tier gratuito y se pidió usar Gemini gratis para las pruebas. |
| 2 | `GOOGLE_CLOUD_PROJECT` es obligatoria solo con `vertex`. Con `apikey`, la obligatoria es `GEMINI_API_KEY`. | Consecuencia de la decisión 1. |
| 3 | La clave se guarda en **Secret Manager** y se monta con `--set-secrets`. | No exponerla como variable de entorno visible en la consola. |
| 4 | **Limitador de RPM** (`GEMINI_RPM`, ventana deslizante de 60 s compartida por el proceso) y concurrencia por defecto 2. | Respetar los límites del tier gratuito. |
| 5 | Un 429 por **cuota diaria** no se reintenta y corta el lote. Un 429 por minuto respeta el `retryDelay` de Google (hasta 90 s). | Reintentar una cuota diaria agotada no sirve y solo demora. |
| 6 | Los errores que afectan a todo el lote (cuota diaria, modelo inexistente, clave inválida, acceso denegado) hacen que las páginas pendientes fallen sin volver a llamar a Gemini. Si fallan todas, se emite el evento `error` con el mensaje. | No gastar llamadas inútiles y dar un mensaje claro. |
| 7 | **Prefiltro de dorsos en blanco** (`PREFILTRO_BLANCO`): una página sin fuentes, sin XObjects de formulario y con imágenes de menos de 4 KB comprimidos se marca en blanco sin llamar a Gemini. Ante la duda, se envía. | Ahorra cerca de la mitad de la cuota. Los umbrales son conservadores: un escaneo JPEG en grises de un dorso suele pesar más de 4 KB y se envía igual. |
| 8 | Variable `MODO_PRUEBA`, que muestra un aviso en pantalla, y campo `modoPrueba` en `GET /api/config`. | Recordar que en el tier gratuito no se suben datos reales. |
| 9 | El motivo C5 (devolución anterior al retiro o ingreso) va **solo en la fila 28**. Las inconsistencias y dudas de la IA que mencionan la devolución también van solo a la 28. Los demás controles de coherencia se aplican a todas las filas del formulario. | Pedido de RR.HH., igual que en el instructivo original. Se resuelve en el código porque el modelo reporta la devolución aunque el prompt le pida que no lo haga. |
| 10 | En el cambio de turno, si una fila va a "Revisar", las filas sin motivo propio reciben "Otra fila del mismo cambio de turno requiere revisión; se revisan las 2 juntas". | Una fila en "Revisar" necesita un motivo, y así queda explicado. |
| 11 | En el procesamiento genérico con código 28, HORAHASTA queda vacía y la fila lleva el motivo "Completar HORAHASTA a mano", igual que en 13.6. | Coherencia con la regla específica de devolución de horas. |
| 12 | Fechas sin año que deben ser posteriores a otra (reintegro, devolución, franco): si quedan más de 180 días antes de la referencia, pasan al año siguiente. Siempre agregan el aviso "Año no indicado…", que manda la fila a "Revisar". | Extiende el cruce de año de 13.3 sin ocultar devoluciones realmente anteriores (C5), que quedan a pocos días. |
| 13 | Los legajos con caracteres extra se interpretan si tienen de 1 a 9 dígitos. Si tienen más, son "Legajo ilegible". | Evitar enteros absurdos. |
| 14 | Observaciones del franco con una sola hora: la otra figura como `?` (por ejemplo, `14:00-?`). | Omitir solo una hora haría ambiguo el rango. |
| 15 | Las horas se escriben como fracción de día con formato `hh:mm` y las fechas como serial con `dd/mm/yyyy`. Al releer el archivo, exceljs devuelve las horas como `Date` del 30/12/1899: es normal y la celda sigue siendo numérica en Excel. | Requisito de la sección 14.4. |
| 16 | Express 5 y multer 2, con `defParamCharset: 'utf8'` para los nombres de archivo con tildes. | Versiones estables vigentes. |
| 17 | `thinkingLevel` se envía con el enum del SDK (`LOW`, `MEDIUM` o `HIGH`) y `mediaResolution` como `MEDIA_RESOLUTION_HIGH`. | Nombres exactos de `@google/genai` 2.x. |
| 18 | Los reintentos los maneja el código de la aplicación, no el SDK. | El SDK no reintenta si no se le pasan `retryOptions`. Así se controlan los tiempos y la clasificación de errores. |
| 19 | El rate limit por IP se aplica **antes** de verificar el código de acceso. | También limita los intentos de adivinar el código. |
| 20 | "Formulario sin completar": un tipo conocido cuyas personas no tienen nombre ni legajo y cuyo bloque de datos no tiene ningún valor. | Criterio concreto para 13.10. |
| 21 | La fila de una página que falló deja vacíos incluso AnioNovedad y mesNovedad. | 13.10 pide "todo vacío". |
| 22 | Los nombres de las Observaciones se escriben como los transcribe la IA, sin quitar tildes. | No alterar datos. El ejemplo de la sección 20 muestra "Guzman" porque así está escrito en el formulario. |
| 23 | Un PDF sin páginas o que pdf-lib no puede recorrer devuelve `422 PDF_ILEGIBLE`. | pdf-lib abre algunos archivos rotos sin error y falla recién al contar páginas. |
| 24 | `requestTimeout` de Node en 0. | Que Node no corte respuestas largas antes que Cloud Run (`--timeout 1800`). |
| 25 | El esquema usa `type: ['string', 'null']` tal como está en el manual. | La API de Gemini lo acepta con `responseJsonSchema`. |
| 26 | **Sin controles de reintegro (C3 y C4).** Se descartan también las inconsistencias de la IA sobre el reintegro en vacaciones y licencias. La fecha de reintegro solo se usa para deducir FechaHasta cuando falta. | Pedido de RR.HH. Se aparta de la sección 20 del manual v2, que pedía mandar a Revisar una licencia con reintegro anterior a la fecha hasta. |
| 27 | **Unificación de cambios de turno entre páginas** (`reglas/unificarCambiosTurno.js`). Si varios formularios de la misma pareja (mismo solicitante y aceptante) tienen el mismo día, las filas con igual legajo, concepto y fecha se cargan una sola vez: 6 filas en lugar de 8, o 4 si también coinciden las devoluciones. Observaciones indica "(unificado con pág. N)". Si alguna fila unificada va a Revisar, van todas las filas de esos formularios. Con el modelo de 2 filas (decisión 47), solo se juntan filas idénticas. | Regla del instructivo original de RR.HH. (cambios de distintos bloques horarios el mismo día). |
| 28 | El prompt suma un paso de verificación antes de responder, la advertencia de no poner el reintegro en fechaHasta, la de usar solo el casillero con X, y que se anote la duda si no está claro quién es solicitante y quién aceptante. | Puntos del instructivo original que el prompt v2 no cubría. |
| 29 | **En un cambio de turno, la devolución puede ser anterior al cambio** (devolución por adelantado) **o el mismo día** (ver decisión 48). Se descartan los avisos de la IA sobre una devolución anterior o el mismo día. | Confirmado por RR.HH.: es válido devolver el cambio antes de hacerlo. |
| 30 | **El franco compensatorio genera hasta 2 filas**: código 38 (día del franco) y/o 28 (día trabajado / devolución de horas), según qué fecha traiga el formulario. Supera la sección 20 del manual v2, donde el franco era una sola fila 38 con el día trabajado en FechaValidarFichadas. | Formulario nuevo del sanatorio con dos fechas (franco y tareas adicionales). |
| 31 | En el franco, **FechaValidarFichadas va en la fila 28** y solo si el día trabajado es hoy o pasado; si es futuro ("a realizar"), la fila 28 va a Revisar para completar a mano una fecha ya trabajada. La fila 38 no lleva FechaValidarFichadas. | Las fichadas solo se pueden validar sobre un día ya trabajado. |
| 32 | **C6 relajado**: el franco puede ser anterior al día trabajado (se toma antes y se trabaja de más después). C6 solo marca a Revisar si el franco y el día trabajado son el mismo día. | Paralelo a la decisión 29 del cambio de turno. |
| 33 | **El retiro/ingreso genera una fila 28 por cada renglón de devolución** (el formulario nuevo trae hasta 4). Antes se leía un único compromiso de devolución. | Formulario nuevo del sanatorio con 4 renglones. |
| 34 | **Se verifica que las horas cierren (C12)**: el tiempo adeudado (horario laboral contra la hora del retiro o ingreso) tiene que coincidir **exactamente** con la suma de los renglones. Si no coinciden, van a Revisar **solo las filas 28**; la 26/42 puede ir a Carga. El horario laboral se usa solo para este cálculo y **no se escribe en el Excel**. | Pedido de RR.HH.: detectar que los números cierren, sin agregar columnas. |
| 35 | En este formulario **la fila 28 ya no va siempre a Revisar**: como cada renglón trae sus dos horas, se cargan HORADESDE y HORAHASTA y la fila puede ir a Carga. Si falta la hora de fin (formulario viejo), sigue el aviso de completar HORAHASTA a mano. | Igual que la decisión 30 del franco. |
| 36 | **La Observación de la fila 28 cita el día y horario no trabajado**: en el franco, `No trabajó el <día del 38> <horas> hs.`; en retiro/ingreso, el día del 26/42 y el rango hasta el fin del turno (retiro) o desde el inicio (ingreso). Si falta el horario laboral, queda `desde las`/`hasta las` la hora. Se mantiene el texto anterior delante. | Pedido de RR.HH.: saber desde la 28 a qué ausencia corresponde. |
| 37 | **Licencias especiales que superan el tope legal van a Revisar (C13)**, según la ley nacional sin convenios: matrimonio 10 días (LCT 158), nacimiento/adopción 3 (criterio de RR.HH.), examen 10 (LCT 158), dador de sangre 1 (Ley 22.990), maternidad 90 (LCT 177), excedencia 184 = 6 meses (LCT 183). Se compara el mayor entre los días del período y la cantidad escrita. Pre-matrimoniales, casamiento de hijos, mudanza, comparecencia y sin goce no tienen tope legal y no se controlan. En maternidad y excedencia el tope reemplaza al aviso de 60 días (C9). El examen se controla por formulario, no por año (no hay historial entre lotes). Vacaciones no se controla. | Pedido de RR.HH. |
| 38 | **Nivel pago de Gemini con `gemini-3.5-flash-lite`** (proyecto de Google Cloud con facturación activa). Con facturación, Google no usa los formularios ni las respuestas para mejorar sus productos. No inscribirse en el "Contributor Tier", que sí los usa. Valores por defecto: concurrencia 4 y 60 llamadas por minuto. | Privacidad de los datos de los empleados; mejor relación precio/calidad entre los modelos probados. |
| 39 | **Código 40, franco autorizado**: formulario propio (`franco_autorizado`) que trae solo el día del franco. Genera **una sola fila 40** (Cantidad 1, FechaDesde = FechaHasta = día del franco, Observaciones "Franco autorizado." y el motivo). No lleva 28 ni 38. El prompt indica no confundirlo con el franco compensatorio. | Pedido de RR.HH. |
| 40 | **Corrección en pantalla y Excel de una sola hoja.** El frontend muestra todas las filas y permite corregir, marcar como revisadas o eliminar; el Excel se descarga al final por `POST /api/excel`, que revalida todo en el servidor. Si no quedan filas pendientes, el Excel no lleva la hoja "Revisar - no subir" (también el que arma `/api/procesar`). Fechas y horas se escriben como texto dd/mm/aaaa y HH:MM para no depender del idioma del navegador. | Que RR.HH. no tenga que mover filas entre hojas ni borrar la hoja de revisión a mano. |
| 41 | **Observación del cambio de turno**: `<persona de la fila> x <la otra> - Día del Cambio: <su fecha del 37> - Día de devolución: <su FechaNov28>` (antes decía "Día del Franco"), por ejemplo `FRANCO PAEZ x FRANCO RODRIGUEZ - Día del Cambio: 19/10/2026 - Día de devolución: 23/10/2026` y, para la otra persona, `FRANCO RODRIGUEZ x FRANCO PAEZ - Día del Cambio: 23/10/2026 - Día de devolución: 19/10/2026`. Si falta una fecha, se omite ese tramo; si falta un nombre, va `(sin nombre)`. Al unificar se agrega ` (unificado con pág. N)`. | Pedido de RR.HH.: leer en cada fila quién cambia con quién y las dos fechas. |
| 42 | **El 26/42 indica los días de devolución y las Observaciones nunca se recortan.** La Observación del retiro o ingreso agrega, antes del motivo, `Devuelve el día X.` o `Devuelve los días X, Y y Z.` (días de los renglones de devolución, sin repetir y ordenados). En todos los formularios, una Observación de más de 250 caracteres ya no se trunca: queda completa y la fila va a Revisar con el motivo "Observaciones de N caracteres: el máximo de GMS es 250, acortarlas a mano…". `/api/excel` acepta Observaciones largas en filas pendientes y exige el máximo solo en las que van a la hoja de carga. | Pedido de RR.HH.: saber cuándo se devuelven las horas y no descartar nada de lo escrito en el formulario. |
| 43 | **Franco compensatorio con varios días trabajados y límite de 4 renglones.** El esquema reemplaza el único día trabajado por `diasTrabajados` (lista de día, hora desde y hora hasta). Se genera una fila 28 por renglón, cada una con su FechaValidarFichadas o el aviso de día futuro, y la 38 agrega `Compensa lo trabajado el día X.` o `… los días X, Y y Z.` antes del motivo. Si hay franco con horario y días trabajados, se verifica que las horas del franco coincidan exactamente con la suma de lo trabajado; el aviso va solo a las 28. En franco y en retiro/ingreso, si hay más de 4 renglones (`MAX_RENGLONES_DEVOLUCION`), se cargan todos y el formulario va a Revisar. Las listas de días del retiro, el franco y el cambio de turno salen de `listaDias` en `reglas/comunes.js`. | Pedido de RR.HH.: los formularios traen de 0 a 4 días de devolución. |
| 44 | **La Observación de cada 28 del franco incluye el horario trabajado**: `Devolución de horas por tareas adicionales el 28/11/2026 de 07:00 a 15:00 hs.` (o `desde las` / `hasta las` si falta una hora). Vale con y sin día de franco; con franco, sigue `No trabajó el …`. | Pedido de RR.HH.: cuando solo se completan tareas adicionales, la Observación no decía qué horas se trabajaron. |
| 45 | **Horas a favor en una fila 28 aparte.** En retiro/ingreso y en franco compensatorio, si se devuelven o trabajan más horas de las que corresponden, los renglones se recorren en orden cronológico hasta cubrir lo adeudado (o la duración del franco); el renglón donde se completa se parte en dos y el resto queda como **28 a favor**, que va a Revisar con "Horas a favor: devuelve/trabajó X más…, confirmar si se registran" y la Observación "Horas a favor el D de H1 a H2 hs, excedente de…". Las demás 28 cierran justo y pueden ir a Carga. La Observación del 26/42 y la de la 38 listan solo los días normales. Si faltan horas, o falta alguna fecha u hora para ordenar y cortar, sigue C12 como antes (`separarExcedente` en `reglas/coherencia.js`). | Pedido de RR.HH.: registrar el tiempo a favor sin trabar el resto del formulario. |
| 46 | **Columnas FechaNov28 y CODIGOFUTURO.** El Excel pasa a 13 columnas: J = `FechaNov28` (vacía salvo en el cambio de turno, ver decisión 47), K = HORADESDE, L = HORAHASTA y M = `CODIGOFUTURO`. En la hoja Revisar, Motivo, Archivo y Página quedan en N, O y P. CODIGOFUTURO es el código en que se transforma el 41 (ausencia con aviso) cuando se entrega la documentación, según `CODIGO_FUTURO_LICENCIA` en `config.js`: matrimonio 4, pre-matrimonial 39, nacimiento/adopción 8, casamiento de hijos 5, dador de sangre 1, mudanza 13, comparecencia/citación judicial 12, examen 7, estudio 18, extraordinaria sin goce 16, congreso 30, jornada de capacitación 43 y festividad 53. Maternidad, excedencia y los tipos no identificados no tienen código: la fila va a Revisar para completarlo a mano (también en el panel de corrección). Se agregan los tipos de licencia estudio, congreso, jornada de capacitación y festividad. | Plantilla de carga masiva de GMS RRHH. |
| 47 | **El cambio de turno genera 2 filas 37 con la devolución en FechaNov28** (antes eran 4: un 37 y un 83 por persona). Solicitante: 37 en el día del cambio, FechaNov28 = día de devolución. Aceptante: 37 en el día de devolución, FechaNov28 = día del cambio. Un 37 sin FechaNov28 va a Revisar ("Falta FechaNov28"). El **código 83 sale de la tabla de códigos** (prompt y esquema). La unificación entre páginas solo junta filas idénticas (misma pareja, legajo, fecha y FechaNov28), porque hay un único formulario por cambio. La pantalla muestra "Devuelve: …" debajo del 37 y el panel de corrección permite editar FechaNov28. | Plantilla de carga masiva de GMS RRHH. |
| 48 | **Se elimina C7: el cambio de turno puede devolverse el mismo día del cambio.** Si la fecha de devolución es igual a la del cambio, las 2 filas 37 van a Carga sin aviso. El prompt ya no le pide a la IA marcarlo como inconsistencia, y si igual lo marca, el aviso se descarta. | Pedido de RR.HH. |
| 49 | **El Excel pasa a 16 columnas**: N = `CODIGOMOTIVOHE`, O = `LEGAJOCOBERTURA` y P = `CANTIDADHE`. Están reservadas para uso futuro y por ahora van siempre vacías: ningún formulario las completa y no se editan en pantalla. En la hoja Revisar, Motivo, Archivo y Página pasan a Q, R y S. | Plantilla nueva de carga masiva de GMS RRHH (`PLANILLA_NOVEDADES_MASIVAS_NUEVA2.xlsx`). |

---

## 13. Autoverificación de los criterios de aceptación

Verificado con un script de prueba fuera del repositorio, con los datos simulados de la sección 20 del manual y fecha fija 01/10/2026. Pasaron 84 de 84 controles. En el ejemplo de la sección 20 el franco ahora da 2 filas (38 el 19/09 + 28 el 15/09), así que la hoja Carga tiene 7 filas en vez de 6.

| Criterio | Dónde se cumple |
|---|---|
| Carga: 5 filas exactas (franco 38+28, licencia y las 2 del cambio de turno) | `reglas/francoCompensatorio.js`, `reglas/licenciaEspecial.js`, `reglas/cambioTurno.js` → `reglas/index.js` `aplicarReglas` |
| Revisar: 26 con **solo** "Legajo escrito "18.34": se interpretó 1834, confirmar" | `util/legajo.js` `normalizarLegajo` + `reglas/comunes.js` `asignarPersona` |
| Retiro/ingreso: una fila 28 por renglón de devolución, con HORADESDE y HORAHASTA del formulario | `reglas/retiroIngreso.js` |
| C12: el tiempo adeudado (horario laboral vs. hora del retiro/ingreso) coincide con la suma de los renglones; si no, solo las 28 a Revisar | `coherencia.js` `controlHorasDevolucion` + `util/horas.js` `duracionMinutos` |
| C13: licencia especial que supera el tope legal → Revisar | `coherencia.js` `controlTopeLegal` + `config.js` `TOPES_LEGALES_LICENCIA` |
| Revisar: 28 con HORADESDE 20:11, HORAHASTA vacía y motivos en orden (legajo; HORAHASTA; C5) | `reglas/retiroIngreso.js` + `reglas/coherencia.js` `controlDevolucionHoras` |
| Revisar: vacaciones con Cantidad 28 y "El formulario dice 28 días pero el período son 21 días corridos" | `reglas/vacaciones.js` + `coherencia.js` `controlesPeriodo` (C1) |
| AnioNovedad = 2026 y mesNovedad = 10 desde "hoy" | `util/fechas.js` `hoyNegocio` → `comunes.js` `crearFila` |
| Fechas y horas numéricas con formato `dd/mm/aaaa` y `hh:mm` | `excel/generarExcel.js` `valorCelda` |
| 16 columnas: `FechaNov28` (J, devolución del cambio de turno; vacía en el resto), HORADESDE (K), HORAHASTA (L), `CODIGOFUTURO` (M) y `CODIGOMOTIVOHE` (N), `LEGAJOCOBERTURA` (O) y `CANTIDADHE` (P), vacías | `excel/generarExcel.js` `COLUMNAS_CARGA` |
| Franco: 38 (día del franco) y 28 (día trabajado, con sus horas y FechaValidarFichadas si es pasado) | `reglas/francoCompensatorio.js` |
| Franco solo con una fecha → código único (solo 38 o solo 28) en Carga | `reglas/francoCompensatorio.js` |
| Franco con día trabajado futuro → 28 a Revisar (completar fichada a mano) | `reglas/francoCompensatorio.js` |
| Doble control: franco con [41] → va a "Revisar" con el motivo de discrepancia | `comunes.js` `controlDobleCodigo` |
| Licencia con reintegro 29/09 → **Carga** (sin C3, por pedido de RR.HH.) | `reglas/licenciaEspecial.js` |
| Inconsistencias o dudas de la IA sobre la devolución → solo fila 28 | `comunes.js` `separarInconsistencias` + `reglas/retiroIngreso.js` |
| 2 cambios de turno de la misma pareja el mismo día → 6 filas (4 si coinciden las devoluciones) | `reglas/unificarCambiosTurno.js` |
| Cambio de turno con devolución el mismo día o anterior → las 2 filas a Carga | `reglas/cambioTurno.js` (sin C7, decisión 48) |
| C6: franco el mismo día que el trabajado → Revisar (franco anterior está permitido) | `coherencia.js` `controlFranco` |
| Cualquier `inconsistencia` de la IA → "Revisar" | `comunes.js` `motivosDelFormulario` |
| Formulario genérico claro → "Carga" | `reglas/generico.js` `reglaGenerica` |
| Solo páginas en blanco → ambas hojas vacías y `formulariosLeidos: 0` | `reglas/index.js` `reglasDePagina` + prefiltro de `pdf/separarPaginas.js` |
| 22:30 del 31/10 en Argentina → `mesNovedad` 10 | `util/fechas.js` `hoyNegocio` (Intl con `TZ_NEGOCIO`) |
| Errores HTTP de la sección 10.2 (400, 401, 413, 415, 422, 429) | `http/procesarRoute.js` y `http/acceso.js`, probados con curl |
