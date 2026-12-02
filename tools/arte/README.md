# Arte do jogador

Duas formas de gerar o visual do jogador para os shorts e thumbs.

## 1. Por API de imagem (`gerar-arte.mjs`), em teste

Estiliza uma **foto autorizada** (do clube ou do empresário) no estilo do canal, via [fal.ai](https://fal.ai).

```bash
export FAL_KEY=...            # fal.ai → Dashboard → Keys
# a foto fica em data/ (fora do git; o repo é público)
node tools/arte/gerar-arte.mjs --slug=nene --foto=data/fotos/nene.jpg \
  --credito="Foto: Botafogo-PB / divulgação" \
  --camisa="black and white vertical stripes" --fundo="red, white and black" \
  --estilo=poster-facetado --variacoes=2
```

- Estilos em `estilos.json`: `poster-facetado`, `ilustracao-flat`, `pixel-art`. Para criar outro, basta adicionar uma entrada ao arquivo.
- Saída em `data/arte/<slug>/`: o PNG e um `.json` com modelo, prompt e **crédito** (que vai para a descrição do vídeo).
- `--modo=texto --descricao="..."` gera sem foto, usando o FLUX schnell, que é mais barato. Para jogador pouco conhecido, o resultado **não fica parecido**, então serve só de rascunho.
- `--dry` mostra a requisição sem chamar a API.
- `--modelo=` troca o endpoint do fal (padrão `fal-ai/flux-pro/kontext` no modo foto).

**Regras:**
- Só use foto com autorização por escrito (e-mail serve), do clube, do empresário ou do fotógrafo. Estilizar foto de terceiros continua sendo obra derivada dela.
- O prompt sempre pede camisa sem escudo, sem patrocinador e sem texto.
- A arte vai sempre acompanhada de informação sobre o jogador, nunca de publicidade.

**Custo:** o FLUX Kontext [pro] custa cerca de US$ 0,04 por imagem (preço de set/2026, confira na página do fal). Um short por dia com 2 variações dá menos de US$ 5 por mês.

## 2. Por código, sem API (`codigo/`)

Desenho paramétrico, de graça. Fica como alternativa quando não houver foto autorizada.

```bash
python3 tools/arte/codigo/gerar_sprite.py  tools/arte/codigo/jogadores/nene.json data/arte/nene   # pixel art 64x64, 3 poses
python3 tools/arte/codigo/gerar_retrato.py tools/arte/codigo/jogadores/nene.json data/arte/nene   # retrato geométrico 1080x1920
```

O JSON do jogador define tom de pele, cabelo (`raspado`, `curto`, `alto`, `ondulado`, `careca`), barba (`rala`, `cheia`, `cavanhaque`, `nenhuma`), formato do rosto e cores do uniforme e do fundo. Precisa de Pillow e `rsvg-convert`.

## Próximo passo

Se o teste aprovar, o worker passa a chamar a geração na etapa de preparar: lê `arte.foto` e `arte.credito` da ficha, coloca a arte numa cena do `ShortScout` e o crédito na descrição. Sem foto, usa o sprite.
