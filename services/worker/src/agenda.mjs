import { config } from "./config.mjs";

const doisDig = (n) => String(n).padStart(2, "0");

const somarDias = (ymd, n) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Data local (YYYY-MM-DD) no fuso configurado. */
const dataLocal = (d) => {
  const [sinal, hh, mm] = config.fusoOffset.match(/([+-])(\d\d):(\d\d)/).slice(1);
  const off = (sinal === "-" ? -1 : 1) * (Number(hh) * 60 + Number(mm));
  const l = new Date(d.getTime() + off * 60_000);
  return `${l.getUTCFullYear()}-${doisDig(l.getUTCMonth() + 1)}-${doisDig(l.getUTCDate())}`;
};

/** Segunda-feira (YYYY-MM-DD) da semana ISO "2026-w48". */
export function segundaDaSemana(semana) {
  const [, ano, sem] = semana.match(/^(\d{4})-w(\d{2})$/).map(Number);
  // 4 de janeiro está sempre na semana 1
  const jan4 = new Date(Date.UTC(ano, 0, 4));
  const diaSemana = jan4.getUTCDay() || 7;
  const seg1 = new Date(jan4.getTime() - (diaSemana - 1) * 86_400_000);
  const seg = new Date(seg1.getTime() + (sem - 1) * 7 * 86_400_000);
  return `${seg.getUTCFullYear()}-${doisDig(seg.getUTCMonth() + 1)}-${doisDig(seg.getUTCDate())}`;
}

/** Semana ISO ("2026-w48") de uma data. */
export function semanaIso(d = new Date()) {
  const [a, m, dd] = dataLocal(d).split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, dd));
  const dia = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dia);
  const ano = t.getUTCFullYear();
  const sem = Math.ceil(((t - Date.UTC(ano, 0, 1)) / 86_400_000 + 1) / 7);
  return `${ano}-w${doisDig(sem)}`;
}

/** Short de rumor (fichas/rumores/<dia>.json): o id é rumor-<dia>. */
export const ehRumor = (s) => String(s?.id ?? "").startsWith("rumor-");

const minutos = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Horários do rumor no dia (ms): HORARIO_RUMOR e, depois dele, de 30 em 30 min até RUMOR_ATE. */
function horariosDoRumor(dia) {
  const lista = [];
  for (let t = minutos(config.horarioRumor); t <= minutos(config.rumorAte); t += 30)
    lista.push(new Date(`${dia}T${doisDig(Math.floor(t / 60))}:${doisDig(t % 60)}:00${config.fusoOffset}`).getTime());
  return lista;
}

/**
 * Horário (ISO UTC) do short de rumor, ou null quando ele venceu.
 * - `moverPara` (movido no painel) manda, se ainda der tempo.
 * - Senão, o primeiro horário livre do dia (`publicarEm`) a partir do HORARIO_RUMOR, até RUMOR_ATE.
 * Rumor envelhece rápido: nunca passa sozinho para o dia seguinte.
 */
export function horarioDoRumor({ publicarEm, moverPara }, ocupados, agora = new Date()) {
  const minimo = agora.getTime() + config.antecedenciaMinHoras * 3_600_000;
  if (moverPara) {
    const t = new Date(moverPara).getTime();
    return t >= minimo ? new Date(t).toISOString() : null;
  }
  if (!publicarEm) return null;
  const ocupadosMs = new Set(ocupados.map((s) => new Date(s).getTime()));
  const t = horariosDoRumor(publicarEm).find((h) => h >= minimo && !ocupadosMs.has(h));
  return t === undefined ? null : new Date(t).toISOString();
}

/** Horários em que cabe short: um por dia no modo diário, os da segunda no modo antigo. */
const horariosDoDia = () => (config.publicacao === "diaria" ? [config.horarioDiario] : config.horarios);

/**
 * Próximo horário livre (ISO UTC) a partir de agora + antecedência mínima,
 * em qualquer dia, nos horários configurados. Usado quando o dia previsto já passou.
 */
export function proximoHorario(ocupados, agora = new Date(), aPartirDe = null) {
  const ocupadosMs = new Set(ocupados.map((s) => new Date(s).getTime()));
  const minimo = agora.getTime() + config.antecedenciaMinHoras * 3_600_000;
  // aPartirDe (YYYY-MM-DD): não adianta o short para antes do dia previsto dele
  const inicio = aPartirDe && aPartirDe > dataLocal(agora) ? aPartirDe : dataLocal(agora);
  const dia = new Date(`${inicio}T12:00:00${config.fusoOffset}`);
  for (let i = 0; i < 400; i++) {
    const d = dataLocal(new Date(dia.getTime() + i * 86_400_000));
    for (const h of horariosDoDia()) {
      const t = new Date(`${d}T${h}:00${config.fusoOffset}`).getTime();
      if (t >= minimo && !ocupadosMs.has(t)) return new Date(t).toISOString();
    }
  }
  throw new Error("sem horário livre nos próximos 400 dias");
}

/**
 * Modo diário: dia de cada posição, contado a partir da segunda (0 = segunda … 6 = domingo).
 * Seg #10, Ter #9, Qua #8, Qui #7, Sex #6 (dia do longo), Sáb #1, Dom #2.
 * #5, #4 e #3 não estão aqui: saem só no vídeo longo.
 */
export const DIA_DA_POSICAO = { 10: 0, 9: 1, 8: 2, 7: 3, 6: 4, 1: 5, 2: 6 };

/** Data (YYYY-MM-DD) prevista para o short, ou null se ele sai só no longo. */
export function diaDoShort({ semana, posicao, publicarEm, moverPara }) {
  if (moverPara) return dataLocal(new Date(moverPara));
  if (publicarEm) return publicarEm;
  if (config.publicacao !== "diaria") return segundaDaSemana(semana);
  const off = DIA_DA_POSICAO[posicao];
  return off === undefined ? null : somarDias(segundaDaSemana(semana), off);
}

/**
 * Horário (ISO UTC) do short, ou null se ele sai só no longo (ou, no rumor, se venceu).
 * - Rumor (id rumor-<dia>): regra própria, em horarioDoRumor.
 * - `moverPara` (ISO, movido no painel) manda em tudo: dia e hora escolhidos à mão.
 * - `publicarEm` na ficha (YYYY-MM-DD) manda: serve para semanas fora do padrão.
 * - Modo diário (padrão): um short por dia no HORARIO_DIARIO, no dia de DIA_DA_POSICAO.
 * - Modo "segunda": os 10 na segunda, o #10 no primeiro horário e o #1 no último.
 * Se o horário já passou (aprovação atrasada) ou está ocupado, cai no próximo horário livre.
 */
export function horarioDoShort(s, ocupados, agora = new Date()) {
  if (ehRumor(s)) return horarioDoRumor(s, ocupados, agora);
  const { semana, posicao, publicarEm, moverPara } = s;
  const dia = diaDoShort({ semana, posicao, publicarEm, moverPara });
  if (!dia) return null;
  let hora;
  if (publicarEm || config.publicacao === "diaria") hora = config.horarioDiario;
  else {
    const n = config.horarios.length;
    hora = config.horarios[Math.max(0, Math.min(n - 1, n - posicao))];
  }
  const t = moverPara ? new Date(moverPara) : new Date(`${dia}T${hora}:00${config.fusoOffset}`);
  const livre = !ocupados.some((o) => new Date(o).getTime() === t.getTime());
  if (livre && t.getTime() >= agora.getTime() + config.antecedenciaMinHoras * 3_600_000) return t.toISOString();
  return proximoHorario(ocupados, agora, dia);
}

export const formatarLocal = (iso) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/** Está dentro da janela de render? ("01-07", "22-06" ou "sempre") */
export function dentroDaJanela(agora = new Date()) {
  if (config.janelaRender === "sempre") return true;
  const [ini, fim] = config.janelaRender.split("-").map(Number);
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).format(agora));
  return ini <= fim ? hora >= ini && hora < fim : hora >= ini || hora < fim;
}

const feriado = (ymd) => config.feriados.includes(ymd.slice(5));

/** Dia (YYYY-MM-DD) do vídeo longo da semana: o dia configurado ou, se for feriado, a véspera. */
export function diaDoLongo(semana) {
  let d = somarDias(segundaDaSemana(semana), config.longoDia - 1);
  while (feriado(d)) d = somarDias(d, -1);
  return d;
}

/**
 * Horário (ISO UTC) do vídeo longo: sexta 18h por padrão. Se a aprovação chegar tarde,
 * vai para o mesmo horário do próximo dia que não seja feriado.
 */
export function horarioDoLongo(semana, agora = new Date(), moverPara = null) {
  const minimo = agora.getTime() + config.antecedenciaMinHoras * 3_600_000;
  // movido no painel: vale o horário escolhido, se ainda der tempo
  if (moverPara && new Date(moverPara).getTime() >= minimo) return new Date(moverPara).toISOString();
  let d = diaDoLongo(semana);
  for (let i = 0; i < 30; i++, d = somarDias(d, 1)) {
    if (i > 0 && feriado(d)) continue;
    const t = new Date(`${d}T${config.longoHorario}:00${config.fusoOffset}`).getTime();
    if (t >= minimo) return new Date(t).toISOString();
  }
  throw new Error(`sem horário para o longo de ${semana}`);
}
