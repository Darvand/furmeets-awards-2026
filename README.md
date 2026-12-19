# 🏆 Furros Awards 2026 (`furmeets-2026-awards`)

Página web interactiva para la gala de cierre de año de la comunidad furry, pensada para **GitHub Pages** con tres vistas en un mismo sitio:

- **Pantalla TV / Escenario** (`?mode=tv`): Presentación en pantalla completa con código QR siempre visible en la esquina, animaciones de gala, confeti y motor de audio/música integrado.
- **Votación Móvil** (`?mode=vote` — enlace del QR): Los asistentes se identifican (automáticamente si se abre desde un Telegram Mini App, eligiendo su perfil de la lista o con su nombre rápido) y participan en **votaciones anónimas en tiempo real**.
- **Control de Host** (`?mode=host`, PIN por defecto: `2026`): Control remoto desde tu celular para pasar slides, revelar nominados uno a uno, abrir/pausar/cerrar votaciones, **sumar tiempo en vivo (`+15s`, `+30s`, `+60s`)**, disparar efectos de música/redoble/fanfarria y administrar perfiles, jurados y configuración.

## 🚀 Despliegue en GitHub Pages

1. Crea un repositorio llamado `furmeets-2026-awards` en tu GitHub y sube esta carpeta.
2. En **Settings → Pages → Build and deployment**, elige **GitHub Actions**.
3. El workflow incluido (`.github/workflows/deploy.yml`) compilará y publicará automáticamente tu sitio en `https://<tu-usuario>.github.io/furmeets-2026-awards/`.

## 📡 Sincronización TV + Celulares en Vivo

- **Modo Local Demo (sin configurar nada)**: Funciona automáticamente entre pestañas del mismo navegador (`BroadcastChannel` + `localStorage`).
- **Modo Vivo en Red (TV + celulares por Wi-Fi/4G)**: Crea una **Firebase Realtime Database** gratis (modo prueba durante la gala), copia su URL (`https://tu-proyecto-default-rtdb.firebaseio.com`) y pégala en el panel **Host → Config**.

## 🧪 Desarrollo local

```bash
npm install
npm run dev
npm run build
```
