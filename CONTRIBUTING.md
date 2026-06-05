# Contribuții

## Dezvoltare locală

```bash
git clone <url-repo>
cd opencart-old-versions-navigation
npm install          # Node.js >= 20
npm run compile
npm run audit:check  # verificare securitate dependențe
```

Dependențele de dezvoltare sunt minime (TypeScript + tipuri). Pachetul VSIX se creează cu `npx @vscode/vsce@3.9.2` doar la `npm run package` / CI — nu intră în `node_modules` la `npm install`.

Deschide folderul în VS Code și apasă **F5**. Adaugă rădăcina proiectului OpenCart în workspace (multi-root).

## Pull requests

1. Branch de la `main`
2. Modificări în `src/` + `npm run compile` fără erori
3. Actualizează `README.md` dacă schimbi comportamentul vizibil
4. Incrementează `version` în `package.json` pentru release-uri

## Release (maintainer)

```bash
git tag v0.6.1
git push origin v0.6.1
```

GitHub Actions publică automat `.vsix` pe Releases.

Colegii pot instala din **Releases → Assets → .vsix** (Extensions → Install from VSIX).
