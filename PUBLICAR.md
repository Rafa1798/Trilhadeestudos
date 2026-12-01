# Publicar uma versão (atualização automática)

Uma vez só:
1. https://github.com/settings/tokens → "Generate new token (classic)" → marque `repo` → copie o token.
2. No PowerShell da pasta do projeto: `$env:GH_TOKEN="COLE_O_TOKEN"` (vale só nessa janela).

A cada atualização:
1. Mude `"version"` no package.json (ex.: 4.0.1). Sempre maior que a anterior.
2. `npm run publish`
3. Pronto: o GitHub recebe a versão e os apps instalados atualizam sozinhos ao abrir.

Subir o código: `git add . && git commit -m "versão X" && git push`
