# Stremio TV

Um app do Stremio feito só para TV (Samsung Tizen e LG webOS

## Rodar

```
pnpm install
pnpm start                    # http://localhost:8090, no navegador do PC
node scripts/build-tizen.js   # pacote .wgt da Samsung (precisa do Tizen Studio)
node scripts/build-webos.js   # pacote .ipk da LG (precisa do webOS CLI)
```

## Licença

GPL-2.0, como o stremio-web.
