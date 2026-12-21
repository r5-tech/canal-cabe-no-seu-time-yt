import { config } from "./config.mjs";
import { pautas } from "./db.mjs";
import { fichasAvulsas, fichasDaSemana, fichasRumores, semanasComFichas } from "./fichas.mjs";
import { TEMAS, dataLocal, segundaDaSemana, semanaDe, somarDias, temaDaRotacao } from "./semanas.mjs";
import { ESTADO_SHORT, lerWorker } from "./worker.mjs";

/** Modo diário: Seg #10, Ter #9, Qua #8, Qui #7, Sex #6, Sáb #1, Dom #2 (#5–#3 só no longo). Igual ao worker. */
const DIA_DA_POSICAO = { 10: 0, 9: 1, 8: 2, 7: 3, 6: 4, 1: 5, 2: 6 };

export function diaPrevistoDoShort({ semana, posicao, publicarEm }) {
  if (publicarEm) return publicarEm;
  if (config.publicacao !== "diaria") return segundaDaSemana(semana);
  const off = DIA_DA_POSICAO[posicao];
  return off === undefined ? null : somarDias(segundaDaSemana(semana), off);
}

export function diaPrevistoDoLongo(semana) {
  let d = somarDias(segundaDaSemana(semana), config.longoDia - 1);
  while (config.feriados.includes(d.slice(5))) d = somarDias(d, -1);
  return d;
}

export const horaLocal = (iso) =>
  new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** Um short (do top 10 ou avulso) na agenda: horário real se aprovado, o movido à mão ou o previsto. */
function eventoShort(f, s, w, por) {
  const [rotulo, grupo] = ESTADO_SHORT[s?.status ?? "draft"] ?? [s?.status, "fila"];
  const base = {
    tipo: "short",
    titulo: f.rumor ? `${f.jogador?.nome ?? f.id} · rumor` : f.avulso ? `${f.jogador?.nome ?? f.id} · avulso` : `#${f.posicao} ${f.jogador?.nome ?? f.id}`,
    sub: f.jogador?.clube ?? "",
    rotulo: s ? rotulo : "ficha no repositório",
    grupo: s ? grupo : "fila",
    link: `/ficha/${f.id}`,
    youtube: s?.youtube_id && !s.youtube_id.startsWith("dry-") ? `https://youtube.com/shorts/${s.youtube_id}` : null,
  };
  const movido = w.movidos?.[f.id];
  const publicado = s?.status === "published" || (s?.status === "scheduled" && new Date(s.publish_at) <= new Date());
  if (s?.status !== "so_longo" && !publicado) Object.assign(base, { alvo: f.id });
  const hora = f.rumor ? config.horarioRumor : config.horarioDiario;
  if (s?.publish_at) por(dataLocal(new Date(s.publish_at)), { ...base, iso: s.publish_at, hora: horaLocal(s.publish_at) });
  else if (movido && s?.status !== "so_longo") por(dataLocal(new Date(movido)), { ...base, iso: movido, hora: horaLocal(movido), previsto: true, movido: true });
  else {
    const dia = diaPrevistoDoShort(f);
    if (dia) por(dia, { ...base, iso: new Date(`${dia}T${hora}:00${config.fusoOffset}`).toISOString(), hora, previsto: true });
    else delete base.alvo;
  }
}

/**
 * Tudo o que acontece no canal entre `ini` e `fim` (YYYY-MM-DD, inclusive), por dia.
 * Junta as fontes: o banco do worker (horário real de quem já foi aprovado), as fichas do repositório
 * (dia previsto de quem ainda não foi) e as pautas do cérebro (semanas ainda sem fichas).
 * Devolve { "2026-12-07": [evento, ...] } com evento = { tipo, hora, iso, titulo, sub, grupo, rotulo, link, youtube, alvo? }.
 * `alvo` existe quando dá para mover o item no painel (short com dia próprio ou longo, ainda não publicados).
 */
export function eventosEntre(ini, fim, w = lerWorker()) {
  const dias = {};
  const por = (dia, ev) => {
    if (!dia || dia < ini || dia > fim) return;
    (dias[dia] ??= []).push(ev);
  };
  const shortsW = new Map(w.shorts.map((s) => [s.id, s]));
  const longosW = new Map(w.longos.map((l) => [l.semana, l]));

  // semanas que tocam o intervalo (com folga de uma semana para trás por causa do publicarEm)
  const semanas = new Set();
  for (let d = somarDias(ini, -7); d <= fim; d = somarDias(d, 7)) semanas.add(semanaDe(d));
  semanas.add(semanaDe(fim));
  for (const s of semanasComFichas()) if (s >= semanaDe(somarDias(ini, -14)) && s <= semanaDe(fim)) semanas.add(s);

  for (const semana of [...semanas].sort()) {
    const fichas = fichasDaSemana(semana).filter((f) => !f.erro);
    const pauta = pautas.daSemana(semana);
    const segunda = segundaDaSemana(semana);

    for (const f of fichas) eventoShort(f, shortsW.get(f.id), w, por);

    if (config.longo && (fichas.length || pauta)) {
      const l = longosW.get(semana);
      const rotulos = { draft: "na fila", rendered: "renderizado", in_review: "esperando você", approved: "aprovado", scheduled: "agendado no YouTube", published: "publicado", rejected: "para refazer", erro: "erro" };
      const grupos = { in_review: "revisao", approved: "ok", scheduled: "ok", published: "pub", rejected: "erro", erro: "erro" };
      const ev = {
        tipo: "longo",
        titulo: "Vídeo longo · top 10",
        sub: pauta?.titulo ?? fichas[0]?.tema ?? "",
        rotulo: l ? rotulos[l.status] ?? l.status : "previsto",
        grupo: l ? grupos[l.status] ?? "fila" : "fila",
        link: `/semana/${semana}`,
        youtube: l?.youtube_id && !l.youtube_id.startsWith("dry-") ? `https://youtu.be/${l.youtube_id}` : null,
      };
      const movido = w.movidos?.[`${semana}-longo`];
      const publicado = l?.status === "published" || (l?.status === "scheduled" && new Date(l.publish_at) <= new Date());
      if (!publicado) ev.alvo = `${semana}-longo`;
      if (l?.publish_at) por(dataLocal(new Date(l.publish_at)), { ...ev, iso: l.publish_at, hora: horaLocal(l.publish_at) });
      else if (movido) por(dataLocal(new Date(movido)), { ...ev, iso: movido, hora: horaLocal(movido), previsto: true, movido: true });
      else {
        const dia = diaPrevistoDoLongo(semana);
        por(dia, { ...ev, iso: new Date(`${dia}T${config.longoHorario}:00${config.fusoOffset}`).toISOString(), hora: config.longoHorario, previsto: true });
      }
    }

    // semana sem fichas: a pauta (ou a falta dela) aparece na segunda
    if (!fichas.length && segunda >= dataLocal()) {
      por(segunda, pauta
        ? { tipo: "pauta", titulo: pauta.titulo, sub: TEMAS[pauta.tema] ?? pauta.tema, rotulo: "pauta agendada", grupo: "pauta", link: `/pauta/${pauta.id}` }
        : { tipo: "livre", titulo: "Semana sem pauta", sub: `rotação: ${TEMAS[temaDaRotacao(segunda)]}`, rotulo: "livre", grupo: "livre", link: "/pautas" });
    }
  }
  // shorts avulsos (pauta do dia): a ficha, se já chegou; senão a pauta esperando a rodada do cérebro
  const avulsas = new Map(fichasAvulsas().filter((f) => !f.erro && f.publicarEm).map((f) => [f.publicarEm, f]));
  for (const f of avulsas.values()) eventoShort(f, shortsW.get(f.id), w, por);
  // shorts de rumor: a ficha no dia dela, no HORARIO_RUMOR (ou no horário real, se já aprovado)
  for (const f of fichasRumores().filter((x) => !x.erro && x.publicarEm)) eventoShort(f, shortsW.get(f.id), w, por);
  for (const p of pautas.comDia()) {
    if (avulsas.has(p.dia) || p.status === "publicada") continue;
    por(p.dia, {
      tipo: "pautaDia",
      titulo: p.titulo,
      sub: "short avulso · o cérebro gera na rodada semanal",
      rotulo: "pauta do dia",
      grupo: "pauta",
      link: `/pauta/${p.id}`,
      hora: config.horarioDiario,
      iso: new Date(`${p.dia}T${config.horarioDiario}:00${config.fusoOffset}`).toISOString(),
    });
  }
  // rumores ainda sem ficha: a pauta esperando a tarefa diária de rumores, no HORARIO_RUMOR
  const comFichaRumor = new Set(fichasRumores().filter((f) => !f.erro).map((f) => f.publicarEm));
  for (const p of pautas.rumores()) {
    if (comFichaRumor.has(p.dia) || p.status === "publicada") continue;
    por(p.dia, {
      tipo: "pautaDia",
      titulo: p.titulo,
      sub: "rumor · a tarefa de rumores faz a ficha",
      rotulo: "rumor",
      grupo: "pauta",
      link: `/pauta/${p.id}`,
      hora: config.horarioRumor,
      iso: new Date(`${p.dia}T${config.horarioRumor}:00${config.fusoOffset}`).toISOString(),
    });
  }
  for (const evs of Object.values(dias)) evs.sort((a, b) => (a.hora ?? "").localeCompare(b.hora ?? ""));
  return dias;
}
