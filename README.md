# OpenCart Old Versions Navigation

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Extensie VS Code / Cursor pentru proiecte **OpenCart 2.x / 3.x** (și fork-uri similare): **Ctrl+click (Go to Definition)** în fișiere PHP — modele, controllere, librării, fișiere de limbă și instanțe injectate (`new Model...`, `new Controller...`, etc.).

Extensia se activează când workspace-ul conține `system/engine/loader.php`. Nu înlocuiește Intelephense; dacă apar mai multe rezultate, alege definiția din **OpenCart Old Versions Navigation**.

---

## Cuprins

- [Modele](#modele)
- [Controllere](#controllere)
- [Limbă (language)](#limbă-language)
- [Librării (library)](#librării-library)
- [Convenții OpenCart](#convenții-opencart)
- [Instalare rapidă](#instalare-rapidă-colegi-fără-clone)
- [Cerințe](#cerințe)
- [Instalare](#instalare)
- [Setări](#setări)
- [Test manual](#test-manual)
- [Limitări](#limitări)
- [Dezvoltare](#dezvoltare)
- [Depanare](#depanare)

---

## Modele

### Registry OpenCart (`$this->model_*`)

După `$this->load->model('tool/image')`, OpenCart expune `$this->model_tool_image`.

| Ctrl+click pe | Exemplu | Destinație |
|---------------|---------|------------|
| Metodă | `$this->model_tool_image->resize(...)` | `function resize` în `{admin\|catalog}/model/tool/image.php` |
| Proprietate | `$this->model_tool_image` | `class ModelToolImage` |
| Literal `load->model` | `$this->load->model('tool/image')` | Fișierul modelului |
| Prefix dinamic | `$this->load->model('total/' . $code)` pe **`'total/'`** | Toate modelele din `model/total/*.php` |
| Variabilă la `load` | `$this->load->model($model_to_load)` | Model dacă există `$model_to_load = 'catalog/product'` în ±80 linii |

### Modele injectate (`new Model...`)

| Ctrl+click pe | Exemplu | Destinație |
|---------------|---------|------------|
| Metodă | `$this->customerGroupModel->getCustomerGroups()` | Modelul din `new ModelSaleCsCustomerGroup(...)` |
| Proprietate | `$this->customerGroupModel` | Clasa modelului |
| Prefix `model` + PascalCase | `$this->modelCatalogLimit->...` | După `= new ModelCatalogLimit(...)` în același fișier |

---

## Controllere

| Ctrl+click pe | Exemplu | Destinație |
|---------------|---------|------------|
| Literal `load->controller` | `$this->load->controller('common/header')` | `function index` în `controller/common/header.php` |
| Rută `Action` | `new Action('common/login/check')` | `function check` în `controller/common/login.php` |
| Controller injectat | `$docomplete = new Controller...` apoi `$docomplete->metoda()` | Metoda în controllerul instanțiat |
| Metodă `$this` | `$this->getList()` în `admin/controller/...` | `function getList` în fișierul curent |

---

## Limbă (language)

| Ctrl+click pe | Exemplu | Destinație |
|---------------|---------|------------|
| Literal `load->language` | `$this->load->language('total/credit')` | `{app}/language/english/total/credit.php` |
| Cheie `get` | `$this->language->get('text_credit')` | `$_['text_credit']` în fișierele încărcate cu `load->language` în același fișier |
| Variabilă la `load` | `$this->load->language($path)` | Fișier limbă dacă variabila are literal în ±80 linii |

---

## Librării (library)

`$this->load->library('mail/email_template')` → `system/library/mail/email_template.php`

| Ctrl+click pe | Exemplu | Destinație |
|---------------|---------|------------|
| Literal `load->library` | `$this->load->library('helpers/external_passwds')` | Fișierul din `system/library/` |
| `new ClassName` | `new ExternalPasswds($this->registry)` | Clasa din library |
| Proprietate / metodă | `$this->externalPasswds->metoda()` după `= new ExternalPasswds(...)` | Metoda în library |

---

## Convenții OpenCart

| Tip | Rută | Fișier |
|-----|------|--------|
| Model | `tool/image` | `{app}/model/tool/image.php` |
| Controller | `common/header` | `{app}/controller/common/header.php` |
| Limbă | `total/credit` | `{app}/language/{locale}/total/credit.php` |
| Librărie | `mail/email_template` | `system/library/mail/email_template.php` |

`{app}` = `admin` sau `catalog`.

---

## Instalare rapidă (colegi, fără clone)

1. **[GitHub Releases](https://github.com/YOUR_USERNAME/opencart-old-versions-navigation/releases)** (înlocuiește `YOUR_USERNAME`).
2. Descarcă `opencart-old-versions-navigation-*.vsix`.
3. VS Code / Cursor → Extensions → `...` → **Install from VSIX**.
4. Repornește editorul și deschide proiectul OpenCart.

---

## Cerințe

- VS Code sau Cursor ≥ 1.85
- Workspace cu `system/engine/loader.php` la rădăcină (sau în `projectRoots`)

---

## Instalare

### Din surse

```bash
git clone https://github.com/YOUR_USERNAME/opencart-old-versions-navigation.git
cd opencart-old-versions-navigation
npm install
npm run compile
```

**F5** → adaugă proiectul OpenCart în workspace → Ctrl+click în `.php`.

### Pe alt PC (fără Node.js)

`Build-Release.bat` → copiază folderul `release/` → `Install.bat` pe PC-ul țintă.

### VSIX manual

```bash
npm run package
code --install-extension opencart-old-versions-navigation-0.6.0.vsix
```

---

## Setări

```json
{
  "opencartOldVersionsNav.preferApplication": "auto",
  "opencartOldVersionsNav.preferLanguage": "english",
  "opencartOldVersionsNav.projectRoots": []
}
```

| Setare | Implicit | Descriere |
|--------|----------|-----------|
| `opencartOldVersionsNav.preferApplication` | `auto` | `admin`, `catalog` sau `auto` |
| `opencartOldVersionsNav.preferLanguage` | `english` | `english`, `romana`, sau `all` |
| `opencartOldVersionsNav.projectRoots` | `[]` | Căi extra către rădăcini OpenCart |

---

## Test manual

| Fișier (în proiectul tău OpenCart) | Ce să testezi |
|-------------------------------------|----------------|
| `admin/controller/module/revolution_slider.php` | `resize`, `model_tool_image`, `'tool/image'` |
| `admin/controller/sale/cs_customer_group.php` | `customerGroupModel`, `getCustomerGroups` |
| `admin/controller/common/login.php` | `new Action('common/login/check')` |
| `catalog/model/total/credit.php` | `load->language`, `language->get` |
| Orice fișier cu `load->library('...')` | string-ul din library |

---

## Limitări

- Fără OCMOD / `modification()` — doar fișiere din repo
- `$x = $this->model_foo; $x->bar()` — nesuportat
- `load->view`, `load->config`, `load->helper` — nesuportate
- `language->get()` fără `load->language` în același fișier

---

## Dezvoltare

```
opencart-old-versions-navigation/
├── src/
│   ├── extension.ts
│   ├── definitionProvider.ts
│   ├── opencartModelResolver.ts
│   └── phpDocument.ts
├── scripts/
├── Build-Release.bat
└── package.json
```

Publicare Git: **[GIT_SETUP.md](GIT_SETUP.md)** · Contribuții: **[CONTRIBUTING.md](CONTRIBUTING.md)**

---

## Depanare

- **Inactivă** — deschide rădăcina OpenCart (cu `loader.php`)
- **Intelephense concurează** — alege definiția din acest extension
- **Limbă greșită** — `opencartOldVersionsNav.preferLanguage`

---

**Versiune:** 0.6.0 · **ID extensie:** `opencart-old-nav.opencart-old-versions-navigation`
