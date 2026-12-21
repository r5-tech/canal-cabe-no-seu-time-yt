// Mover um short ou o vídeo longo na agenda (pedido do painel).
// O horário escolhido fica no kv (`mover:<alvo>`) e vale para sempre: antes da aprovação, é ele que
// horarioDoShort/horarioDoLongo usam; se já foi aprovado, muda o publish_at; se já está agendado no
// YouTube, reagenda lá também (o Instagram sai junto, porque segue o publish_at).
import fs from "node:fs";
import { diaDoShort, formatarLocal, horarioDoShort } from "./agenda.mjs";
import { config, log } from "./config.mjs";
import { kv, lg, movidoPara, rotulo, sh } from "./db.mjs";
import { caminhoVideo, lerFicha } from "./etapas.mjs";
import * as tg from "./telegram.mjs";
import * as yt from "./youtube.mjs";

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const ms = (iso) => new Date(iso).getTime();
const FIXOS = ["approved", "scheduled", "published"];

const publicarEmDe = (e) => {
  try {
    return lerFicha(e.arquivo).publicarEm;
  } catch {
    return undefined;
  }
};

/** Horário em que o short sai hoje (real, se aprovado; o previsto, se não), ou null se sai só no longo. */
export function horarioAtual(e) {
  if (e.status === "so_longo") return null;
  if (FIXOS.includes(e.status)) return e.publish_at;
  // agora = 1970: o horário "de calendário", sem empurrar para o próximo livre
  return horarioDoShort({ ...e, publicarEm: publicarEmDe(e), moverPara: movidoPara(e.id) }, [], new Date(0));
}

/** Grava o horário novo e propaga para o banco e o YouTube conforme o estado. */
async function aplicar(e, iso) {
  if (e.status === "scheduled" && e.youtube_id) await yt.reagendar(e.youtube_id, iso);
  kv.set(`mover:${e.id}`, iso);
  if (FIXOS.includes(e.status)) sh.atualizar(e.id, { publish_at: iso });
  // rumor vencido movido para outro horário: volta para a revisão (ou para a fila, se o vídeo não existe mais)
  if (e.status === "vencido") sh.atualizar(e.id, { status: fs.existsSync(caminhoVideo(e.id)) ? "rendered" : "draft", tentativas: 0, erro: null });
}

function validarHorario(iso) {
  const t = ms(iso);
  if (!Number.isFinite(t)) return "data inválida";
  const minimo = Date.now() + config.antecedenciaMinHoras * 3_600_000;
  if (t < minimo) return `escolha um horário a partir de ${formatarLocal(new Date(minimo).toISOString())}`;
  if (t > Date.now() + 365 * 86_400_000) return "no máximo um ano para frente";
  return null;
}

/** Move um short. Com `trocar`, quem estiver no horário de destino vai para o horário atual deste. */
export async function moverShort(id, iso, { trocar = false, via = "painel" } = {}) {
  const e = sh.get(id);
  if (!e) return `⚠️ ${id} ainda não chegou ao worker (ele lê as fichas a cada ciclo; tente em um minuto)`;
  if (e.status === "so_longo" || !diaDoShort({ ...e, publicarEm: publicarEmDe(e) }))
    return `⚠️ ${rotulo(e)} sai só no vídeo longo, não tem dia próprio`;
  if (e.status === "published" || (e.status === "scheduled" && ms(e.publish_at) <= Date.now()))
    return `⚠️ ${rotulo(e)} ${id} já foi publicado`;
  const invalido = validarHorario(iso);
  if (invalido) return `⚠️ ${invalido}`;
  iso = new Date(iso).toISOString();

  const origem = horarioAtual(e);
  if (origem && ms(origem) === ms(iso)) return `⚠️ ${rotulo(e)} já está em ${formatarLocal(iso)}`;
  const outro = sh.todos().find((o) => o.id !== id && (() => {
    const h = horarioAtual(o);
    return h && ms(h) === ms(iso);
  })());

  let extra = "";
  if (outro) {
    if (!trocar) return `⚠️ ${formatarLocal(iso)} já é do ${rotulo(outro)} ${outro.id}. Marque "trocar" para ele ir para o horário atual do ${rotulo(e)}.`;
    if (outro.status === "published") return `⚠️ ${formatarLocal(iso)} é do ${rotulo(outro)} ${outro.id}, que já foi publicado`;
    if (!origem || validarHorario(origem))
      return `⚠️ o horário atual do ${rotulo(e)} já passou, então não dá para trocar: mova o ${rotulo(outro)} antes para outro dia`;
    await aplicar(outro, origem);
    extra = ` · ${rotulo(outro)} ${outro.id} foi para ${formatarLocal(origem)}`;
  }
  await aplicar(e, iso);

  const noYt = e.status === "scheduled" ? " (reagendado no YouTube)" : "";
  log(`[${id}] movido para ${iso}${outro ? ` (troca com ${outro.id})` : ""}`);
  await tg
    .enviarMensagem(`📆 <b>${rotulo(e)}</b> ${esc(id)} movido${via ? ` pelo ${via}` : ""} para ${formatarLocal(iso)}${noYt}${esc(extra)}`)
    .catch((err) => log("aviso: Telegram:", err.message));
  return `📆 ${rotulo(e)} ${id} → ${formatarLocal(iso)}${noYt}${extra}`;
}

/** Move o vídeo longo da semana. */
export async function moverLongo(semana, iso, { via = "painel" } = {}) {
  const l = lg.get(semana);
  if (l && (l.status === "published" || (l.status === "scheduled" && ms(l.publish_at) <= Date.now())))
    return `⚠️ o longo de ${semana} já foi publicado`;
  const invalido = validarHorario(iso);
  if (invalido) return `⚠️ ${invalido}`;
  iso = new Date(iso).toISOString();
  if (l?.status === "scheduled" && l.youtube_id) await yt.reagendar(l.youtube_id, iso);
  kv.set(`mover:${semana}-longo`, iso);
  if (l && FIXOS.includes(l.status)) lg.atualizar(semana, { publish_at: iso });

  const noYt = l?.status === "scheduled" ? " (reagendado no YouTube)" : "";
  log(`[${semana}-longo] movido para ${iso}`);
  await tg
    .enviarMensagem(`📆 Vídeo longo de <b>${semana}</b> movido${via ? ` pelo ${via}` : ""} para ${formatarLocal(iso)}${noYt}`)
    .catch((err) => log("aviso: Telegram:", err.message));
  return `📆 longo ${semana} → ${formatarLocal(iso)}${noYt}`;
}
