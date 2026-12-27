[English](README.md) | **Português (Brasil)**

# Stremio TV

Um app do Stremio feito só para TV (Samsung Tizen e LG webOS). É pensado para o controle remoto e leve o bastante para TVs antigas; a LG webOS 5 roda Chrome 68. Usa o mesmo núcleo e a mesma conta do Stremio, e só traz do [fork web](https://github.com/batatinhafcbatatinha-pixel/stremio-web/blob/main/README.pt-BR.md) o que faz sentido na TV e não pesa.

## X-Ray

![X-Ray na TV: quem está na cena ao pausar](docs/img/xray-tv.jpg)

Pausou, aparece quem está na tela, com foto e personagem. Os rostos são comparados com as fotos do elenco (TVmaze nas séries, Wikidata nos filmes), e só aparece nome quando há certeza. Em animação, onde não há rosto, mostra os personagens citados na legenda dos últimos minutos e quem dá a voz, com a dublagem brasileira quando o áudio é dublado.

Uma TV recente, no servidor dela mesma, acha os rostos sozinha (veja [O que a TV faz sozinha](#o-que-a-tv-faz-sozinha)). Com o servidor do PC, quem faz é o [stremio-subgen](https://github.com/batatinhafcbatatinha-pixel/stremio-subgen/blob/main/README.pt-BR.md), no PC.

## Assistir juntos

Uma sala com convite (QR e código curto), e "Entrar com código" no player da TV. O filme toca em cada aparelho, com a conta e os addons de cada um; a sala só mantém play, pausa e posição iguais e leva as reações. A sala de cinema é opcional e lembra a party do Xbox 360: o filme passa numa tela entre cortinas, as pessoas ficam nas poltronas com seus avatares, as reações ficam na tecla amarela e há um editor "Meu avatar".

A sala roda no [stremio-subgen](https://github.com/batatinhafcbatatinha-pixel/stremio-subgen/blob/main/README.pt-BR.md), não na TV. Todos precisam alcançar o mesmo: num PC de casa, ou hospedado em algum lugar para quem está em casas diferentes. O endereço dele vai em Configurações › Serviço local (stremio-subgen).

![Sala de cinema](docs/img/sala-de-cinema.jpg)

## Servidor de streaming

Torrent não toca sozinho: um servidor de streaming baixa os pedaços dos peers e entrega o vídeo ao player. O addon (Torrentio etc.) só encontra as fontes. Em **Configurações › Onde baixar os torrents** você escolhe qual usar e troca quando quiser:

| | Servidor da TV | Servidor do PC |
| --- | --- | --- |
| Onde roda | Dentro do app, na própria TV (LG webOS e Samsung Tizen) | No PC, pelo [stremio-painel](https://github.com/batatinhafcbatatinha-pixel/stremio-painel/blob/main/README.pt-BR.md) (Streaming) |
| Precisa do PC ligado | Não | Sim |
| Faixa de cenas, X-Ray, sincronia da legenda | Sim, em TVs recentes ([detalhes](#o-que-a-tv-faz-sozinha)) | Sim, com Subgen para X-Ray |
| Converte formatos que a TV não toca (DTS, HEVC 10 bits em TVs antigas) | Não | Sim |
| Velocidade | Menor: processador e Wi-Fi da TV, cache limitado | Maior |

O servidor da LG é nosso, em Rust (`webos/server`), feito para a TV: pede de novo, a outro peer, o pedaço que o player espera quando o primeiro demora, mantém só uma janela do filme no disco e apaga o que já passou. Numa LG de 2020 (webOS 5) começa em 10 a 25 s e pula para o meio do filme em 4 a 10 s.

Na LG, em **Configurações** com o servidor da TV selecionado, escolha o cache automático ou um limite de 200, 500, 1000 ou 2000 MB. O automático usa 60% do espaço livre, entre 200 e 2000 MB. A mudança reinicia o servidor e limpa o cache temporário. Quando só há armazenamento em /tmp, o serviço conserva o modo automático para proteger a memória da TV.

Na Samsung, o pacote `.wgt` inclui um serviço JavaScript do Tizen (`tizen/service.js`) que atende em `127.0.0.1:11470`. Ele usa `torrent-stream`, mantém um torrent ativo por vez e descarta pedaços antigos para manter o cache em torno de 48 MiB de RAM por padrão. Em **Configurações › Cache de torrents na memória da TV**, escolha 16, 32, 48 ou 64 MiB. A escolha fica salva na TV. Blocos em uso e dados em trânsito podem ocupar memória adicional. Ao mudar para **No PC**, o app encerra as conexões do torrent. O modelo e o firmware precisam permitir serviços web do Tizen.

No servidor do PC o endereço já vem preenchido com o do PC que montou o app; se o PC mudar de IP, é só corrigir. A Melhor combinação leva em conta o servidor escolhido: com o da TV, fontes que precisariam de conversão descem na lista, e a velocidade de internet aprendida é guardada separada para cada servidor.

## O que a TV faz sozinha

Com o servidor da própria TV, uma Samsung recente (2023 ou mais nova) ou uma LG recente faz isto sem PC. Cada item tem uma chave em **Configurações › Reprodução**, ligada por padrão (o X-Ray vem desligado em TVs com 1 GB):

| | Chave | Como |
| --- | --- | --- |
| Faixa de cenas | Cenas ao avançar feitas pela TV | Decodifica os quadros em volta do ponto para onde você vai |
| X-Ray | X-Ray feito pela TV | Roda os modelos de rosto no quadro pausado |
| Sincronia da legenda | Sincronizar legendas pela TV | Ouve alguns trechos com diálogo e põe as legendas no lugar |
| Pular abertura | Achar a abertura pelo áudio | Quando os bancos públicos não conhecem o episódio, ouve os 10 primeiros minutos e acha a música que ele tem em comum com outro da temporada. Funciona a partir do segundo episódio visto |

Eles se revezam, porque a TV tem pouca memória: primeiro o filme, depois a faixa na tela, depois a escuta, depois os rostos. Em TVs com 1 GB de memória (como a LG 32LR600B) o X-Ray vem desligado: os modelos de rosto mal cabem, e ligar pode fechar o app. TVs antigas não têm o decodificador de vídeo que isso exige; nelas, use o servidor do PC.

## Quando uma fonte falha

Quando uma fonte falha, o app tenta a próxima da lista. Desligue em Configurações › Se a fonte falhar, tentar a próxima para só ver o aviso. Quando ninguém está mandando a fonte, o player avisa e oferece a próxima.

## Faixa de cenas

Esquerda e direita pausam e abrem uma faixa com cinco quadros acima da barra, como na Netflix. Os quadros acompanham as setas. O vídeo fica pausado enquanto você escolhe: OK assiste dali, Voltar desfaz. Uma TV recente faz os quadros ela mesma; com o servidor do PC, quem faz é o ffmpeg de lá. Ela lê MKV, MP4, AVI, TS, M2TS, MPG, VOB e WebM, com vídeo H.264, HEVC, AV1, VP9, MPEG-1, MPEG-2, XviD ou DivX. Não lê WMV, FLV, RMVB nem vídeo VC-1. Num formato que ela não lê, a faixa não abre e as setas só mudam o tempo: nesse caso, use o servidor do PC. A sincronia da legenda não lê AVI, MPG nem VOB.

![Faixa de cenas](docs/img/faixa-de-cenas.jpg)

## Temas

Os temas do fork web: os seis do Stremio, Cinema, AMOLED, Shinobi, Código e Vila da Folha, com animações opcionais. O tema segue a conta. Temas por link são escolhidos no celular ou no PC.

| Cinema | Shinobi |
| --- | --- |
| ![Tema Cinema](docs/img/tema-cinema.jpg) | ![Tema Shinobi](docs/img/tema-shinobi.jpg) |

## O resto

- Player para o controle: os números pulam para 0-90%, CH+/CH- e as teclas de faixa trocam de episódio ou canal, e as teclas coloridas abrem legendas (vermelho), áudio (verde) e detalhes (azul). Dá para dar outras funções às teclas coloridas em Configurações › Controle remoto.
- Pular abertura, recap e créditos, pelos tempos do TheIntroDB e do IntroDB, pelo áudio (na própria TV ou no serviço local) ou marcando à mão.
- Em Configurações, escolha o idioma da legenda e, se quiser, um segundo idioma nesta TV. O app tenta sincronizar só o primeiro disponível nessa ordem. Se nenhum estiver disponível, a análise aguarda sua escolha no menu de legendas. Ao abrir outro idioma nesse menu, o app aproveita a amostra de áudio do filme quando possível. As legendas aparecem na hora, como estão, e as sincronizadas entram no lugar quando ficam prontas.
- Fontes com etiquetas (qualidade, tamanho, seeders), ordenação por Melhor combinação (qualidade, seeders e se o arquivo acompanha a sua internet) e troca para a próxima quando uma falha (opcional).
- Bandeiras em cada fonte com os idiomas do áudio, lidos do que o addon escreveu. Se ele não diz nada, vale o idioma original do título (Wikidata). Em Configurações › Reprodução dá para pôr as dubladas em português primeiro e mostrar só as que têm áudio ou legenda em português.
- Fontes que só dariam erro ficam de fora: imagem que a TV não decodifica sem um servidor que converta, 4K numa LG Full HD e, com o servidor da própria LG, torrents cujos seeders de agora não dão conta do filme. Dá também para ordenar por mais seeders.
- A hora em que o filme termina, antes de começar e no player.
- Opcional: baixar um trecho antes de começar e limitar a resolução, para o servidor do PC converter para TVs que não dão conta.
- Recomendado para você, a partir do que você assiste, e Semelhantes e Mais do diretor abaixo de cada título.
- Listas Favoritos, Assistir novamente e Abandonei, no menu de cada pôster. O que foi abandonado sai de Continuar assistindo e das recomendações.
- Descobrir com filtros de ano, duração, nota IMDb e assistidos.
- TV ao vivo, busca por voz (Samsung), estatísticas e painel técnico.
- Repetição A-B e quadro a quadro no menu de velocidade.
- Extensões (as mesmas da web) e sincronização de listas, marcações de abertura, filtros, extensões e avatar entre os aparelhos da conta.
- Biblioteca sem conta, salva na TV.

## LG de 2018 e 2019 (webOS 4)

Essas TVs rodam Chrome 53 e têm pouca memória, então usam um pacote próprio, mais leve:

```
node scripts/build-webos.js --webos4   # pacote .ipk em dist-webos4
```

Numa LG 43LK5750 de 2018, a única em que foi testado, a tela inicial abre em 9 s em vez de 27, e o player guarda menos do filme na memória para o webOS não fechar o app. Ele não tem X-Ray nem faixa de cenas: a TV não consegue fazer. As LGs mais novas usam o pacote normal, com tudo.

## Rodar e montar

```
pnpm install
pnpm start                    # http://localhost:8090, no navegador do PC
node scripts/build-tizen.js   # pacote .wgt da Samsung (precisa do Tizen Studio)
node scripts/build-webos.js   # pacote .ipk da LG (precisa da CLI do webOS)
```

Os pacotes de TV usam o `core-legacy/`, que já está no repositório: o núcleo oficial (`@stremio/stremio-core-web` 0.68.0, sem mudança no código) recompilado para navegadores de TV antigos. Não precisa de Rust para gerar os pacotes. Ele só precisa ser refeito quando a versão do `@stremio/stremio-core-web` no `package.json` mudar:

```
# num checkout do stremio-core, na tag da versão instalada (stremio-core-web-v<versão>)
cd stremio-core-web
RUSTFLAGS="-C target-cpu=mvp -C target-feature=+mutable-globals,+nontrapping-fptoint,+bulk-memory,+multivalue,+sign-ext" cargo build --release --target wasm32-unknown-unknown

# aqui
node scripts/build-core-legacy.js <caminho do stremio-core>
```

Precisa do `wasm-bindgen-cli` na mesma versão do pacote publicado e do `wasm-opt` (binaryen) no PATH ou em `WASM_OPT`.

O serviço local (stremio-subgen) é opcional. Sem ele o app funciona, só fica sem Assistir juntos, legendas feitas por pessoas ou por IA e sincronização de listas e marcações entre aparelhos. Aponte o app para ele em Configurações › Serviço local, ou só use o servidor de streaming do PC: o serviço é procurado no mesmo endereço, na porta 7861.

## Legal

Projeto não oficial, sem ligação com a Stremio ou a Smart Code. Não hospeda nem distribui conteúdo. O que você assiste vem dos addons que você instala, e o uso é responsabilidade sua. Os prints mostram filmes em domínio público.

## Licença

GPL-2.0, a mesma do stremio-web. As bibliotecas e os modelos por trás das ferramentas de mídia têm licenças próprias: veja [THIRD_PARTY.md](THIRD_PARTY.md).
