# fichas/rumores

Shorts de rumor de mercado: um arquivo por dia, `fichas/rumores/<dia>.json`, com `"avulso": true`, `id` = `rumor-<dia>`, `publicarEm` = `<dia>` e o campo `rumor` (clube interessado, estágio, veículo, link, data, titular comparado, origem).

Validação: `node tools/validar-fichas.mjs fichas/rumores/<dia>.json`.

Como o worker trata o rumor (passo 2 da especificação "pauta rumor", em `tecnico/spec-pauta-rumor.md` no projeto do Claude):

- **Render:** fura a fila, roda mesmo fora da `JANELA_RENDER` e mesmo com a revisão cheia (só o `/pausar` segura).
- **Publicação:** no `HORARIO_RUMOR` (13:00) do `publicarEm`. Se perder, o primeiro horário livre de 30 em 30 min até `RUMOR_ATE` (21:30), **no mesmo dia**.
- **Vencido:** sem horário no dia, o rumor vira `vencido` e o Telegram avisa. Para soltar em outro dia, mova pelo painel (📆) ou mude o `publicarEm` da ficha; ele volta para a fila.
- Fora do vídeo longo e da playlist da semana, como o avulso. Etiqueta "RUMOR" no vídeo; título padrão "<clube> quer <jogador>: cabe no seu time?" (enquanto o estágio não for `oficial`) e a fonte do rumor na primeira linha da descrição.

Pedido: `/rumor <link> [observação]` no Telegram ou o formulário "Rumores" na página Pautas do painel. O pedido entra na lista `rumores` do `cerebro/agenda.json`, com o link em `pauta.fonteUrl`. Quem escreve a ficha aqui é a tarefa diária de rumores (`cerebro/PROMPT-RUMOR.md`, passo 4); até ela existir, a ficha é feita à mão ou pedindo ao Claude.
