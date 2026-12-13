# Stremio TV

Um app do Stremio feito só para TV (Samsung Tizen e LG webOS), para o controle remoto e leve o bastante para TVs antigas (o LG webOS 5 roda Chrome 68). Usa o mesmo núcleo e a mesma conta do Stremio; o que vem do fork web ([stremio-web](https://github.com/batatinhafcbatatinha-pixel/stremio-web)) entra aqui só quando é pensado para TV e não pesa.

## X-Ray

![X-Ray na TV: ao pausar, quem está na cena](docs/img/xray-tv.jpg)

Ao pausar, mostra quem está na tela, com foto e personagem. A TV não roda modelo de rosto: o serviço local ([stremio-subgen](https://github.com/batatinhafcbatatinha-pixel/stremio-subgen), no PC do servidor de streaming) tira aquele quadro, acha os rostos e compara com as fotos do elenco (TVmaze nas séries, Wikidata nos filmes). Só dá nome quando tem certeza; rosto de perfil ou de quem não tem foto fica de fora. Em animação, onde não há rosto, mostra os personagens citados na legenda dos últimos minutos com quem dá a voz (e a dublagem brasileira, da Dublagem Wiki, quando o áudio é dublado). Nada roda enquanto o vídeo toca.

## O que tem

- **Player para o controle**: ←/→ pausam e abrem a faixa de cenas, OK vai, Voltar desfaz; números pulam para 0–90%; CH± e as teclas de faixa trocam de episódio ou canal; teclas coloridas abrem legendas (vermelho), áudio (verde) e detalhes (azul).
- **Faixa de cenas** com 5 quadros acima da barra (precisa de um servidor de streaming com ffmpeg, como o do Stremio no PC; o servidor que vem na LG não tem).
- **Pular abertura, recap e créditos**, com detecção pelo serviço local e marcação à mão.
- **Legendas** sempre sincronizadas (só aparece a que a fala do vídeo confirma, já no tempo certo), feitas por pessoas (a feita para o arquivo vem primeiro) e "Gerar legenda com IA" pelo serviço local, atraso, idioma lembrado por título e série, português do Brasil preferido (pt-PT respeitado).
- **Fontes** com etiquetas (qualidade, dublado, tamanho), ordenação por **Melhor combinação** (qualidade, seeders e se o arquivo acompanha a sua internet) e as outras, e troca automática para a próxima quando uma falha.
- **Preparar antes de assistir** e **resolução máxima** (o servidor do PC converte para TVs que não dão conta).
- **Assistir juntos**: sala no serviço local, convite com QR e código, "Entrar com código" na TV; play, pausa e posição seguem quem mexeu.
- **Sala de cinema** (opcional, no estilo da party do Xbox 360): o filme vira a tela entre cortinas, as pessoas aparecem nas poltronas com seus avatares, reações na tecla amarela e editor "Meu avatar".
- **Temas do web**: os 6 oficiais, Cinema, AMOLED, Shinobi, Código e Vila da Folha (animações opcionais); o tema segue a conta, e temas por link são escolhidos no celular ou PC.
- **Recomendado para você** a partir do que você assiste (nunca o que já viu), **Semelhantes** e **Mais do diretor** abaixo de cada título (↓).
- **Listas** Favoritos, Assistir novamente e Abandonei, no menu de cada pôster; o que foi abandonado sai de Continuar assistindo e das recomendações.
- **Descobrir** com filtros de ano, duração, nota IMDb e assistidos.
- **TV ao vivo**, busca por voz (Samsung), estatísticas (com gêneros e pessoas favoritas) e painel técnico.
- **Repetição A-B e quadro a quadro** no menu de velocidade; **teclas coloridas** com a função que você escolher (Configurações › Controle remoto).
- **Extensões** (as mesmas da web) e **sincronização** de listas, marcações de abertura, filtros, extensões e avatar entre os aparelhos da conta, pelo serviço local.
- **Biblioteca sem conta**: o que você salva fica nesta TV.

## O que o web tem e a TV não

- Miniplayer, picture-in-picture e Anime4K: o player da TV não permite.
- Tema por link: aparece aqui, mas é escolhido no celular ou no PC.

## Rodar

```
pnpm install
pnpm start                    # http://localhost:8090, no navegador do PC
node scripts/build-tizen.js   # pacote .wgt da Samsung (precisa do Tizen Studio)
node scripts/build-webos.js   # pacote .ipk da LG (precisa do webOS CLI)
```

Os pacotes de TV usam `core-legacy/`, já versionado aqui: é o núcleo oficial (`@stremio/stremio-core-web` 0.68.0, sem mudança no código Rust) compilado de novo para navegadores de TV antigos. O pacote publicado usa WebAssembly reference types (`externref`), que só existem a partir do Chrome 96; a LG webOS 22-23 (Chrome 94) para em "invalid value type 'externref'", e a webOS 5 (Chrome 68) só entende WebAssembly 1.0. Para gerar e testar a TV não é preciso Rust.

Só é preciso refazer o `core-legacy/` quando a versão do `@stremio/stremio-core-web` no `package.json` mudar:

```
# no checkout do stremio-core, na tag da versão instalada (stremio-core-web-v<versão>)
cd stremio-core-web
RUSTFLAGS="-C target-cpu=mvp -C target-feature=+mutable-globals,+nontrapping-fptoint,+bulk-memory,+multivalue,+sign-ext"   cargo build --release --target wasm32-unknown-unknown   # Rust do rust-toolchain.toml dele

# aqui
node scripts/build-core-legacy.js <caminho do stremio-core>
```

Precisa do `wasm-bindgen-cli` na mesma versão do pacote publicado e do `wasm-opt` (binaryen) no PATH ou em `WASM_OPT=<caminho>`. Sem o `wasm-opt`, o núcleo só roda do Chrome 75 em diante (não pega a webOS 5).

O serviço local (stremio-subgen) é opcional: sem ele o app funciona, só sem X-Ray, Assistir juntos, legendas feitas por pessoas e por IA e detecção de abertura. Aponte o app para ele em Configurações › Serviço local, ou use o servidor de streaming do PC (o serviço é procurado no mesmo endereço, porta 7861).

## Licença

GPL-2.0, como o stremio-web.
