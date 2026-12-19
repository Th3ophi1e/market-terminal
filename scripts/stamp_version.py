#!/usr/bin/env python3
"""Ajoute un numéro de version à chaque fichier du site au moment du déploiement.

Les navigateurs (Safari surtout) gardent les fichiers JavaScript en mémoire : sans ce
numéro, un visiteur peut continuer à voir l'ancienne version après une mise à jour.
Le script modifie index.html dans le dossier publié uniquement (pas dans le dépôt) :
  - une « import map » qui redirige chaque module src/**/*.js vers src/...js?v=<version>
  - ?v=<version> sur app.js et sur la feuille de style

Usage (GitHub Actions) : python3 scripts/stamp_version.py <version>
"""
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
version = (sys.argv[1] if len(sys.argv) > 1 else "dev")[:12]
index = root / "index.html"
html = index.read_text(encoding="utf-8")

modules = sorted(p.relative_to(root).as_posix() for p in (root / "src").rglob("*.js"))
imports = {f"./{m}": f"./{m}?v={version}" for m in modules}
importmap = '<script type="importmap">' + json.dumps({"imports": imports}) + "</script>\n  "

html = re.sub(r'href="assets/css/terminal\.css(\?v=[^"]*)?"', f'href="assets/css/terminal.css?v={version}"', html)
html = re.sub(r'<script type="module" src="src/app\.js(\?v=[^"]*)?"></script>',
              importmap + f'<script type="module" src="src/app.js?v={version}"></script>', html)
if "importmap" not in html:
    sys.exit("stamp_version : balise <script type=\"module\" src=\"src/app.js\"> introuvable")
index.write_text(html, encoding="utf-8")
print(f"Version {version} : {len(modules)} modules")
