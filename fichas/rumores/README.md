# fichas/rumores

Shorts de rumor de mercado: um arquivo por dia, `fichas/rumores/<dia>.json`, com `"avulso": true`, `id` = `rumor-<dia>`, `publicarEm` = `<dia>` e o campo `rumor` (clube interessado, estágio, veículo, link, data, titular comparado, origem).

Validação: `node tools/validar-fichas.mjs fichas/rumores/<dia>.json`.

Estado (passo 1 da especificação "pauta rumor", em `tecnico/spec-pauta-rumor.md` no projeto do Claude): o schema e o validador já aceitam rumores, mas **o worker e o cérebro ainda não leem esta pasta**. Uma ficha aqui é validada e não vai para render nem para publicação até o passo 2 (horário próprio `HORARIO_RUMOR`, prioridade no render e estado `vencido`).
