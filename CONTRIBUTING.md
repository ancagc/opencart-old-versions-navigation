# Contribuții

## Dezvoltare locală

```bash
git clone <url-repo>
cd opencart-old-versions-navigation
npm install
npm run compile
```

Deschide folderul în VS Code și apasă **F5**. Adaugă rădăcina proiectului OpenCart în workspace (multi-root).

## Pull requests

1. Branch de la `main`
2. Modificări în `src/` + `npm run compile` fără erori
3. Actualizează `README.md` dacă schimbi comportamentul vizibil
4. Incrementează `version` în `package.json` pentru release-uri

## Release (maintainer)

```bash
git tag v0.6.0
git push origin v0.6.0
```

GitHub Actions publică automat `.vsix` pe Releases.

Colegii pot instala din **Releases → Assets → .vsix** (Extensions → Install from VSIX).
