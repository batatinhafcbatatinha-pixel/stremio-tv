# Stremio TV

Um app do Stremio feito só para TV (Samsung Tizen e LG webOS), para usar com o controle remoto. Ele usa a mesma conta, biblioteca e addons do Stremio, com o core oficial ([stremio-core](https://github.com/Stremio/stremio-core)).

O app de web e desktop do fork continua em [stremio-web](https://github.com/batatinhafcbatatinha-pixel/stremio-web).

## O que tem

- Navegação própria para o controle remoto: o foco anda por áreas (linhas, barras, menus), as linhas deslizam e voltar cai onde você estava.
- Tela inicial com o título em foco no topo e uma linha por catálogo, incluindo Continuar assistindo.
- Menu do pôster com Assistir ou Continuar, Episódios e Biblioteca, por cima da tela.
- Séries: temporadas e uma linha de episódios.
- Fontes: separadas por addon, em uma linha.
- Player com Play/Pause e Próximo, a barra de tempo, e Legendas, Áudio, Velocidade e Episódios. Com os controles escondidos, ← e → já avançam e voltam.

## Rodar

```
pnpm install
pnpm start                    # http://localhost:8090, no navegador do PC
node scripts/build-tizen.js   # pacote .wgt da Samsung (precisa do Tizen Studio)
node scripts/build-webos.js   # pacote .ipk da LG (precisa do webOS CLI)
```

Os pacotes de TV usam o core recompilado para navegadores antigos (`core-legacy/`), gerado por `node scripts/build-core-legacy.js <checkout do stremio-core>`.

## Licença

GPL-2.0, como o stremio-web.
