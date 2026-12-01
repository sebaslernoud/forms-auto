# Novedades RR.HH.

Aplicación web que convierte un PDF escaneado con formularios de novedades de personal en un Excel de carga masiva.

Esta guía explica, paso a paso, cómo instalarla y ponerla en marcha en una computadora.

---

## 1. Requisitos

- **Windows 10/11**, macOS o Linux.
- **Node.js 22 o superior**: se descarga de https://nodejs.org (versión "LTS").
- **Git**: se descarga de https://git-scm.com.
- Una **clave de la API de Gemini**: ver el paso 3.
- Opcional: **Docker Desktop**, si preferís correrla en un contenedor (paso 7).

Para comprobar que Node.js y Git quedaron instalados, abrí una terminal (en Windows, **PowerShell**) y corré:

```powershell
node --version
git --version
```

Los dos tienen que mostrar un número de versión. Node.js tiene que ser 22 o mayor.

---

## 2. Descargar el proyecto

```powershell
git clone https://github.com/sebaslernoud/forms-auto.git
cd forms-auto
```

---

## 3. Obtener la clave de Gemini

1. Entrá a https://aistudio.google.com con una cuenta de Google.
2. Hacé clic en **Get API key** y después en **Create API key**.
3. Copiá la clave.

> **La clave es secreta.** No la pegues en correos, chats ni en el código, y nunca la subas al repositorio.

---

## 4. Configurar las variables de entorno

Copiá el archivo de ejemplo y abrilo para editarlo:

```powershell
Copy-Item .env.example .env
notepad .env
```

En macOS o Linux: `cp .env.example .env` y abrilo con cualquier editor.

Completá al menos:

| Variable | Qué poner |
|---|---|
| `GEMINI_API_KEY` | La clave del paso 3 |
| `ACCESS_CODE` | Opcional: un código que la página va a pedir antes de procesar. Vacío = sin código |

El resto de las variables tiene valores por defecto que sirven para empezar. Cada una está explicada dentro de `.env.example`. Guardá el archivo.

> El archivo `.env` está excluido de git. Nunca lo subas al repositorio.

---

## 5. Instalar las dependencias

```powershell
npm install
```

> **Si PowerShell muestra** *"running scripts is disabled on this system"*, usá `npm.cmd` en lugar de `npm` (por ejemplo, `npm.cmd install`). Otra opción es habilitar los scripts solo para tu usuario:
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```

---

## 6. Iniciar la aplicación

```powershell
npm run dev
```

1. Abrí http://localhost:8080 en el navegador.
2. Si configuraste `ACCESS_CODE`, escribí el código.
3. Elegí un PDF y hacé clic en **Procesar PDF**.
4. Revisá las filas en pantalla, corregí las que lo necesiten y descargá el Excel.

- Con `npm run dev`, el servidor se reinicia solo cuando cambia el código.
- Para usarlo sin recarga automática: `npm start`.
- Para detenerlo: `Ctrl + C` en la terminal.

---

## 7. Opcional: correrla con Docker

Con Docker Desktop abierto, desde la carpeta del proyecto:

```powershell
docker build -t novedades-rrhh .
docker run --rm --env-file .env -p 8080:8080 novedades-rrhh
```

Abrí http://localhost:8080.

---

## 8. Problemas frecuentes

| Problema | Solución |
|---|---|
| `npm` no se reconoce | Node.js no está instalado o la terminal se abrió antes de instalarlo. Cerrala y abrila de nuevo. |
| *"running scripts is disabled"* | Ver la nota del paso 5. |
| *"Error de configuración. Revisá las variables de entorno"* | Falta `GEMINI_API_KEY` en `.env`, o alguna variable tiene un valor inválido. El mensaje indica cuál. |
| *"El código de acceso es incorrecto o falta"* | El código escrito en la página no coincide con `ACCESS_CODE` del `.env`. |
| El puerto 8080 está ocupado | Cambiá `PORT` en `.env` (por ejemplo, `PORT=8081`) y abrí esa dirección. |
| *"Se agotó la cuota diaria de Gemini"* | La clave llegó a su límite de uso. Revisá los límites en https://aistudio.google.com/rate-limit. |
