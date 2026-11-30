// Uso: npm run cli -- <comando>
//   status | fila | sincronizar | processar | aprovar 2026-w48-07 | aprovar-semana 2026-w48 | rejeitar 2026-w48-07 | publicar | retentar 2026-w48-07 | erro 2026-w48-07
//   vídeo longo: processar-longo | longo [2026-w48] | aprovar_longo 2026-w48 | rejeitar-longo 2026-w48 | longo_retentar 2026-w48
import { aprovar, aprovarSemana, comando, marcarPublicados, processarProximo, publicarAprovados, rejeitar, sincronizar } from "./acoes.mjs";
import { marcarLongosPublicados, processarLongo, publicarLongos, rejeitarLongo, sincronizarLongos } from "./longo.mjs";

const [cmd, arg] = process.argv.slice(2);
const semHtml = (s) => s.replace(/<[^>]+>/g, "");

switch (cmd) {
  case "sincronizar":
    sincronizar();
    break;
  case "processar":
    sincronizar();
    { let n = 0; while (await processarProximo({ forcar: true })) n++; console.log(n ? `${n} processado(s)` : "nada na fila"); }
    break;
  case "aprovar":
    console.log(await aprovar(arg));
    break;
  case "aprovar-semana":
    console.log(semHtml(await aprovarSemana(arg)));
    break;
  case "rejeitar":
    console.log(await rejeitar(arg));
    break;
  case "publicar":
    await publicarAprovados();
    await publicarLongos();
    marcarPublicados();
    marcarLongosPublicados();
    break;
  case "processar-longo":
    sincronizar();
    sincronizarLongos();
    console.log((await processarLongo({ forcar: true })) ? "longo processado" : "nenhum longo na fila (os shorts da semana já foram todos aprovados?)");
    break;
  case "rejeitar-longo":
    console.log(await rejeitarLongo(arg));
    break;
  default:
    console.log(semHtml(await comando(`/${cmd ?? "ajuda"} ${arg ?? ""}`.trim())));
}
