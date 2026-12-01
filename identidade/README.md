# Identidade digital — Cabe No Seu Time

Tudo aqui sai do código (`packages/video/src/Identidade.tsx`), com a mesma paleta, as mesmas fontes e a mesma marca dos vídeos (`visual.tsx`). Mudou cor ou fonte lá, regenere:

```bash
cd packages/video && npm run identidade      # PNGs em identidade/png/ (CHROME_PATH=/usr/bin/google-chrome se precisar)
```

## A marca
**Um radar de scout.** O contorno tracejado é o que o seu time precisa; o perfil ciano é o jogador. O tracejado fica inteiro dentro do perfil: ele cabe. É a pergunta do canal em forma de dado. Sem texto, aguenta o avatar pequeno do Shorts e a marca d'água (em tamanho pequeno, só o perfil ciano e a grade).

A cara geral é de **painel de dados**: fundo azul-noite com grade fina e marcas de mira, rótulos em fonte mono (`// TOP 10 DA SÉRIE B`), etiquetas com contorno (`TOP 10 · #1`) e números grandes no acento.

| Arquivo | Onde usar | Tamanho |
|---|---|---|
| `png/avatar-800.png` | Foto do canal (YouTube) e do perfil (Instagram) | 800×800, seguro para o corte redondo |
| `png/banner-youtube-2560x1440.png` | Banner do YouTube | 2560×1440; texto dentro da área segura de 1546×423 (aparece igual no celular) |
| `png/marca-dagua-150.png` | YouTube Studio → Personalização → Marca d'água do vídeo ("Vídeo inteiro") | 150×150, fundo transparente |
| `png/destaque-*.png` | Capas dos destaques do Instagram: top10, sub20, contratos, europa, veredito | 1080×1920, ícone no círculo central |
| `png/folha-da-marca.png` | Referência rápida de cores e fontes | 1600×1000 |

Nos shorts, o acento e o fundo trocam a cada série (`cor` da ficha; veja "Cor de cada série" no README da raiz). A paleta abaixo é a do canal: avatar, banner, vídeo longo e capa do longo.

### Paleta
| Nome | Hex | Uso |
|---|---|---|
| fundo | `#070B18` | fundo de tudo (azul-noite) |
| fundo2 | `#10172C` | cartões, círculos, painéis |
| linha | `#1E2A4A` | grade do fundo, bordas, trilho da barra de progresso |
| acento | `#2DE2E6` | o perfil do radar, o dado que importa, palavra ativa da legenda; usar pouco |
| acento2 | `#8B7CFF` | segunda série de dados, quando um gráfico comparar dois jogadores |
| branco | `#EEF2FA` | títulos e textos |
| cinza | `#8590B0` | apoio, rótulos, o resto da liga nas barras |
| vermelho | `#FF4F6D` | ponto fraco, alerta |
| amarelo | `#FFB23F` | contrato, prazo, aviso |

### Tipografia
- **Barlow Condensed 800**, caixa alta: títulos, nomes e números grandes.
- **IBM Plex Sans** 500/600/700: texto corrido e legenda.
- **IBM Plex Mono** 500/600: rótulos de dado, eixos, etiquetas, tema da semana (`// ...`).

### Regras
- O ciano é só para o dado que importa: no máximo um destaque por tela.
- O "?" do nome fica sempre no acento; o resto do nome em branco.
- Número sempre com fonte (vai na descrição do vídeo); nada de gráfico decorativo com dado inventado.
- Nada de escudo, foto ou logo de clube na marca.

## Textos do canal

**Nome:** Cabe No Seu Time
**@ sugerido (YouTube e Instagram):** `@cabenoseutime` (alternativas, se estiver tomado: `@cabenoseutime.scout`, `@cabenoseutimeoficial`)

**Descrição do YouTube** (cole em Personalização → Informações básicas):
> Scout de futebol que foge do óbvio.
>
> Toda segunda sai um TOP 10: dez jogadores que fogem do óbvio, do #10 ao #1, com números, contexto, o ponto fraco e o veredito. Nos vídeos longos, a análise completa: jogo, contexto e mercado. Sub-20 pra ficar de olho, contratos vencendo, brasileiros escondidos na Europa, o melhor da rodada que ninguém viu.
>
> Aqui não tem lista de manchete. Tem a pergunta que todo diretor de futebol deveria fazer: cabe no seu time?
>
> Todo número vem com fonte na descrição do vídeo.
> 📅 Top 10 toda segunda · 08:00 às 21:30
> 💬 Discorda do veredito? Comenta. Tem um nome pra gente analisar? Manda também.

**Bio do Instagram** (até 150 caracteres):
> Scout de futebol que foge do óbvio ⚽
> Shorts, vídeos longos e TOP 10 toda segunda.
> Cabe no seu time? 👇

**Palavras-chave do canal** (YouTube Studio → Configurações → Canal):
`scout, scout de futebol, mercado da bola, futebol brasileiro, brasileirão, série b, sub-20, jovens promessas, fim de contrato, análise de jogadores, top 10 futebol, cabe no seu time`

**Categoria:** Esportes · **Público:** não é conteúdo para crianças · **País:** Brasil

## Tom de voz
- Fala como scout, não como torcedor: número primeiro, opinião depois.
- Sempre mostra o lado ruim (a cena `pontoFraco` existe por isso).
- Fecha com pergunta, nunca com certeza: "cabe no seu time?".
- Sem clickbait que o vídeo não entrega; o gancho é um número real.

## Checklist de configuração (uma vez)
- [ ] YouTube: avatar, banner, marca d'água, descrição, palavras-chave, @.
- [ ] YouTube: seção "Shorts" e a playlist da semana em destaque na página inicial.
- [ ] Instagram: conta Profissional, avatar, bio, @; criar os destaques com as capas de `png/destaque-*`.
- [ ] Mesmo @ nas duas redes; link do YouTube na bio do Instagram e vice-versa.
