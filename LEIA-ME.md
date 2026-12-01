# Trilha

## Gerar o instalador (Windows)

Pré-requisito: Node.js 18 ou mais novo (https://nodejs.org).

Abra o PowerShell **dentro desta pasta** e rode:

    npm install
    npm run dist

O instalador sai em `dist\Trilha Setup 4.0.0.exe`. Instale, e é só abrir pelo atalho da área de trabalho.

## Rodar sem instalar (para testar)

    npm install
    npm start

## Testes automáticos (dados e rede)

    npm test

## Onde ficam os dados

`%APPDATA%\Diario de Bordo\dados.json` (com cópia de segurança em `dados.backup.json`).
Na primeira execução o app procura o `dados.json` do app antigo em `%APPDATA%` e COPIA para cá. O original não é alterado.
Backup manual: engrenagem (canto inferior esquerdo) > Exportar backup completo.

## Conectar com seu amigo (Radmin)

1. Os dois instalam este app e entram na mesma rede do Radmin.
2. Cada um abre: Tripulação > Convidar > Conectar.
3. Cada um coloca o IP Radmin do outro (começa com 26.), a porta (43281) e a MESMA senha (12+ caracteres).
4. Na primeira vez o Windows pergunta sobre o firewall: permita em redes privadas.

Sem Radmin: "Exportar meu resumo" e "Importar do amigo" trocam um arquivo .json.

## Estrutura

    main.js            processo principal (janela, dados, servidor da tripulação)
    preload.js         ponte segura entre a janela e o main
    electron/store.js  salvar/ler dados e migrar do app antigo
    electron/crew.js   servidor e cliente do Radmin
    app/index.html     o app inteiro (interface)
    app/fonts/         fonte Inter embutida (funciona offline)
    build/icon.png     ícone do instalador
    tests/run.js       testes
