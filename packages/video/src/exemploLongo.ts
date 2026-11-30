// Props de exemplo do LongoScout no Studio: o top 10 da Série B (semana 2026-w49), sem áudio.
import f01 from "../../../fichas/2026-w49/2026-w49-01.json";
import f02 from "../../../fichas/2026-w49/2026-w49-02.json";
import f03 from "../../../fichas/2026-w49/2026-w49-03.json";
import f04 from "../../../fichas/2026-w49/2026-w49-04.json";
import f05 from "../../../fichas/2026-w49/2026-w49-05.json";
import f06 from "../../../fichas/2026-w49/2026-w49-06.json";
import f07 from "../../../fichas/2026-w49/2026-w49-07.json";
import f08 from "../../../fichas/2026-w49/2026-w49-08.json";
import f09 from "../../../fichas/2026-w49/2026-w49-09.json";
import f10 from "../../../fichas/2026-w49/2026-w49-10.json";
import { fichaSchema, type Longo } from "./schema";
import { narracaoAbertura, narracaoEncerramento } from "./textosLongo";

const fichas = [f01, f02, f03, f04, f05, f06, f07, f08, f09, f10].map((f) => fichaSchema.parse(f));

export const exemploLongo: Longo = {
  id: "2026-w49-longo",
  formato: "longo",
  semana: "2026-w49",
  tema: fichas[0].tema,
  musica: "scout-01",
  abertura: { narracao: narracaoAbertura(fichas) },
  fichas,
  encerramento: { narracao: narracaoEncerramento(fichas) },
};
