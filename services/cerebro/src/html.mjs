import { config } from "./config.mjs";
import { TEMAS, formatarDia } from "./semanas.mjs";
import { lerWorker } from "./worker.mjs";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const ROTULO_STATUS = {
  sugerida: "sugerida",
  agendada: "agendada",
  em_producao: "em produção",
  publicada: "publicada",
  descartada: "descartada",
};

const CSS = `
:root{--bg:#0e1210;--card:#1c221f;--card2:#171c1a;--linha:#2a302d;--txt:#f5f5f2;--sec:#b9b9b2;--verde:#1d9e75;--menta:#9fe1cb;--ambar:#fac775;--erro:#f09595;--azul:#9cc7f5}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{position:sticky;top:0;z-index:5;background:rgba(14,18,16,.96);border-bottom:1px solid var(--linha);backdrop-filter:blur(6px)}
header .in{padding:10px 16px 0}
.marca{font-weight:700;color:var(--menta);letter-spacing:.04em;font-size:15px}.marca small{display:block;color:var(--sec);font-weight:400;letter-spacing:0;font-size:12px}
nav{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;margin-top:6px}nav::-webkit-scrollbar{display:none}
nav a{color:var(--sec);text-decoration:none;padding:8px 12px;border-bottom:2px solid transparent;white-space:nowrap;font-size:15px}
nav a.on{color:var(--txt);border-color:var(--verde)}
header .in{position:relative}.conta{position:absolute;top:8px;right:16px}.conta button{min-height:32px;padding:4px 10px;font-size:13px}
main{max-width:1280px;margin:0 auto;padding:16px 16px 56px}
@media (min-width:960px){
  body.app{display:grid;grid-template-columns:232px minmax(0,1fr);min-height:100vh}
  header{position:sticky;top:0;height:100vh;border-bottom:0;border-right:1px solid var(--linha);display:flex;flex-direction:column}
  header .in{padding:22px 14px;display:flex;flex-direction:column;height:100%}
  .marca{padding:0 10px 18px}
  nav{flex-direction:column;gap:2px;margin:0}
  nav a{border-bottom:0;border-left:3px solid transparent;border-radius:0 8px 8px 0;padding:9px 12px}
  nav a:hover{background:var(--card2);color:var(--txt)}
  nav a.on{background:var(--card);border-left-color:var(--verde)}
  .conta{position:static;margin-top:auto;padding:0 10px}.conta button{min-height:40px;font-size:15px}
  main{padding:28px 36px 64px;width:100%}
}
h1{font-size:22px;margin:6px 0 2px}h2{font-size:17px;margin:28px 0 10px}h3{font-size:15px;margin:0 0 6px}
.sub{color:var(--sec);font-size:14px;margin:0 0 12px}
.card{background:var(--card);border:1px solid var(--linha);border-radius:12px;padding:12px 14px;margin:0 0 10px}
.grade{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
.grade .card{margin:0}
.kpi .v{font-size:28px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}.kpi .r{color:var(--sec);font-size:13px}
.topo{display:flex;justify-content:space-between;gap:8px;align-items:baseline;flex-wrap:wrap}
.sem{font-weight:600}.data{color:var(--sec);font-size:14px}
.tit{font-weight:600;margin:6px 0 2px}.desc{color:var(--sec);font-size:14px;margin:0 0 6px;white-space:pre-wrap}
.badge{font-size:12px;border-radius:999px;padding:2px 10px;border:1px solid var(--linha);color:var(--sec);white-space:nowrap}
.b-agendada,.b-pauta{color:var(--menta);border-color:var(--verde)}.b-em_producao,.b-revisao{color:var(--ambar);border-color:var(--ambar)}
.b-publicada,.b-pub{color:var(--bg);background:var(--verde);border-color:var(--verde)}.b-ok{color:var(--azul);border-color:#3c5f86}
.b-erro{color:var(--erro);border-color:#5a2a2a}.b-livre,.b-fila{color:var(--sec)}
.acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center}
form.inline{display:inline-flex;gap:8px;flex-wrap:wrap;margin:0}
input,select,textarea,button{font:inherit;color:var(--txt);background:#141917;border:1px solid var(--linha);border-radius:8px;padding:8px 10px;min-height:40px}
textarea{width:100%;min-height:80px}input[type=text]{width:100%}
label{display:block;font-size:14px;color:var(--sec);margin:10px 0 4px}
button,.botao{background:var(--verde);border:1px solid var(--verde);color:#fff;font-weight:600;cursor:pointer;border-radius:8px;padding:8px 12px;text-decoration:none;display:inline-block}
button.sec,.botao.sec{background:transparent;color:var(--txt);border-color:var(--linha)}button.perigo{background:transparent;color:var(--erro);border-color:#5a2a2a}
.msg{border-radius:8px;padding:10px 12px;margin:10px 0;background:#173b2e;color:var(--menta)}.msg.erro{background:#3b1717;color:var(--erro)}
.alerta{border-left:3px solid var(--ambar)}.alerta.erro{border-left-color:var(--erro)}
summary{cursor:pointer;color:var(--menta)}details form{margin-top:4px}
.vazio{color:var(--sec);font-size:14px}a{color:var(--menta)}
.lista{list-style:none;margin:0;padding:0}.lista li{padding:8px 0;border-top:1px solid var(--linha);display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
.lista li:first-child{border-top:0}.hora{font-variant-numeric:tabular-nums;color:var(--sec);min-width:44px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:8px 6px;border-top:1px solid var(--linha);vertical-align:top}
th{color:var(--sec);font-weight:500;border-top:0}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
.rolar{overflow-x:auto}
.cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
.cal .cab{color:var(--sec);font-size:12px;text-align:center;padding:4px 0}
.cal .dia{background:var(--card2);border:1px solid var(--linha);border-radius:8px;min-height:96px;padding:4px;font-size:12px;overflow:hidden}
.cal .dia.fora{opacity:.35}.cal .dia.hoje{border-color:var(--verde)}
.cal .num{color:var(--sec);font-weight:600}.cal .dia.hoje .num{color:var(--menta)}
.ev{display:block;border-radius:6px;padding:2px 5px;margin-top:3px;text-decoration:none;color:var(--txt);background:#222a26;border-left:3px solid var(--linha);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ev.g-revisao{border-left-color:var(--ambar)}.ev.g-ok{border-left-color:#5d8fc4}.ev.g-pub{border-left-color:var(--verde)}.ev.g-erro{border-left-color:var(--erro)}
.ev.g-pauta{border-left-color:var(--menta);background:#18302a}.ev.g-livre{border-left-color:var(--sec);color:var(--sec);background:transparent;border:1px dashed var(--linha)}
.ev.previsto{font-style:italic}
.evl{display:flex;align-items:center;gap:2px}.evl .ev{flex:1;min-width:0}
.mv{margin-top:3px;padding:2px 4px;border-radius:6px;text-decoration:none;color:var(--sec);font-size:11px}.mv:hover{color:var(--menta);background:#222a26}
.mover-form{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.mover-form label{display:flex;gap:6px;align-items:center}
.dias-livres li form{margin-left:auto}
.arte-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}.arte-grade img{width:100%;border-radius:10px;border:1px solid var(--linha);display:block}
.mais{display:block;margin-top:4px;padding:2px 5px;border:1px dashed var(--linha);border-radius:6px;color:var(--sec);text-decoration:none;font-size:11px}.mais:hover{color:var(--menta);border-color:var(--menta)}.dias-livres .ocup{color:var(--sec)}
.so-celular{display:none}
@media (max-width:720px){.cal-grade{display:none}.so-celular{display:block}}
.cena{border-left:3px solid var(--linha);padding:6px 10px;margin:8px 0}.cena .tipo{font-size:12px;color:var(--menta);text-transform:uppercase;letter-spacing:.06em}
.narr{font-style:italic;color:var(--txt)}
.grafico svg{display:block;width:100%;height:auto}.grafico .rot{fill:var(--sec);font-size:11px}
.grafico rect.barra{fill:var(--verde)}.grafico rect.barra:hover{fill:var(--menta)}.grafico line{stroke:var(--linha)}
.conta-badge{display:inline-block;min-width:20px;padding:0 6px;border-radius:999px;background:var(--ambar);color:#1a1405;font-size:12px;font-weight:700;text-align:center;margin-left:4px}
.revisoes{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.revisoes .card{margin:0;display:flex;flex-direction:column}
.player{width:100%;aspect-ratio:9/16;background:#000;border-radius:8px;display:block;object-fit:contain}
.player.h{aspect-ratio:16/9}
.semvideo{aspect-ratio:9/16;display:grid;place-items:center;border:1px dashed var(--linha);border-radius:8px;color:var(--sec);font-size:13px;text-align:center;padding:10px}
.capa{width:64px;border-radius:6px;border:1px solid var(--linha)}
.revisoes .acoes form,.revisoes .acoes button{flex:1}
details.refazer textarea{min-height:64px;margin-top:6px}
mark.dic{background:#173b2e;color:var(--menta);border-radius:4px;padding:0 3px;font-style:normal}mark.dic small{opacity:.75;font-size:12px}
mark.novo{background:transparent;color:inherit;border-bottom:1px dotted var(--sec)}mark.novo.est{background:#3a2f14;color:var(--ambar);border-radius:4px;padding:0 3px;font-style:normal;border-bottom:1px dashed var(--ambar)}
.voz-cena{display:flex;gap:8px;align-items:center;margin:4px 0}.voz-cena .data{min-width:72px}.voz-cena audio{flex:1;height:36px;min-width:0}
code{background:#141917;border:1px solid var(--linha);border-radius:6px;padding:1px 5px;font-size:13px}
`;

const NAV = [
  ["/", "Hoje"],
  ["/aprovar", "Aprovar"],
  ["/agenda", "Agenda"],
  ["/pautas", "Pautas"],
  ["/producao", "Produção"],
  ["/pronuncia", "Pronúncia"],
  ["/views", "Views"],
  ["/telegram", "Telegram"],
];

/** Quantos vídeos esperam aprovação (badge no menu). */
function contador() {
  const w = lerWorker();
  const n = w.shorts.filter((s) => s.status === "in_review").length + w.longos.filter((l) => l.status === "in_review").length;
  return n ? ` <span class="conta-badge">${n}</span>` : "";
}

const cabeca = (titulo, recarregar) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${recarregar ? `<meta http-equiv="refresh" content="${Number(recarregar)}">` : ""}
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0e1210"><meta name="robots" content="noindex,nofollow">
<title>${esc(titulo)} · Cabe No Seu Time</title><style>${CSS}</style></head>`;

/** `recarregar`: segundos para a página se recarregar sozinha (sem script; usado enquanto a arte é gerada). */
export const pagina = (titulo, corpo, ativo = "/", { recarregar } = {}) => `${cabeca(titulo, recarregar)}
<body class="app"><header><div class="in"><div class="marca">CABE NO SEU TIME<small>painel do canal</small></div>
<nav>${NAV.map(([h, t]) => `<a href="${h}"${h === ativo ? ' class="on"' : ""}>${t}${h === "/aprovar" ? contador() : ""}</a>`).join("")}</nav>
<div class="conta"><form method="post" action="/sair"><button class="sec" style="width:100%">Sair</button></form></div></div></header>
<main>${corpo}</main></body></html>`;

/** Tela de login: senha (se houver) → código no Telegram. */
export function paginaEntrar({ etapa, erro, senha, telegram }) {
  const form =
    etapa === "codigo"
      ? `<p class="desc">Mandei um código de 6 dígitos no Telegram. Ele vale 10 minutos.</p>
        <form method="post" action="/entrar/codigo"><label for="codigo">Código</label>
        <input type="text" id="codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus style="width:100%;font-size:24px;letter-spacing:.3em;text-align:center">
        <div class="acoes"><button style="width:100%">Entrar</button></div></form>
        <p class="desc" style="margin-top:12px"><a href="/entrar">Pedir outro código</a></p>`
      : `<form method="post" action="/entrar">
        ${senha ? `<label for="senha">Senha</label><input type="password" id="senha" name="senha" autocomplete="current-password" required autofocus style="width:100%">` : ""}
        <div class="acoes"><button style="width:100%">${telegram ? "Mandar código no Telegram" : "Entrar"}</button></div></form>
        ${telegram ? `<p class="desc" style="margin-top:12px">O código chega no chat do bot do canal.</p>` : ""}`;
  return `${cabeca("Entrar")}<body style="display:grid;place-items:center;min-height:100vh"><main style="max-width:380px;width:100%">
    <div class="marca" style="text-align:center;margin-bottom:16px">CABE NO SEU TIME<small>painel do canal</small></div>
    <div class="card" style="padding:22px">${erro ? `<div class="msg erro">${esc(erro)}</div>` : ""}${form}</div></main></body></html>`;
}

export const opcoesTema = (atual) =>
  Object.entries(TEMAS)
    .map(([k, v]) => `<option value="${k}"${k === atual ? " selected" : ""}>${esc(v)}</option>`)
    .join("");

export const avisos = ({ msg, erro } = {}) =>
  (msg ? `<div class="msg">${esc(msg)}</div>` : "") + (erro ? `<div class="msg erro">${esc(erro)}</div>` : "");

function cardSemana(s, fila) {
  const p = s.pauta;
  const cab = `<div class="topo"><span><span class="sem">Segunda ${formatarDia(s.segunda)}</span>
    <span class="data"> · vídeo longo ${formatarDia(s.videoLongo)} · <a href="/semana/${s.semana}">${s.semana}</a></span></span>
    <span class="badge b-${p ? p.status : "livre"}">${p ? ROTULO_STATUS[p.status] : "livre"}</span></div>`;
  if (p) {
    const acoes =
      p.status === "agendada"
        ? `<div class="acoes"><a href="/pauta/${p.id}">editar</a>
           <form class="inline" method="post" action="/pautas/${p.id}/liberar"><button class="sec">Liberar semana</button></form></div>`
        : "";
    return `<div class="card">${cab}<div class="tit">${esc(p.titulo)}</div>
      <p class="desc">${esc(p.temaNome)}${p.descricao ? ` · ${esc(p.descricao)}` : ""}</p>${acoes}</div>`;
  }
  const escolher = fila.length
    ? `<form class="inline" method="post" action="/agendar"><input type="hidden" name="semana" value="${s.semana}">
       <select name="id" aria-label="Pauta da fila">${fila.map((f) => `<option value="${f.id}">${esc(f.titulo)}</option>`).join("")}</select>
       <button>Agendar</button></form>`
    : "";
  return `<div class="card alerta">${cab}<p class="desc">Sem pauta: o cérebro escolhe pelo momento · rotação sugere <b>${esc(s.temaDaRotacaoNome)}</b></p>
    <div class="acoes">${escolher}</div></div>`;
}

function cardFila(f, semanasLivres) {
  const agendar = semanasLivres.length
    ? `<form class="inline" method="post" action="/agendar"><input type="hidden" name="id" value="${f.id}">
       <select name="semana" aria-label="Semana">${semanasLivres.map((s) => `<option value="${s.semana}">Segunda ${formatarDia(s.segunda)}</option>`).join("")}</select>
       <button>Agendar</button></form>`
    : "";
  return `<div class="card"><div class="topo"><span class="tit">${esc(f.titulo)}</span><span class="badge">${esc(f.temaNome)}</span></div>
    ${f.descricao ? `<p class="desc">${esc(f.descricao)}</p>` : ""}
    <p class="desc">por ${esc(f.sugeridaPor)} · #${f.id}</p>
    <div class="acoes">${agendar}<a href="/pauta/${f.id}">editar</a>
      <form class="inline" method="post" action="/pautas/${f.id}/descartar"><button class="perigo">Descartar</button></form></div></div>`;
}

export function formSugerir(livres, aberto = false) {
  return `<details class="card"${aberto ? " open" : ""}><summary><b>+ Sugerir pauta</b></summary>
    <form method="post" action="/pautas">
      <label for="titulo">Pauta</label>
      <input type="text" id="titulo" name="titulo" required maxlength="120" placeholder="Top 10 estrangeiros do futebol brasileiro que cabem no seu time">
      <label for="tema">Tema</label><select id="tema" name="tema">${opcoesTema("livre")}</select>
      <label for="descricao">Detalhes para o cérebro (opcional)</label>
      <textarea id="descricao" name="descricao" maxlength="1000" placeholder="Recorte, liga, idade, o que evitar..."></textarea>
      <label for="semana">Agendar já para</label>
      <select id="semana" name="semana"><option value="">deixar na fila</option>
        ${livres.map((s) => `<option value="${s.semana}">Segunda ${formatarDia(s.segunda)}</option>`).join("")}</select>
      <div class="acoes"><button>Salvar pauta</button></div>
    </form></details>`;
}

export function paginaPautas(agenda, historico, flash) {
  const livres = agenda.semanas.filter((s) => !s.pauta);
  const hist = historico.length
    ? historico
        .map((p) => `<div class="card"><div class="topo"><span>${esc(p.titulo)}</span><span class="badge b-${p.status}">${ROTULO_STATUS[p.status]}</span></div>
          <p class="desc">${p.semana ? `<a href="/semana/${p.semana}">${p.semana}</a>` : ""}</p></div>`)
        .join("")
    : `<p class="vazio">Nada publicado ainda.</p>`;
  return pagina(
    "Pautas",
    `<h1>Pautas</h1>
    <p class="sub">Sugerida → agendada → em produção (fichas no repositório) → publicada. Agenda exportada para o repositório ${agenda.atualizadoEm ? `em ${esc(new Date(agenda.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }))}` : "a cada mudança"}.</p>
    ${avisos(flash)}
    ${formSugerir(livres)}
    <h2>Próximas semanas</h2>
    ${agenda.semanas.map((s) => cardSemana(s, agenda.fila)).join("")}
    <h2>Rumores (short de rumor, um por dia)</h2>
    <form class="card" method="post" action="/pautas/rumor">
      <label for="rumor-url">Link da matéria do rumor</label>
      <input type="url" id="rumor-url" name="url" required maxlength="500" placeholder="https://ge.globo.com/...">
      <label for="rumor-obs">Observação (opcional)</label>
      <textarea id="rumor-obs" name="descricao" maxlength="1000" placeholder="Ex.: comparar com o lateral titular, não com o reserva"></textarea>
      <p class="desc">Sai às ${esc(config.horarioRumor)} de hoje; depois das ${esc(config.rumorCorte)}, de amanhã. A tarefa diária de rumores faz a ficha. Pelo Telegram: <code>/rumor link observação</code>.</p>
      <div class="acoes"><button>Salvar rumor</button></div>
    </form>
    ${(agenda.rumores ?? []).length
      ? (agenda.rumores ?? [])
          .map((r) => `<div class="card"><div class="topo"><span><b>${formatarDia(r.dia)}</b> · ${esc(r.pauta.titulo)}${r.origem === "busca" ? " · <i>busca automática</i>" : ""}</span><span class="badge b-${r.pauta.status}">${ROTULO_STATUS[r.pauta.status]}</span></div>
          <p class="desc">${r.pauta.fonteUrl ? `<a href="${esc(r.pauta.fonteUrl)}" target="_blank" rel="noopener">matéria ↗</a> · ` : ""}${r.fichaNoRepositorio ? `ficha em <code>${esc(r.arquivo)}</code>` : "esperando a tarefa de rumores"} · <a href="/pauta/${r.pauta.id}">editar</a></p></div>`)
          .join("")
      : `<p class="vazio">Nenhum rumor pendente.</p>`}
    <h2>Pautas do dia (shorts avulsos)</h2>
    ${(agenda.avulsos ?? []).length
      ? (agenda.avulsos ?? [])
          .map((a) => `<div class="card"><div class="topo"><span><b>${formatarDia(a.dia)}</b> · ${esc(a.pauta.titulo)}</span><span class="badge b-${a.pauta.status}">${ROTULO_STATUS[a.pauta.status]}</span></div>
          <p class="desc">${a.fichaNoRepositorio ? `ficha em <code>${esc(a.arquivo)}</code>` : "esperando a rodada do cérebro"} · <a href="/pauta/${a.pauta.id}">editar</a></p></div>`)
          .join("")
      : `<p class="vazio">Nenhuma. Nos dias sem short, a agenda mostra "+ pauta do dia".</p>`}
    <form class="card mover-form" method="get" action="/pauta-do-dia"><span>Pauta para um dia:</span><input type="date" name="dia" required><button class="sec">Propor</button></form>
    <h2>Fila de sugestões (${agenda.fila.length})</h2>
    ${agenda.fila.length ? agenda.fila.map((f) => cardFila(f, livres)).join("") : `<p class="vazio">Fila vazia. Sugira pelo formulário ou pelo Telegram: /pauta sua ideia</p>`}
    <h2>Histórico</h2>${hist}`,
    "/pautas",
  );
}

export function paginaEditar(p, flash) {
  return pagina(
    `Pauta #${p.id}`,
    `<h1>Pauta #${p.id}</h1><p class="sub"><a href="/pautas">← pautas</a> · ${ROTULO_STATUS[p.status]}${p.semana ? ` · <a href="/semana/${p.semana}">${p.semana}</a>` : ""}${p.dia ? (p.tipo === "rumor" ? ` · rumor de ${formatarDia(p.dia)}${p.origem === "busca" ? " (busca automática)" : ""}` : ` · pauta do dia ${formatarDia(p.dia)} (short avulso)`) : ""}</p>
    ${p.fonte_url ? `<p class="sub">Matéria: <a href="${esc(p.fonte_url)}" target="_blank" rel="noopener">${esc(p.fonte_url)}</a></p>` : ""}
    ${avisos(flash)}
    <form class="card" method="post" action="/pautas/${p.id}/editar">
      <label for="titulo">Pauta</label><input type="text" id="titulo" name="titulo" required maxlength="120" value="${esc(p.titulo)}">
      <label for="tema">Tema</label><select id="tema" name="tema">${opcoesTema(p.tema)}</select>
      <label for="descricao">Detalhes para o cérebro</label><textarea id="descricao" name="descricao" maxlength="1000">${esc(p.descricao)}</textarea>
      <div class="acoes"><button>Salvar</button></div>
    </form>
    ${p.dia && p.status === "agendada" ? `<form method="post" action="/pautas/${p.id}/descartar"><button class="perigo">${p.tipo === "rumor" ? "Descartar o rumor" : "Descartar a pauta do dia"}</button></form>` : ""}`,
    "/pautas",
  );
}
