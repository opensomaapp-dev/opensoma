// Genera resources/icon.png (512×512) a partir de la marca de opensoma. Se corre con Electron:
//   npx electron scripts/make-icon.cjs
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512"><rect width="32" height="32" rx="8" fill="#5b5bd6"/><path d="M10 21 L16 10 L22 21 Z" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="1.6" stroke-linejoin="round"/><circle cx="16" cy="10" r="3.2" fill="#fff"/><circle cx="10" cy="21" r="3.2" fill="#fff"/><circle cx="22" cy="21" r="3.2" fill="#fff"/></svg>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  const html = `<html><body style="margin:0;background:transparent">${SVG}</body></html>`;
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 300));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  const out = path.join(__dirname, "..", "resources", "icon.png");
  fs.writeFileSync(out, img.resize({ width: 512, height: 512 }).toPNG());
  console.log(`icono: ${out}`);
  app.quit();
});
