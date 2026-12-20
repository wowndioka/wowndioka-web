# WOWNDIOKA — Rise of AnuviZ (web)

Web estática del servidor privado **WOWNDIOKA — Rise of AnuviZ** (Wrath of the Lich King 3.3.5).

## Contenido
- Inicio / info del reino (sin pay-to-win, tokens se consiguen jugando)
- Crear cuenta (enlace al registro oficial)
- Descargar / Cómo jugar (launcher + descarga directa + realmlist)
- Quién está conectado (listo para conectar a un endpoint JSON)
- Rankings (leveo, oro, PvP, PvE)
- Addons recomendados 3.3.5 (descarga directa) + tutorial de instalación
- Otros juegos (Mundioca)

## Uso local
Abrí `index.html` en el navegador.

## Publicar en GitHub Pages
En GitHub: **Settings → Pages → Branch: `main` / (root) → Save**.

## Configuración
En `app.js`, bloque `CONFIG`:
- `statusUrl`: endpoint JSON público para jugadores online.
- `rankings.level/gold/pvp/pve`: endpoints JSON para rankings.

Formato online esperado (flexible): `{ "players": [{"name","level","race","class","zone"}] }`.
