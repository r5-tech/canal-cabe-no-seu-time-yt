import { diaPrevistoDoShort, eventosEntre, horaLocal } from "./calendario.mjs";
import { config } from "./config.mjs";
import { META_PALAVRAS, arquivoDaFicha, fichasAvulsas, fichasDaSemana, fichasRumores, rotuloFicha, semanasComFichas } from "./fichas.mjs";
import { avisos, esc, formSugerir, pagina, ROTULO_STATUS } from "./html.mjs";
import { num } from "./resumo.mjs";
import { TEMAS, dataLocal, formatarDia, segundaDaSemana, semanaDe, somarDias } from "./semanas.mjs";
import { telegramConfigurado } from "./telegram.mjs";
import { urlPainel } from "./tunel.mjs";
import { ESTADO_SHORT } from "./worker.mjs";

const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const NOME_DIA = (ymd) => DIAS_SEMANA[(new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const quando = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");
const badge = (grupo, rotulo) => `<span class="badge b-${grupo}">${esc(rotulo)}</span>`;

function linhaEvento(e) {
  const icone = { short: "📱", longo: "🎞", pauta: "🧠", pautaDia: "🧠", livre: "·" }[e.tipo];
  return `<li><span class="hora">${e.hora ?? ""}</span><span>${icone} <a href="${e.link}">${esc(e.titulo)}</a>
    ${e.sub ? `<span class="data"> · ${esc(e.sub)}</span>` : ""}</span>
    ${badge(e.grupo, e.previsto ? `${e.rotulo} · previsto` : e.rotulo)}
    ${e.youtube ? `<a href="${esc(e.youtube)}" target="_blank" rel="noopener">YouTube ↗</a>` : ""}
    ${e.alvo ? `<a href="/mover/${esc(e.alvo)}">📆 mover</a>` : ""}</li>`;
}

// ───────────────────────── Hoje ─────────────────────────
export function paginaHoje(s, agenda, flash) {
  const v = s.views;
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(s.hoje, i));
  const alertas = [];
  if (s.emRevisao.length)
    alertas.push(`<div class="card alerta"><b>👀 ${s.emRevisao.length} short(s) esperando sua aprovação</b>
      <p class="desc">${s.emRevisao.map((x) => `#${x.posicao} ${x.id}`).join(" · ")}</p><div class="acoes"><a class="botao" href="/aprovar">Assistir e aprovar</a></div></div>`);
  for (const l of s.longosRevisao)
    alertas.push(`<div class="card alerta"><b>🎞 Vídeo longo de ${l.semana} esperando aprovação</b><div class="acoes"><a class="botao" href="/aprovar">Assistir e aprovar</a></div></div>`);
  for (const e of s.erros)
    alertas.push(`<div class="card alerta erro"><b>⚠️ ${esc(e.id)}</b> <span class="badge b-erro">${e.tipo}</span><p class="desc">${esc((e.msg ?? "").slice(0, 300))}</p></div>`);
  for (const sem of s.semPauta)
    alertas.push(`<div class="card alerta"><b>🧠 Semana de ${formatarDia(sem.segunda)} sem pauta</b>
      <p class="desc">A tarefa de sábado vai escolher sozinha (rotação: ${esc(sem.temaDaRotacaoNome)}). <a href="/pautas">Agendar uma pauta</a></p></div>`);
  if (s.pausado) alertas.push(`<div class="card alerta"><b>⏸ Render pausado</b><p class="desc">Mande /retomar no Telegram.</p></div>`);
  if (!s.workerOk) alertas.push(`<div class="card alerta erro"><b>Sem dados do worker</b><p class="desc">Não achei ou não consegui ler <code>data/worker.db</code>.</p></div>`);

  const kpis = [
    [num(s.emRevisao.length + s.longosRevisao.length), "esperando aprovação"],
    [num(s.filaRender), "na fila de render"],
    [num(s.filaSugestoes), "pautas na fila de sugestões"],
    v.canal ? [num(v.ganhoCanal7d), "views do canal em 7 dias"] : [v.configurado ? "—" : "off", "views (YouTube)"],
  ];
  const livres = agenda.semanas.filter((x) => !x.pauta);
  return pagina(
    "Hoje",
    `<h1>${NOME_DIA(s.hoje)}, ${formatarDia(s.hoje)}</h1><p class="sub">Tudo o que precisa da sua atenção no canal.</p>
    ${avisos(flash)}
    <div class="grade">${kpis.map(([n, r]) => `<div class="card kpi"><div class="v">${n}</div><div class="r">${r}</div></div>`).join("")}</div>
    <h2>Pendências</h2>${alertas.length ? alertas.join("") : `<p class="vazio">Nada pendente. ✅</p>`}
    <h2>Próximos 7 dias</h2>
    <div class="card"><ul class="lista">${dias
      .map((d) => {
        const evs = s.eventos[d] ?? [];
        return `<li style="display:block"><b>${NOME_DIA(d)} ${formatarDia(d)}</b>${d === s.hoje ? ' <span class="badge b-pauta">hoje</span>' : ""}
          ${evs.length ? `<ul class="lista">${evs.map(linhaEvento).join("")}</ul>` : `<div class="vazio">nada publica</div>`}</li>`;
      })
      .join("")}</ul></div>
    <h2>Ideia nova?</h2>${formSugerir(livres)}`,
    "/",
  );
}

// ───────────────────────── Agenda ─────────────────────────
export function paginaAgenda(mesParam, flash) {
  const hoje = dataLocal();
  const [ano, mes] = /^\d{4}-\d{2}$/.test(mesParam ?? "") ? mesParam.split("-").map(Number) : hoje.split("-").map(Number).slice(0, 2);
  const primeiro = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const inicio = somarDias(primeiro, -((new Date(`${primeiro}T12:00:00Z`).getUTCDay() + 6) % 7));
  const fim = somarDias(ultimo, (7 - new Date(`${ultimo}T12:00:00Z`).getUTCDay()) % 7);
  const eventos = eventosEntre(inicio, fim);
  const mesAnt = new Date(Date.UTC(ano, mes - 2, 1)).toISOString().slice(0, 7);
  const mesProx = new Date(Date.UTC(ano, mes, 1)).toISOString().slice(0, 7);

  // dia sem short numa semana que já tem fichas (ou que já passou da rodada do cérebro): cabe uma pauta do dia
  const comFichas = new Set(semanasComFichas());
  const livreParaPauta = (d) =>
    d > hoje && comFichas.has(semanaDe(d)) && !(eventos[d] ?? []).some((e) => e.tipo === "short" || e.tipo === "pautaDia");
  const maisPauta = (d) => `<a class="mais" href="/pauta-do-dia?dia=${d}" title="propor uma pauta para um short avulso neste dia">+ pauta do dia</a>`;
  const celulas = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) {
    const evs = eventos[d] ?? [];
    const cls = ["dia", d.slice(0, 7) !== primeiro.slice(0, 7) ? "fora" : "", d === hoje ? "hoje" : ""].join(" ");
    celulas.push(`<div class="${cls}"><div class="num">${Number(d.slice(8))}</div>${evs
      .map((e) => {
        const ev = `<a class="ev g-${e.grupo}${e.previsto ? " previsto" : ""}" href="${e.link}" title="${esc(`${e.hora ?? ""} ${e.titulo} · ${e.sub} · ${e.rotulo}${e.previsto ? " (previsto)" : ""}${e.movido ? " · movido à mão" : ""}`)}">${e.tipo === "longo" ? "🎞 " : e.tipo === "pauta" || e.tipo === "pautaDia" ? "🧠 " : ""}${esc(e.titulo)}</a>`;
        return e.alvo ? `<div class="evl">${ev}<a class="mv" href="/mover/${esc(e.alvo)}" title="mover para outro dia">📆</a></div>` : ev;
      })
      .join("")}${livreParaPauta(d) ? maisPauta(d) : ""}</div>`);
  }
  const diasLista = new Set(Object.keys(eventos));
  for (let d = primeiro; d <= ultimo; d = somarDias(d, 1)) if (livreParaPauta(d)) diasLista.add(d);
  const lista = [...diasLista]
    .filter((d) => d.slice(0, 7) === primeiro.slice(0, 7))
    .sort()
    .map((d) => `<div class="card"><b>${NOME_DIA(d)} ${formatarDia(d)}</b>${d === hoje ? ' <span class="badge b-pauta">hoje</span>' : ""}<ul class="lista">${(eventos[d] ?? []).map(linhaEvento).join("")}</ul>${livreParaPauta(d) ? maisPauta(d) : ""}</div>`)
    .join("");
  const legenda = [["revisao", "esperando você"], ["ok", "aprovado/agendado"], ["pub", "publicado"], ["erro", "erro"], ["pauta", "pauta sem fichas"], ["fila", "em produção"]]
    .map(([g, t]) => badge(g, t))
    .join(" ");
  return pagina(
    "Agenda",
    `<div class="topo"><h1>Agenda · ${MESES[mes - 1]} de ${ano}</h1>
      <span class="acoes"><a class="botao sec" href="/agenda?mes=${mesAnt}">←</a><a class="botao sec" href="/agenda">hoje</a><a class="botao sec" href="/agenda?mes=${mesProx}">→</a></span></div>
    ${avisos(flash)}
    <p class="sub">Shorts às ${config.horarioDiario}, vídeo longo ${DIAS_SEMANA[config.longoDia - 1].toLowerCase()} às ${config.longoHorario}. Em itálico: data prevista (ainda não aprovado). 📆 move para outro dia ou troca com outro short. Dia sem short: "+ pauta do dia" pede um short avulso ao cérebro. ${legenda}</p>
    <div class="cal-grade"><div class="cal">${DIAS_SEMANA.map((d) => `<div class="cab">${d}</div>`).join("")}${celulas.join("")}</div></div>
    <div class="so-celular">${lista || `<p class="vazio">Nada neste mês.</p>`}</div>`,
    "/agenda",
  );
}

// ───────────────────────── Arte na capa ─────────────────────────
/**
 * A arte do jogador em quadrinho (Nano Banana) na capa do short: mandar a foto, ver a prévia, usar ou gerar outra.
 * `a` vem do worker (estadoArte); `capaAtual` é a versão (mtime) da capa em data/out, para furar o cache.
 */
export function paginaArte(id, a, capaAtual, flash) {
  const gerando = a?.estado === "gerando";
  const botao = (acao, rotulo, cls = "") =>
    `<form class="inline" method="post" action="/arte/${esc(id)}/acao"><input type="hidden" name="acao" value="${acao}"><button${cls ? ` class="${cls}"` : ""}>${rotulo}</button></form>`;
  const capa = capaAtual ? `<div><img src="/midia/${esc(id)}.thumb.jpg?v=${capaAtual}" alt="capa atual"><p class="desc">Capa atual${a?.aprovada ? " (com arte)" : ""}</p></div>` : "";
  const candidata = a?.candidata
    ? `<div><img src="/arte-previa/${esc(id)}.jpg?v=${a.candidata}" alt="capa com a arte nova"><p class="desc">Com a arte nova</p></div>`
    : "";
  const corpo = !a || a.erro && !a.id
    ? `<div class="msg erro">Não consegui falar com o worker: ${esc(a?.erro ?? "sem resposta")}</div>`
    : `${!a.chave ? `<div class="msg erro">Falta a <code>GEMINI_API_KEY</code> em <code>services/worker/.env</code> (chave do Google AI Studio). Depois: <code>docker compose up -d worker</code>.</div>` : ""}
    ${gerando ? `<div class="card alerta"><b>🎨 Gerando a arte…</b><p class="desc">Leva até 1 minuto. Esta página se atualiza sozinha.</p></div>` : ""}
    ${a.estado === "erro" ? `<div class="msg erro">${esc(a.erro)}</div>` : ""}
    ${capa || candidata ? `<div class="arte-grade" style="max-width:700px">${capa}${candidata}</div>` : ""}
    ${a.candidata && !gerando ? `<div class="acoes">${botao("usar", "✅ Usar na capa")}${botao("outra", "🔁 Outra versão", "sec")}${botao("sem", "❌ Descartar", "sec")}</div>
      <p class="desc">${a.noYoutube ? "O vídeo já subiu: usar troca a capa no YouTube na hora." : "A capa nova vai junto no upload."}</p>` : ""}
    ${!gerando ? `<h2>${a.foto ? "Mandar outra foto" : "Mandar a foto do jogador"}</h2>
    <form class="card" method="post" action="/arte/${esc(id)}/foto" enctype="multipart/form-data">
      <input type="file" name="foto" accept="image/jpeg,image/png,image/webp" required>
      <ul class="desc"><li>de frente, rosto nítido, sem óculos escuros nem boné</li><li>pode ser a arte de apresentação do clube: o rosto é recortado e o escudo e os patrocinadores ficam de fora</li><li>JPG, PNG ou WebP, até 15 MB (foto de iPhone em HEIC: exporte como JPG)</li></ul>
      <div class="acoes"><button${a.chave ? "" : " disabled"}>🎨 Gerar a arte</button></div>
    </form>` : ""}
    ${a.aprovada && !gerando ? `<p>${botao("tirar", "↩️ Tirar a arte e voltar para a capa de sempre", "perigo")}</p>` : ""}
    <p class="desc">A foto e a arte ficam só no servidor (<code>data/arte/</code>), nunca no repositório. A IA pode recusar gerar a partir de uma pessoa real: aí a capa continua a de sempre.</p>`;
  return pagina(
    `Arte · ${a?.jogador ?? id}`,
    `<p class="sub"><a href="/aprovar">← aprovar</a> · <a href="/ficha/${esc(id)}">ficha</a></p>
    <h1>🎨 Arte na capa · ${esc(a?.jogador ?? id)}</h1>
    <p class="sub">O jogador em quadrinho (Nano Banana), com a camisa na cor da série, na capa "hero" do short. O mesmo que o /arte do Telegram.</p>
    ${avisos(flash)}${corpo}`,
    "/aprovar",
    gerando ? { recarregar: 4 } : {},
  );
}

// ───────────────────────── Mover ─────────────────────────
/**
 * Mover um short ou o longo. `ev` é o evento atual (de eventosEntre), `dias` os próximos dias com o que já
 * tem em cada um, para escolher com um clique ("mover para cá" ou "trocar com #X").
 */
export function paginaMover(alvo, ev, dias, flash) {
  const longo = alvo.endsWith("-longo");
  const voltarPara = ev ? `/agenda?mes=${dataLocal(new Date(ev.iso)).slice(0, 7)}` : "/agenda";
  if (!ev)
    return pagina("Mover", `<h1>Mover</h1>${avisos(flash)}<div class="msg erro">Não achei ${esc(alvo)} na agenda dos próximos meses (já publicado ou sem dia próprio?).</div><p><a href="/agenda">← agenda</a></p>`, "/agenda");
  const hora = ev.hora;
  const diaAtual = dataLocal(new Date(ev.iso));
  const estado = ev.previsto ? (ev.movido ? "movido à mão, ainda não aprovado" : "previsto, ainda não aprovado") : ev.rotulo;
  const formDia = (dia, rotulo, trocar = false) =>
    `<form method="post" action="/mover/${esc(alvo)}"><input type="hidden" name="dia" value="${dia}"><input type="hidden" name="hora" value="${esc(hora)}">${trocar ? '<input type="hidden" name="trocar" value="1">' : ""}<button class="sec">${rotulo}</button></form>`;
  const linhas = dias
    .filter(([d]) => d !== diaAtual)
    .map(([d, evs]) => {
      const mesmos = evs.filter((x) => x.tipo === (longo ? "longo" : "short"));
      const ocupante = !longo && mesmos.find((x) => x.hora === hora);
      const acao = ocupante
        ? ocupante.alvo
          ? formDia(d, `⇄ Trocar com ${esc(ocupante.titulo.split(" ")[0])}`, true)
          : `<span class="ocup">ocupado</span>`
        : formDia(d, "Mover para cá");
      const quem = evs.filter((x) => x.tipo === "short" || x.tipo === "longo").map((x) => `${x.tipo === "longo" ? "🎞 " : ""}${esc(x.titulo)}${x.previsto ? "*" : ""}`).join(", ");
      return `<li><span class="hora" style="min-width:90px">${NOME_DIA(d)} ${formatarDia(d)}</span><span class="ocup">${quem || "livre"}</span>${acao}</li>`;
    })
    .join("");
  return pagina(
    `Mover ${ev.titulo}`,
    `<p class="sub"><a href="${voltarPara}">← agenda</a></p>
    <h1>📆 Mover ${longo ? `o vídeo longo de ${esc(alvo.slice(0, 8))}` : esc(ev.titulo)}</h1>
    ${avisos(flash)}
    <div class="card"><p>Agora: <b>${NOME_DIA(diaAtual)} ${formatarDia(diaAtual)}, ${esc(hora)}</b> · ${esc(estado)}</p>
    <p class="desc">${ev.grupo === "ok" && !ev.previsto ? "Já está aprovado: o horário muda na hora e, se já subiu, é reagendado no YouTube (o Instagram vai junto)." : "Ainda não foi aprovado: quando você aprovar, ele é agendado no horário escolhido aqui."}</p>
    <form class="mover-form" method="post" action="/mover/${esc(alvo)}">
      <input type="date" name="dia" value="${diaAtual}" min="${dataLocal()}" required>
      <input type="time" name="hora" value="${esc(hora)}" required>
      ${longo ? "" : `<label><input type="checkbox" name="trocar" value="1"> trocar se o horário for de outro short</label>`}
      <button>📆 Mover</button>
    </form></div>
    <h2>Próximos dias às ${esc(hora)}</h2>
    <div class="card"><ul class="lista dias-livres">${linhas}</ul><p class="desc">* previsto (ainda não aprovado)</p></div>`,
    "/agenda",
  );
}

// ───────────────────────── Produção ─────────────────────────
function contagem(shortsDaSemana) {
  const c = {};
  for (const s of shortsDaSemana) {
    const [rot, g] = ESTADO_SHORT[s.status] ?? [s.status, "fila"];
    c[g] = (c[g] ?? 0) + 1;
  }
  return c;
}

export function paginaProducao(w, pautas) {
  const semanas = semanasComFichas();
  const linhas = semanas.map((sem) => {
    const fichas = fichasDaSemana(sem);
    const shorts = w.shorts.filter((s) => s.semana === sem);
    const c = contagem(shorts);
    const l = w.longos.find((x) => x.semana === sem);
    const p = pautas.daSemana(sem);
    const resumo = [
      c.revisao && badge("revisao", `${c.revisao} esperando você`),
      c.erro && badge("erro", `${c.erro} com erro`),
      c.fila && badge("fila", `${c.fila} na fila`),
      c.ok && badge("ok", `${c.ok} aprovados`),
      c.pub && badge("pub", `${c.pub} publicados`),
      !shorts.length && badge("fila", "o worker ainda não leu"),
    ]
      .filter(Boolean)
      .join(" ");
    return `<div class="card"><div class="topo"><span><a class="sem" href="/semana/${sem}">${sem}</a> <span class="data">· segunda ${formatarDia(segundaDaSemana(sem))}</span></span>
      ${l ? badge(l.status === "published" ? "pub" : l.status === "in_review" ? "revisao" : l.status === "erro" ? "erro" : "ok", `longo: ${l.status}`) : ""}</div>
      <div class="tit">${esc(p?.titulo ?? fichas.find((f) => f.tema)?.tema ?? "")}</div>
      <p class="desc">${fichas.length} ficha(s) · ${fichas.filter((f) => f.erro).length ? `<span style="color:var(--erro)">${fichas.filter((f) => f.erro).length} com JSON inválido</span> · ` : ""}${resumo}</p></div>`;
  });
  return pagina(
    "Produção",
    `<h1>Produção</h1><p class="sub">Cada semana com as fichas que o cérebro de sábado entregou e o estado de cada short no worker.</p>
    ${linhas.join("") || `<p class="vazio">Nenhuma semana em fichas/.</p>`}
    ${blocoAvulsosProducao(w)}
    ${blocoAvulsosProducao(w, fichasRumores(), "Shorts de rumor")}`,
    "/producao",
  );
}

/** Shorts avulsos (pauta do dia) ou de rumor na Produção: um por linha, do mais novo para o mais antigo. */
function blocoAvulsosProducao(w, fichas = fichasAvulsas(), titulo = "Shorts avulsos") {
  const lista = [...fichas].reverse();
  if (!lista.length) return "";
  const shorts = new Map(w.shorts.map((s) => [s.id, s]));
  return `<h2>${titulo}</h2><div class="card"><ul class="lista">${lista
    .map((f) => {
      if (f.erro) return `<li><b>${esc(f.id)}</b>: JSON inválido · <code>${esc(f.erro)}</code></li>`;
      const s = shorts.get(f.id);
      const [rot, g] = s ? ESTADO_SHORT[s.status] ?? [s.status, "fila"] : ["worker ainda não leu", "fila"];
      return `<li><span class="hora" style="min-width:90px">${f.publicarEm ? `${NOME_DIA(f.publicarEm)} ${formatarDia(f.publicarEm)}` : "—"}</span><span><a href="/ficha/${esc(f.id)}">${esc(f.jogador?.nome ?? f.id)}</a><span class="data"> · ${esc(f.tema ?? "")}</span></span>${badge(g, rot)}</li>`;
    })
    .join("")}</ul></div>`;
}

// ───────────────────────── Pauta do dia ─────────────────────────
/** Propor uma pauta para um dia sem short: vira um short avulso que o cérebro gera na rodada semanal. */
export function paginaPautaDia(dia, existente, flash) {
  const hoje = dataLocal();
  const valido = /^\d{4}-\d{2}-\d{2}$/.test(dia ?? "");
  const faltam = valido ? Math.round((Date.parse(`${dia}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000) : null;
  const aviso =
    faltam != null && faltam < 8
      ? `<div class="msg erro">Faltam ${faltam} dia(s). O cérebro gera as fichas uma vez por semana e o vídeo ainda precisa de render e da sua aprovação: talvez não dê tempo. Se a rodada já passou, peça a ficha direto ao Claude.</div>`
      : "";
  return pagina(
    "Pauta do dia",
    `<p class="sub"><a href="/agenda${valido ? `?mes=${dia.slice(0, 7)}` : ""}">← agenda</a></p>
    <h1>🧠 Pauta do dia${valido ? ` · ${NOME_DIA(dia)} ${formatarDia(dia)}` : ""}</h1>
    <p class="sub">Um short avulso: um jogador, mesma estrutura do top 10 (gancho, números, ponto fraco, "cabe no seu time?"), sem "#N" e fora do vídeo longo. Sai às ${esc(config.horarioDiario)} do dia escolhido, depois que você aprovar. O cérebro faz a ficha na rodada semanal.</p>
    ${avisos(flash)}${aviso}
    ${existente ? `<div class="card"><b>Este dia já tem a pauta <a href="/pauta/${existente.id}">#${existente.id}</a></b><p class="desc">${esc(existente.titulo)}</p></div>` : `<form class="card" method="post" action="/pautas/dia">
      <label for="dia">Dia</label><input type="date" id="dia" name="dia" value="${valido ? dia : ""}" min="${somarDias(hoje, 1)}" required>
      <label for="titulo">Pauta</label>
      <input type="text" id="titulo" name="titulo" required maxlength="120" placeholder="O lateral do Remo que o Flamengo monitora">
      <label for="tema">Tema</label><select id="tema" name="tema">${Object.entries(TEMAS).map(([k, v]) => `<option value="${k}"${k === "livre" ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>
      <label for="descricao">Detalhes para o cérebro (opcional)</label>
      <textarea id="descricao" name="descricao" maxlength="1000" placeholder="Nome do jogador, se já tiver um; recorte; o que evitar..."></textarea>
      <div class="acoes"><button>Salvar pauta do dia</button></div>
    </form>`}`,
    "/agenda",
  );
}

/** 🗣 Pronúncia da semana: os nomes de todas as fichas, para conferir de uma vez antes de o worker narrar. */
function blocoVozSemana(sem, vozSemana) {
  if (!vozSemana?.porFicha.length) return "";
  const novos = new Map(); // nome -> fichas
  const usados = new Map();
  const estrangeiros = new Set(vozSemana.porFicha.flatMap(({ info }) => info.estrangeiros));
  for (const { f, info } of vozSemana.porFicha) {
    for (const n of info.nomes) if (!info.usados.some((u) => u.grafia === n)) novos.set(n, [...(novos.get(n) ?? []), f]);
    for (const u of info.usados) usados.set(u.grafia, u.fala);
  }
  const todos = [...[...novos.keys()].sort((a, b) => estrangeiros.has(b) - estrangeiros.has(a)), ...usados.keys()];
  const chip = ([n, fs]) => `${esc(n)} <span class="data">(${fs.map((f) => `<a href="/ficha/${f.id}#voz">#${f.posicao}</a>`).join(" ")})</span>`;
  return `<div class="card${estrangeiros.size ? " alerta" : ""}" id="voz"><h3>🗣 Pronúncia da semana</h3>
    ${listaNovos([...novos.keys()], [...estrangeiros], (n) => chip([n, novos.get(n)]))}
    ${usados.size ? `<details><summary>${usados.size} nomes já no dicionário</summary><p class="desc">${[...usados].map(([g, f]) => `<b>${esc(g)}</b> → ${esc(f)}`).join(" · ")}</p></details>` : ""}
    ${playerTeste(vozSemana.teste)}
    <div class="acoes">${botaoOuvirNomes(todos.slice(0, 15), `/semana/${sem}`, `🔊 Ouvir ${Math.min(todos.length, 15)} nomes`)}<a class="botao sec" href="/pronuncia">Ajustar no dicionário</a></div>
    ${todos.length > 15 ? `<p class="desc">O 🔊 lê os 15 primeiros (os de grafia estrangeira primeiro). Os outros, na página de cada ficha.</p>` : ""}</div>`;
}

export function paginaSemana(sem, w, pauta, statsPorRef, vozSemana = null, flash = {}) {
  const fichas = fichasDaSemana(sem);
  const shorts = new Map(w.shorts.filter((s) => s.semana === sem).map((s) => [s.id, s]));
  const l = w.longos.find((x) => x.semana === sem);
  const linhas = fichas.map((f) => {
    if (f.erro) return `<tr><td colspan="7"><b>${esc(f.id)}</b>: JSON inválido · <code>${esc(f.erro)}</code></td></tr>`;
    const s = shorts.get(f.id);
    const [rot, g] = s ? ESTADO_SHORT[s.status] ?? [s.status, "fila"] : ["worker ainda não leu", "fila"];
    const fora = f.palavras < META_PALAVRAS[0] || f.palavras > META_PALAVRAS[1];
    const views = statsPorRef.get(f.id);
    return `<tr><td>#${f.posicao}</td><td><a href="/ficha/${f.id}">${esc(f.jogador?.nome)}</a><div class="data">${esc(f.jogador?.posicao)} · ${esc(f.jogador?.clube)}</div></td>
      <td>${badge(g, rot)}</td><td>${s?.publish_at ? quando(s.publish_at) : s?.status === "so_longo" ? "só no longo" : "—"}</td>
      <td class="n"${fora ? ' style="color:var(--ambar)"' : ""}>${f.palavras}</td>
      <td class="n">${views ? num(views.views) : "—"}</td>
      <td>${s?.youtube_id && !s.youtube_id.startsWith("dry-") ? `<a href="https://youtube.com/shorts/${s.youtube_id}" target="_blank" rel="noopener">↗</a>` : ""}</td></tr>`;
  });
  const vl = l?.youtube_id ? statsPorRef.get(sem) : null;
  return pagina(
    sem,
    `<h1>${sem}</h1><p class="sub"><a href="/producao">← produção</a> · segunda ${formatarDia(segundaDaSemana(sem))}${pauta ? ` · pauta <a href="/pauta/${pauta.id}">#${pauta.id}</a> (${ROTULO_STATUS[pauta.status]})` : ""}</p>
    ${pauta ? `<div class="card"><div class="tit">${esc(pauta.titulo)}</div><p class="desc">${esc(TEMAS[pauta.tema] ?? pauta.tema)}${pauta.descricao ? ` · ${esc(pauta.descricao)}` : ""}</p></div>` : ""}
    <div class="card"><h3>🎞 Vídeo longo</h3><p class="desc">${l ? `${esc(l.status)}${l.publish_at ? ` · ${quando(l.publish_at)}` : ""}${l.youtube_id && !l.youtube_id.startsWith("dry-") ? ` · <a href="https://youtu.be/${l.youtube_id}" target="_blank" rel="noopener">YouTube ↗</a>` : ""}${vl ? ` · ${num(vl.views)} views` : ""}${l.erro ? `<br><span style="color:var(--erro)">${esc(l.erro.slice(0, 300))}</span>` : ""}` : "entra na fila quando os shorts da semana estiverem aprovados"}</p></div>
    ${avisos(flash)}${blocoVozSemana(sem, vozSemana)}
    <h2>Fichas (${fichas.length})</h2>
    ${fichas.length ? `<div class="card rolar"><table><thead><tr><th>#</th><th>Jogador</th><th>Estado</th><th>Publica</th><th class="n" title="meta ${META_PALAVRAS.join("–")}">Palavras</th><th class="n">Views</th><th></th></tr></thead><tbody>${linhas.join("")}</tbody></table></div>` : `<p class="vazio">Ainda sem fichas: a tarefa de sábado entrega em fichas/${sem}/.</p>`}`,
    "/producao",
  );
}

const CAMPOS_CENA = {
  gancho: (c) => `<b>${esc(c.numero)}</b> ${esc(c.rotulo)} · ${esc(c.sub)}${c.alerta ? ` · ⚠️ ${esc(c.alerta)}` : ""}`,
  linhaDoTempo: (c) => (c.itens ?? []).map((i) => `<b>${esc(i.ano)}</b> ${esc(i.linha1)} ${esc(i.linha2 ?? "")}`).join("<br>"),
  numero: (c) => `<b>${esc(c.prefixo ?? "")}${esc(c.valor)}${esc(c.sufixo ?? "")}</b> ${esc(c.rotulo)} · ${esc(c.sub ?? "")}`,
  barras: (c) => `${esc(c.titulo)}<br>${(c.barras ?? []).map((b) => `${b.destaque ? "<b>" : ""}${esc(b.nome)}: ${esc(b.valor)}${b.destaque ? "</b>" : ""}`).join(" · ")}`,
  destaque: (c) => `${esc(c.topo)} · <b>${esc(c.grande)}</b> · ${esc(c.linha)}${c.nota ? ` · ${esc(c.nota)}` : ""}`,
  pontoFraco: (c) => (c.itens ?? []).map(esc).join(" · "),
  veredito: (c) => `${esc(c.topo)} · <b>${esc(c.preco)}</b>${c.conversao ? ` (${esc(c.conversao)})` : ""} · ${esc(c.tag ?? "")} · ${esc(c.pergunta)}`,
};

/** A narração com os nomes marcados: verde = o dicionário troca, âmbar = grafia estrangeira fora do dicionário, sublinhado = outros nomes. */
const narracaoMarcada = (partes) =>
  partes
    .map((p) =>
      p.fala
        ? `<mark class="dic" title="a voz lê: ${esc(p.fala)}">${esc(p.t)}<small> ${esc(p.fala)}</small></mark>`
        : p.novo
          ? `<mark class="novo${p.estrangeiro ? " est" : ""}" title="fora do dicionário${p.estrangeiro ? ": grafia estrangeira, confira como a voz fala" : ""}">${esc(p.t)}</mark>`
          : esc(p.t),
    )
    .join("");

/** Nomes fora do dicionário: os de cara estrangeira em destaque (é onde a voz costuma errar), os outros discretos. */
function listaNovos(novos, estrangeiros, fmt) {
  if (!novos.length) return `<p class="desc">Nenhum nome próprio fora do dicionário.</p>`;
  const est = novos.filter((n) => estrangeiros.includes(n));
  const outros = novos.filter((n) => !estrangeiros.includes(n));
  return `${est.length ? `<p class="desc" style="color:var(--ambar)">⚠️ Confira (grafia estrangeira, fora do dicionário): ${est.map(fmt).join(" · ")}</p>` : ""}
    ${outros.length ? `<p class="desc">Outros nomes (a voz costuma acertar): ${outros.map(fmt).join(" · ")}</p>` : ""}`;
}

/** Player do último 🔊 ouvir (?ouvir=...), se o arquivo ainda existe. */
const playerTeste = (teste) =>
  teste ? `<audio controls autoplay src="/pronuncia/teste/${esc(teste.nome)}.wav" style="width:100%;margin:6px 0"></audio>` : "";

/** Botão 🔊 que lê uma lista de nomes numa frase só. */
const botaoOuvirNomes = (nomes, voltar, rotulo) =>
  nomes.length
    ? `<form class="inline" method="post" action="/pronuncia/ouvir-nomes"><input type="hidden" name="nomes" value="${esc(nomes.join("|"))}"><input type="hidden" name="voltar" value="${esc(voltar)}"><button class="sec" title="gera uma frase só com os nomes, na voz da produção (pode levar até 1 min)">${rotulo}</button><button class="sec" name="motor" value="gemini" title="a mesma frase no Gemini TTS, para comparar">🎙 no Gemini</button></form>`
    : "";

/**
 * 🗣 Prévia da voz de uma ficha: nomes do dicionário e nomes novos, 🔊 para ouvir todos de uma vez e o ajuste.
 * `voz`: { info: {usados, nomes}, teste, s } (s = estado no worker).
 */
function blocoVoz(f, voz) {
  const { usados, nomes } = voz.info;
  const novos = nomes.filter((n) => !usados.some((u) => u.grafia === n));
  const todos = [...novos, ...usados.map((u) => u.grafia)];
  const refazer = ["in_review", "rejected", "erro", "rendered", "audio_ok"].includes(voz.s?.status);
  const narrado = voz.s && !["draft"].includes(voz.s.status);
  return `<div class="card${voz.info.estrangeiros.length ? " alerta" : ""}" id="voz"><h3>🗣 Prévia da voz</h3>
    <p class="desc">${narrado ? "A narração já foi gerada: ouça cada cena no roteiro abaixo, sem precisar do vídeo." : "A voz ainda não foi gerada: o que você ajustar agora já sai certo no vídeo."}</p>
    ${usados.length ? `<p class="desc">No dicionário: ${usados.map((u) => `<b>${esc(u.grafia)}</b> → ${esc(u.fala)}`).join(" · ")}</p>` : ""}
    ${listaNovos(novos, voz.info.estrangeiros, esc)}
    ${playerTeste(voz.teste)}
    <div class="acoes">${botaoOuvirNomes(todos, `/ficha/${f.id}`, `🔊 Ouvir os ${todos.length} nomes`)}<a class="botao sec" href="/pronuncia">Dicionário</a></div>
    <div class="acoes"><form class="inline" method="post" action="/voz/comparar/${esc(f.id)}"><button class="sec" title="gera cada cena da narração no Gemini TTS, para ouvir ao lado da voz atual (cerca de 1 min)">🎙 ${voz.gemini.size ? "Atualizar" : "Gerar"} a narração no Gemini</button>${voz.gemini.size ? `<button class="sec" name="forcar" value="1" title="gera de novo todas as cenas (ex.: trocou a GEMINI_VOZ)">refazer tudo</button>` : ""}</form>
      ${voz.gemini.size ? `<span class="data">${voz.gemini.size} cena(s) no Gemini: ouça no roteiro abaixo</span>` : ""}</div>
    ${formPronuncia("id", f.id, null, { voltar: `/ficha/${f.id}`, refazer, aberto: voz.info.estrangeiros.length > 0 })}</div>`;
}

export function paginaFicha(f, s, stats, revisoes = [], voz = null, flash = {}) {
  if (f.erro) return pagina(f.id, `<h1>${esc(f.id)}</h1><div class="msg erro">JSON inválido: ${esc(f.erro)}</div>`, "/producao");
  const [rot, g] = s ? ESTADO_SHORT[s.status] ?? [s.status, "fila"] : ["worker ainda não leu", "fila"];
  const fora = f.palavras < META_PALAVRAS[0] || f.palavras > META_PALAVRAS[1];
  const j = f.jogador ?? {};
  return pagina(
    `${rotuloFicha(f)} ${j.nome}`,
    `<p class="sub">${f.avulso ? `<a href="/producao">← produção</a> · short ${f.rumor ? `de rumor (${esc(f.rumor.fonte)} · ${esc(f.rumor.clubeInteressado)} · ${esc(f.rumor.estagio)})` : "avulso"} de ${formatarDia(f.publicarEm ?? "")}` : `<a href="/semana/${f.semana}">← ${f.semana}</a>`}</p>
    <div class="topo"><h1>${rotuloFicha(f)} ${esc(j.nome)}</h1>${badge(g, rot)}</div>${avisos(flash)}
    <p class="sub">${esc(j.posicao)} · ${esc(j.clube)}${j.idade ? ` · ${j.idade} anos` : ""} · ${esc(f.tema)}${f.cor ? ` · cor ${esc(f.cor)}` : ""}</p>
    <div class="grade">
      <div class="card kpi"><div class="v"${fora ? ' style="color:var(--ambar)"' : ""}>${f.palavras}</div><div class="r">palavras na narração (meta ${META_PALAVRAS.join("–")})</div></div>
      <div class="card kpi"><div class="v" style="font-size:18px">${s?.publish_at ? quando(s.publish_at) : s?.status === "so_longo" ? "só no longo" : f.publicarEm ? `${formatarDia(f.publicarEm)} (fixo)` : "—"}</div><div class="r">publicação${s && !["published", "so_longo"].includes(s.status) && diaPrevistoDoShort(f) ? ` · <a href="/mover/${esc(f.id)}">📆 mover</a>` : ""}</div></div>
      <div class="card kpi"><div class="v">${stats ? num(stats.views) : "—"}</div><div class="r">views${stats ? ` · ${num(stats.likes)} likes · ${num(stats.comentarios)} comentários` : ""}</div></div>
    </div>
    ${s?.status === "in_review" ? `<div class="card alerta"><b>👀 Esperando sua aprovação</b><div class="acoes"><a class="botao" href="/aprovar">Assistir e aprovar</a></div></div>` : ""}
    ${s?.erro ? `<div class="msg erro">${esc(s.erro.slice(0, 800))}</div>` : ""}
    ${revisoes.length ? `<div class="card"><h3>Revisões pelo painel</h3><ul class="lista">${revisoes.map((r) => `<li><span class="hora" style="min-width:110px">${quando(`${r.em.replace(" ", "T")}Z`)}</span><span>${esc(r.acao.replace("_", " "))}${r.motivo ? ` · <i>${esc(r.motivo)}</i>` : ""}</span></li>`).join("")}</ul></div>` : ""}
    <p class="acoes">${s ? `<a class="botao sec" href="/arte/${esc(f.id)}">🎨 Arte na capa</a>` : ""}${s?.youtube_id && !s.youtube_id.startsWith("dry-") ? `<a class="botao sec" href="https://youtube.com/shorts/${s.youtube_id}" target="_blank" rel="noopener">Abrir no YouTube ↗</a>` : ""}</p>
    ${voz ? blocoVoz(f, { ...voz, s }) : ""}
    <h2>Roteiro</h2>
    <div class="card">${(f.cenas ?? [])
      .map((c, i) => {
        const cena = `cena-${String(i + 1).padStart(2, "0")}`;
        const narr = voz ? narracaoMarcada(voz.partes[i] ?? [{ t: c.narracao ?? "" }]) : esc(c.narracao);
        const player = (rot, src) => `<div class="voz-cena"><span class="data">${rot}</span><audio controls preload="none" src="${src}"></audio></div>`;
        const audio =
          (voz?.audios.has(cena) ? player(voz.gemini?.size ? "Voz atual" : "Áudio", `/audio/${esc(f.id)}/${cena}.wav`) : "") +
          (voz?.gemini?.has(cena) ? player("Gemini", `/audio-gemini/${esc(f.id)}/${esc(voz.gemini.get(cena))}`) : "");
        return `<div class="cena"><div class="tipo">${esc(c.tipo)}</div><div>${(CAMPOS_CENA[c.tipo] ?? (() => ""))(c)}</div><p class="narr">“${narr}”</p>${audio}</div>`;
      })
      .join("")}</div>
    <h2>Fontes</h2><div class="card"><ul class="lista">${(f.fontes ?? []).map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.titulo)}</a></li>`).join("")}</ul></div>
    <p class="sub">Arquivo: <code>${esc(arquivoDaFicha(f))}</code> · <a href="/ficha/${esc(f.id)}.json">ver JSON</a></p>`,
    "/producao",
  );
}

// ───────────────────────── Views ─────────────────────────
/** Barras verticais de uma série só (views por dia). A cor é a do canal; o valor aparece no hover. */
function graficoBarras(dados) {
  if (!dados.length) return `<p class="vazio">O gráfico aparece depois de dois dias de coleta.</p>`;
  const L = 720, A = 200, base = 176, topo = 14, esq = 4;
  const max = Math.max(1, ...dados.map((d) => d.views));
  const passo = (L - esq) / dados.length;
  const larg = Math.max(2, passo - 2); // 2px de respiro entre as barras
  const barras = dados
    .map((d, i) => {
      const h = Math.max(1, (Math.max(0, d.views) / max) * (base - topo));
      const x = esq + i * passo;
      return `<g><rect class="barra" x="${x.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${larg.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(4, larg / 2)}"><title>${formatarDia(d.dia)}: ${num(d.views)} views</title></rect></g>`;
    })
    .join("");
  const rotulos = dados
    .map((d, i) => (i % Math.ceil(dados.length / 8) === 0 || i === dados.length - 1 ? `<text class="rot" x="${(esq + i * passo + larg / 2).toFixed(1)}" y="${A - 6}" text-anchor="middle">${formatarDia(d.dia)}</text>` : ""))
    .join("");
  return `<div class="grafico"><svg viewBox="0 0 ${L} ${A}" role="img" aria-label="Views do canal por dia">
    <line x1="0" x2="${L}" y1="${base}" y2="${base}"/><text class="rot" x="${L}" y="${topo - 2}" text-anchor="end">máx. ${num(max)}</text>${barras}${rotulos}</svg></div>`;
}

export function paginaViews(v, flash) {
  if (!v.configurado && !v.canal && !v.videos.length)
    return pagina(
      "Views",
      `<h1>Views</h1>${avisos(flash)}<div class="card alerta"><b>YouTube não configurado no painel</b>
      <p class="desc">O painel usa o mesmo OAuth do worker. No <code>docker-compose.yml</code> o cérebro já lê <code>services/worker/.env</code>: confira <code>YT_CLIENT_ID</code>, <code>YT_CLIENT_SECRET</code> e <code>YT_REFRESH_TOKEN</code> e rode <code>docker compose up -d cerebro</code>.</p></div>`,
      "/views",
    );
  const c = v.canal;
  const kpis = [
    [num(c?.inscritos), `inscritos${v.inscritos7d != null ? ` · ${v.inscritos7d >= 0 ? "+" : ""}${num(v.inscritos7d)} em 7 dias` : ""}`],
    [num(c?.views), "views do canal (total)"],
    [v.ganhoCanal24h != null ? `+${num(v.ganhoCanal24h)}` : "—", "views nas últimas 24 h"],
    [v.ganhoCanal7d != null ? `+${num(v.ganhoCanal7d)}` : "—", "views nos últimos 7 dias"],
  ];
  const maxSem = Math.max(1, ...v.semanas.map((s) => s.total));
  return pagina(
    "Views",
    `<div class="topo"><h1>Views</h1><form class="inline" method="post" action="/views/coletar"><button class="sec">Atualizar agora</button></form></div>
    <p class="sub">Coleta a cada ${config.statsHoras} h${v.ultimaColeta ? ` · última em ${quando(v.ultimaColeta)}` : " · ainda sem coleta"}.</p>
    ${avisos(flash)}${v.configurado ? "" : `<div class="msg erro">YouTube não configurado: mostrando a última coleta guardada.</div>`}${v.erro ? `<div class="msg erro">Última coleta falhou: ${esc(v.erro)}</div>` : ""}
    <div class="grade">${kpis.map(([n, r]) => `<div class="card kpi"><div class="v">${n}</div><div class="r">${r}</div></div>`).join("")}</div>
    <h2>Views do canal por dia</h2><div class="card">${graficoBarras(v.viewsPorDia)}</div>
    <h2>Por semana (top 10)</h2>
    <div class="card rolar"><table><thead><tr><th>Semana</th><th class="n">Shorts</th><th class="n">Longo</th><th class="n">Total</th><th style="width:35%"></th></tr></thead><tbody>
    ${v.semanas.map((s) => `<tr><td><a href="/semana/${s.semana}">${s.semana}</a></td><td class="n">${num(s.shorts)}</td><td class="n">${num(s.longo)}</td><td class="n"><b>${num(s.total)}</b></td>
      <td><div style="height:10px;border-radius:0 4px 4px 0;background:var(--verde);width:${((s.total / maxSem) * 100).toFixed(1)}%" title="${num(s.total)} views"></div></td></tr>`).join("") || `<tr><td colspan="5" class="vazio">Sem vídeos publicados ainda.</td></tr>`}
    </tbody></table></div>
    <h2>Vídeos</h2>
    <div class="card rolar"><table><thead><tr><th>Vídeo</th><th>Publicado</th><th class="n">Views</th><th class="n">24 h</th><th class="n">7 dias</th><th class="n">Likes</th><th class="n">Coment.</th></tr></thead><tbody>
    ${v.videos.map((x) => `<tr><td>${x.tipo === "longo" ? "🎞 " : ""}<a href="${x.tipo === "longo" ? `/semana/${x.ref}` : `/ficha/${x.ref}`}">${esc(x.titulo ?? x.ref)}</a> <a href="https://youtu.be/${x.video_id}" target="_blank" rel="noopener">↗</a></td>
      <td>${x.publicado_em ? quando(x.publicado_em) : "—"}</td><td class="n"><b>${num(x.views)}</b></td><td class="n">${x.ganho24h != null ? `+${num(x.ganho24h)}` : "—"}</td><td class="n">${x.ganho7d != null ? `+${num(x.ganho7d)}` : "—"}</td>
      <td class="n">${num(x.likes)}</td><td class="n">${num(x.comentarios)}</td></tr>`).join("") || `<tr><td colspan="7" class="vazio">Sem vídeos publicados ainda.</td></tr>`}
    </tbody></table></div>`,
    "/views",
  );
}

// ───────────────────────── Telegram ─────────────────────────
export function paginaTelegram(flash, sessoes = []) {
  const ok = telegramConfigurado();
  const comandos = [
    ["/hoje", "o resumo do dia (o mesmo das 9h)"],
    ["/views", "views do canal e dos vídeos da semana"],
    ["/painel", "link para este painel"],
    ["/pauta sua ideia", "manda uma pauta para a fila"],
    ["/agenda", "as próximas semanas e as pautas"],
    ["/status · /fila", "estado do worker"],
    ["/aprovar_semana 2026-w50", "aprova os shorts em revisão da semana"],
    ["/retentar · /erro · /thumb", "consertar um short"],
    ["/arte 2026-w50-07", "arte do jogador em quadrinho na capa"],
    ["/longo · /aprovar_longo", "vídeo longo"],
    ["/voz", "trocar a voz do canal"],
    ["/render · /pausar · /retomar", "controle do render"],
  ];
  const avisos_ = [
    ["Resumo diário", `todo dia às ${config.resumoHora}h: o que sai hoje e amanhã, aprovações pendentes, erros, semanas sem pauta e views`],
    ["Pauta nova pelo painel", "confirma no Telegram, com o link"],
    ["Semana sem pauta", `entra no resumo quando uma das próximas ${config.alertaSemanasSemPauta} semanas está sem pauta`],
    ["Vídeos para aprovar, uploads, erros", "continuam vindo do worker, com os botões ✅ / 🔁"],
  ];
  return pagina(
    "Telegram",
    `<h1>Telegram</h1><p class="sub">O braço de comunicação: o worker manda os vídeos com os botões de aprovação e responde aos comandos; o painel manda o resumo do dia e os avisos.</p>
    ${avisos(flash)}
    <div class="card ${ok ? "" : "alerta erro"}"><b>${ok ? "✅ Conectado" : "⚠️ Telegram não configurado no painel"}</b>
      <p class="desc">${ok ? `Chat ${esc(config.telegramChatId)}.${urlPainel() ? ` Endereço público: ${esc(urlPainel())}${config.painelUrl ? "" : " (túnel rápido; muda se o túnel reiniciar, e o novo chega no Telegram)"}.` : " Sem endereço público ainda: suba o túnel (perfil tunel do compose)."}` : "O painel lê TELEGRAM_TOKEN e TELEGRAM_CHAT_ID de services/worker/.env (o mesmo bot do worker)."}</p>
      <div class="acoes"><form class="inline" method="post" action="/telegram/resumo"><button${ok ? "" : " disabled"}>Mandar o resumo agora</button></form></div></div>
    <h2>Avisos automáticos</h2><div class="card"><ul class="lista">${avisos_.map(([a, b]) => `<li><b>${a}</b><span class="data">${b}</span></li>`).join("")}</ul></div>
    <h2>Comandos do bot</h2><div class="card"><ul class="lista">${comandos.map(([a, b]) => `<li><code>${esc(a)}</code><span class="data">${b}</span></li>`).join("")}</ul></div>
    <h2>Acesso ao painel</h2><div class="card"><p class="desc">Login com código no Telegram${process.env.PAINEL_SENHA ? " depois da senha" : ""}. Cada novo login avisa no Telegram.</p>
      <div class="rolar"><table><thead><tr><th>Entrou em</th><th>Expira</th><th>IP</th><th>Navegador</th></tr></thead><tbody>
      ${sessoes.map((x) => `<tr><td>${quando(`${x.criado_em.replace(" ", "T")}Z`)}</td><td>${quando(`${x.expira_em.replace(" ", "T")}Z`)}</td><td>${esc(x.ip)}</td><td class="data">${esc((x.agente ?? "").slice(0, 80))}</td></tr>`).join("") || `<tr><td colspan="4" class="vazio">Login desligado (PAINEL_AUTH=0).</td></tr>`}
      </tbody></table></div>
      <div class="acoes"><form class="inline" method="post" action="/sair-de-todos"><button class="perigo">Sair de todos os aparelhos</button></form></div></div>`,
    "/telegram",
  );
}

// ───────────────────────── Aprovar ─────────────────────────
const duracaoTxt = (seg) => (seg == null ? "—" : seg >= 60 ? `${Math.floor(seg / 60)}:${String(Math.round(seg % 60)).padStart(2, "0")}` : `${seg.toFixed(1)} s`);

function formRefazer(acao, campo, valor, rotulo = "🔁 Refazer") {
  return `<details class="refazer"><summary style="color:var(--erro)">${rotulo}</summary>
    <form method="post" action="/aprovar/acao"><input type="hidden" name="acao" value="${acao}"><input type="hidden" name="${campo}" value="${esc(valor)}">
      <textarea name="motivo" maxlength="500" placeholder="O que precisa mudar? (vai para o Telegram e fica no histórico da ficha)"></textarea>
      <div class="acoes"><button class="perigo">Mandar refazer</button></div></form></details>`;
}

function cardShort(s) {
  const [min, max] = s.duracaoMeta ?? [60, 65];
  const fora = s.duracao != null && (s.duracao < min || s.duracao > max);
  const media = s.video
    ? `<video class="player" controls preload="metadata" playsinline ${s.thumb ? `poster="/midia/${s.id}.thumb.jpg"` : ""} src="/midia/${s.id}.mp4"></video>`
    : `<div class="semvideo">vídeo não está mais em data/out<br>(limpo depois de publicado?)</div>`;
  return `<div class="card">${media}
    <div class="topo" style="margin-top:10px"><span class="tit">${s.posicao ? `#${s.posicao}` : s.rumor ? "Rumor ·" : "Avulso ·"} ${esc(s.jogador)}</span><span class="data">${esc(s.clube ?? "")}</span></div>
    <p class="desc">⏱ <span${fora ? ' style="color:var(--ambar)"' : ""}>${duracaoTxt(s.duracao)}${fora ? ` (meta ${min}–${max} s)` : ""}</span> · ${s.quando ? `📅 ${esc(s.quando)}` : s.vencido ? "⌛ rumor vencido: mova antes de aprovar" : "🎞 só no vídeo longo"}</p>
    <p class="desc" title="Título no YouTube"><b>${esc(s.titulo)}</b></p>
    <details><summary>Descrição e capa</summary>${s.thumb ? `<p><img class="capa" style="width:120px" src="/midia/${s.id}.thumb.jpg" alt="capa"></p>` : ""}<p class="desc">${esc(s.descricao)}</p></details>
    <p class="desc"><a href="/ficha/${s.id}">roteiro e fontes</a> · <a href="/arte/${s.id}">🎨 arte na capa</a> · <a href="/ficha/${s.id}#voz">🗣 prévia da voz</a></p>
    <div class="acoes" style="margin-top:auto"><form method="post" action="/aprovar/acao"><input type="hidden" name="acao" value="aprovar"><input type="hidden" name="id" value="${s.id}"><button style="width:100%">✅ Aprovar</button></form></div>
    ${formPronuncia("id", s.id, s.pronuncia)}
    ${formRefazer("refazer", "id", s.id)}</div>`;
}

/**
 * 🗣 corrige um nome no dicionário e, marcado, devolve o vídeo para a fila só para refazer a voz.
 * `info`: { usados: [{grafia, fala}], nomes: [palavras com maiúscula na narração] } (só nos shorts).
 * `voltar`: página para onde volta; `refazer`: false quando o vídeo ainda nem foi narrado (não há o que refazer).
 */
function formPronuncia(campo, valor, info, { voltar = "/aprovar", refazer = true, aberto = false } = {}) {
  const usados = info?.usados ?? [];
  const nomes = (info?.nomes ?? []).filter((n) => !usados.some((u) => u.grafia === n));
  return `<details class="refazer"${aberto ? " open" : ""}><summary>🗣 Ajustar pronúncia</summary>
    ${usados.length ? `<p class="desc" style="margin-top:6px">No dicionário: ${usados.map((u) => `<b>${esc(u.grafia)}</b> → ${esc(u.fala)}`).join(" · ")}</p>` : ""}
    ${nomes.length ? `<p class="desc">Nomes na narração: ${nomes.map(esc).join(" · ")}</p>` : ""}
    <form method="post" action="/pronuncia/salvar"><input type="hidden" name="${campo}" value="${esc(valor)}"><input type="hidden" name="voltar" value="${esc(voltar)}">
      <label>Como está escrito</label><input type="text" name="grafia" required maxlength="60" placeholder="Perotti" autocomplete="off">
      <label>Como a voz deve falar</label><input type="text" name="fala" required maxlength="80" placeholder="Perótti" autocomplete="off">
      ${refazer ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="refazer" value="1" checked style="min-height:0"> refazer a voz deste vídeo agora</label>` : ""}
      <p class="desc">Marque acento na sílaba forte (Perótti, Ínter, Mônaco). Vale para todos os vídeos daqui em diante${refazer ? "; desmarque se ainda vai corrigir outro nome" : ""}. Só a legenda fica com a grafia real.</p>
      <div class="acoes"><button>Salvar pronúncia</button></div></form></details>`;
}

export function paginaAprovar(p, ultimas, flash) {
  const semanas = {};
  const avulsos = p.shorts.filter((s) => !s.posicao);
  for (const s of p.shorts) if (s.posicao) (semanas[s.semana] ??= []).push(s);
  const blocoAvulsos = avulsos.length
    ? `<h2 style="margin:26px 0 12px">Shorts avulsos <span class="data">· ${avulsos.length} esperando</span></h2><div class="revisoes">${avulsos.map(cardShort).join("")}</div>`
    : "";
  const blocosShorts = Object.entries(semanas)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([sem, lista]) => `<div class="topo" style="margin:26px 0 12px"><h2 style="margin:0">${esc(lista[0].tema ?? "")} <span class="data">· <a href="/semana/${sem}">${sem}</a> · ${lista.length} esperando</span></h2>
      ${lista.length > 1 ? `<form class="inline" method="post" action="/aprovar/acao"><input type="hidden" name="acao" value="aprovar_semana"><input type="hidden" name="semana" value="${sem}"><button>✅ Aprovar os ${lista.length} da semana</button></form>` : ""}</div>
      <div class="revisoes">${lista.map(cardShort).join("")}</div>`,
    )
    .join("");
  const blocosLongo = p.longos
    .map(
      (l) => `<h2>🎞 Vídeo longo · <a href="/semana/${l.semana}">${l.semana}</a></h2>
      <div class="card" style="max-width:860px">
        ${l.previa || l.video ? `<video class="player h" controls preload="metadata" playsinline ${l.thumb ? `poster="/midia/${l.semana}-longo.thumb.jpg"` : ""} src="/midia/${l.semana}-longo${l.previa ? ".previa" : ""}.mp4"></video>` : `<div class="semvideo" style="aspect-ratio:16/9">sem vídeo em data/out</div>`}
        <p class="desc" style="margin-top:10px">📅 publica ${esc(l.quando)}${l.previa ? " · prévia em 640×360" : ""}</p>
        ${l.capitulos.length ? `<details><summary>Capítulos (${l.capitulos.length})</summary><ul class="lista">${l.capitulos.map((c) => `<li><span class="hora">${duracaoTxt(c.seg)}</span>${esc(c.titulo)}</li>`).join("")}</ul></details>` : ""}
        <div class="acoes"><form method="post" action="/aprovar/acao"><input type="hidden" name="acao" value="aprovar_longo"><input type="hidden" name="semana" value="${l.semana}"><button>✅ Aprovar o longo</button></form></div>
        ${formPronuncia("semana", l.semana)}
        ${formRefazer("refazer_longo", "semana", l.semana)}</div>`,
    )
    .join("");
  const vazio = !p.shorts.length && !p.longos.length;
  const rotAcao = { aprovar: "✅ aprovado", refazer: "🔁 refazer", aprovar_semana: "✅ semana aprovada", aprovar_longo: "✅ longo aprovado", refazer_longo: "🔁 refazer longo", refazer_voz: "🗣 refazer a voz", refazer_voz_longo: "🗣 refazer a voz do longo" };
  return pagina(
    "Aprovar",
    `<h1>Aprovar</h1><p class="sub">Os vídeos que o worker renderizou e esperam você. Aprovar aqui é o mesmo que o ✅ do Telegram: agenda no YouTube e a mensagem de lá é atualizada.</p>
    ${avisos(flash)}${p.erro ? `<div class="msg erro">Não consegui falar com o worker: ${esc(p.erro)}</div>` : ""}
    ${vazio && !p.erro ? `<div class="card"><b>Nada esperando aprovação. ✅</b><p class="desc">Quando o worker renderizar a próxima leva, ela aparece aqui e no Telegram.</p></div>` : ""}
    ${blocosLongo}${blocosShorts}${blocoAvulsos}
    ${ultimas.length ? `<h2>Últimas decisões pelo painel</h2><div class="card"><ul class="lista">${ultimas
      .map((r) => `<li><span class="hora" style="min-width:110px">${quando(`${r.em.replace(" ", "T")}Z`)}</span><span><b>${esc(r.alvo)}</b> ${rotAcao[r.acao] ?? esc(r.acao)}${r.motivo ? ` · <i>${esc(r.motivo)}</i>` : ""}</span></li>`)
      .join("")}</ul></div>` : ""}`,
    "/aprovar",
  );
}

// ───────────────────────── Pronúncia ─────────────────────────
/** `teste`: { grafia, nome } do último 🔊 ouvir; `editar`: a grafia aberta para edição. */
export function paginaPronuncia(nomes, flash, { teste, editar, busca } = {}) {
  const b = String(busca ?? "").trim().toLowerCase();
  const lista = b ? nomes.filter((n) => `${n.grafia} ${n.fala} ${n.nota ?? ""}`.toLowerCase().includes(b)) : nomes;
  const linha = (n) => {
    const ouvirBtn = `<form class="inline" method="post" action="/pronuncia/ouvir"><input type="hidden" name="grafia" value="${esc(n.grafia)}"><button class="sec" title="gera uma frase curta com a voz do canal (pode levar até 1 min)">🔊 Ouvir</button><button class="sec" name="motor" value="gemini" title="a mesma frase no Gemini TTS">🎙 Gemini</button></form>`;
    if (editar === n.grafia)
      return `<tr><td colspan="4"><form method="post" action="/pronuncia/salvar"><input type="hidden" name="original" value="${esc(n.grafia)}">
        <div class="grade"><div><label>Como está escrito</label><input type="text" name="grafia" value="${esc(n.grafia)}" required maxlength="60"></div>
        <div><label>Como a voz deve falar</label><input type="text" name="fala" value="${esc(n.fala)}" required maxlength="80"></div>
        <div><label>Nota (opcional)</label><input type="text" name="nota" value="${esc(n.nota ?? "")}" maxlength="200"></div></div>
        <div class="acoes"><button>Salvar</button><a class="botao sec" href="/pronuncia">Cancelar</a></div></form></td></tr>`;
    return `<tr><td><b>${esc(n.grafia)}</b></td><td>${esc(n.fala)}</td><td class="data">${esc(n.nota ?? "")}${n.em ? `${n.nota ? " · " : ""}${esc(n.em.split("-").reverse().join("/"))}` : ""}</td>
      <td><div class="acoes" style="margin:0;justify-content:flex-end">${ouvirBtn}<a class="botao sec" href="/pronuncia?editar=${encodeURIComponent(n.grafia)}">Editar</a>
      <form class="inline" method="post" action="/pronuncia/remover"><input type="hidden" name="grafia" value="${esc(n.grafia)}"><button class="perigo">Remover</button></form></div></td></tr>`;
  };
  const player = teste
    ? `<div class="card alerta"><b>🔊 ${esc(teste.grafia)}</b><p class="desc">"${esc(teste.frase)}"</p><audio controls autoplay src="/pronuncia/teste/${esc(teste.nome)}.wav" style="width:100%"></audio></div>`
    : "";
  return pagina(
    "Pronúncia",
    `<h1>Pronúncia</h1><p class="sub">Como a voz fala os nomes que ela lê errado. Só muda o áudio: legenda e tela mantêm a grafia real. Vale na hora para os próximos vídeos; um vídeo já pronto só muda se você mandar refazer a voz (no Aprovar, "🗣 Ajustar pronúncia"), e aí só as cenas com o nome são refeitas. A grafia precisa bater com a da narração (maiúsculas e acentos), palavra inteira. Fica em <code>cerebro/pronuncia.json</code>, que vai para o repositório.</p>
    ${avisos(flash)}${player}
    <div class="card"><h3>Novo nome</h3><form method="post" action="/pronuncia/salvar">
      <div class="grade"><div><label>Como está escrito</label><input type="text" name="grafia" required maxlength="60" placeholder="Perotti" autocomplete="off"></div>
      <div><label>Como a voz deve falar</label><input type="text" name="fala" required maxlength="80" placeholder="Perótti" autocomplete="off"></div>
      <div><label>Nota (opcional)</label><input type="text" name="nota" maxlength="200" placeholder="tônica no ró" autocomplete="off"></div></div>
      <div class="acoes"><button>Adicionar</button></div></form>
      <p class="desc" style="margin-top:8px">Dicas: acento na sílaba forte (Calleri → <i>Caléri</i>, Inter → <i>Ínter</i>); som de letra estrangeira escrito em português (Boschilia → <i>Boskília</i>, Joinville → <i>Joinvíli</i>). Siglas e números a voz já converte sozinha.</p></div>
    <div class="topo"><h2>${nomes.length} nomes no dicionário</h2><form class="inline" method="get" action="/pronuncia"><input type="text" name="busca" value="${esc(busca ?? "")}" placeholder="buscar" style="width:180px"><button class="sec">Buscar</button></form></div>
    <div class="card rolar"><table><tr><th>Escrito</th><th>Falado</th><th>Nota</th><th></th></tr>${lista.map(linha).join("") || `<tr><td colspan="4" class="vazio">Nada encontrado.</td></tr>`}</table></div>`,
    "/pronuncia",
  );
}
