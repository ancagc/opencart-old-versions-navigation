# Pași pentru publicare pe GitHub (repo public)

Proiectul este pregătit pentru Git. **Tu** rulezi comenzile de mai jos.

## 1. Înlocuiește username-ul GitHub

În aceste fișiere, schimbă `YOUR_USERNAME` cu username-ul tău GitHub:

- `package.json` — câmpurile `repository`, `bugs`, `homepage`
- `README.md` — linkul către Releases (secțiunea „Instalare rapidă”)

## 2. Creează repository gol pe GitHub

1. [github.com/new](https://github.com/new)
2. Nume: `opencart-old-versions-navigation`
3. **Public**
4. **Fără** README / .gitignore / license (le ai deja local)

## 3. (Opțional) Redenumește folderul local

Redenumește folderul proiectului în `opencart-old-versions-navigation` dacă folosești alt nume.

## 4. Inițializează și urcă codul

```powershell
cd path\to\opencart-old-versions-navigation

git init -b main
git add .
git status
```

Verifică că **nu** apar: `node_modules/`, `out/`, `release/`, `*.vsix`.

```powershell
git commit -m "Initial commit: OpenCart Old Versions Navigation v0.6.1"

git remote add origin https://github.com/YOUR_USERNAME/opencart-old-versions-navigation.git
git push -u origin main
```

## 5. (Opțional) Release cu VSIX pentru colegi

```powershell
git tag v0.6.1
git push origin v0.6.1
```

GitHub Actions publică automat `.vsix` pe **Releases**.

## Ce este pe Git vs. ce nu

| Pe Git | Nu pe Git (`.gitignore`) |
|--------|---------------------------|
| `src/`, `scripts/`, `package.json`, `package-lock.json` | `node_modules/` |
| `README.md`, `LICENSE`, `CONTRIBUTING.md` | `out/` |
| `.github/workflows/release.yml` | `release/`, `*.vsix` |
