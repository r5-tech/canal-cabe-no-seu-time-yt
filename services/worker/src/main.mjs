import { config, log } from "./config.mjs";
import { kv } from "./db.mjs";
import { aprovar, aprovarSemana, comando, marcarPublicados, processarProximo, publicarAprovados, publicarInstagram, receberAudio, rejeitar, sincronizar, vencerRumores } from "./acoes.mjs";
import { aprovarLongo, marcarLongosPublicados, processarLongo, publicarLongos, rejeitarLongo, sincronizarLongos } from "./longo.mjs";
import * as tg from "./telegram.mjs";
import { botaoArte, receberFoto } from "./arte.mjs";
import { iniciarPainel } from "./painel.mjs";

const INTERVALO_MS = 60_000;
let ocupado = false;

async function ciclo() {
  if (ocupado) return;
  ocupado = true;
  try {
    sincronizar();
    sincronizarLongos();
    await vencerRumores();
    const forcar = kv.get("forcar") === "1";
    if (forcar) kv.set("forcar", "0");
    // processa em sequência enquanto houver trabalho (um short por vez); /render libera a fila toda
    // Instagram primeiro: ele não agenda, então o horário tem que ser respeitado pelo worker
    await publicarInstagram();
    while (await processarProximo({ forcar })) await publicarInstagram();
    await publicarAprovados();
    await publicarInstagram();
    // vídeo longo: só depois dos shorts (o render dele leva dezenas de minutos)
    sincronizarLongos();
    if (await processarLongo({ forcar })) await publicarInstagram();
    await publicarLongos();
    marcarPublicados();
    marcarLongosPublicados();
  } catch (e) {
    log("erro no ciclo:", e);
  } finally {
    ocupado = false;
  }
}

log(
  `worker iniciado · ${config.publicacao === "diaria" ? `1 short por dia às ${config.horarioDiario}` : `horários ${config.horarios.join(", ")}`} · rumor às ${config.horarioRumor} (até ${config.rumorAte}) · janela ${config.janelaRender}${config.instagram ? " · + Instagram" : ""}${config.longo ? ` · longo dia ${config.longoDia} às ${config.longoHorario}` : ""}${config.dryRun ? " · DRY_RUN" : ""}`,
);

tg.escutar({
  aoComando: async (texto) => {
    const r = await comando(texto);
    await tg.enviarMensagem(r);
    if (texto.startsWith("/render")) ciclo();
  },
  aoAudio: async (fileId, legenda, mime) => {
    const r = await receberAudio(fileId, legenda, mime);
    if (r) await tg.enviarMensagem(r);
  },
  aoFoto: async (fileId, legenda) => {
    const r = await receberFoto(fileId, legenda).catch((e) => `⚠️ arte: ${e.message.slice(0, 500)}`);
    if (r) await tg.enviarMensagem(r);
  },
  aoBotao: async (acao, id, messageId) => {
    if (acao === "aok" || acao === "anova" || acao === "ano") {
      const r = await botaoArte(acao, id, messageId).catch((e) => `⚠️ arte: ${e.message.slice(0, 500)}`);
      if (r) await tg.enviarMensagem(r);
      return;
    }
    if (acao === "lok" || acao === "lno") {
      const r = acao === "lok" ? await aprovarLongo(id, messageId) : await rejeitarLongo(id, messageId);
      log(r);
      if (acao === "lok") ciclo();
      return;
    }
    if (acao === "lote") {
      await tg.enviarMensagem(await aprovarSemana(id));
      return ciclo();
    }
    const r = acao === "ok" ? await aprovar(id, messageId) : await rejeitar(id, messageId);
    log(r);
    if (acao === "ok") ciclo();
  },
});

iniciarPainel(() => ciclo());

await ciclo();
setInterval(ciclo, INTERVALO_MS);
