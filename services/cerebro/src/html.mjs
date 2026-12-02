import { TEMAS, formatarDia } from "./semanas.mjs";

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
header .in{max-width:1080px;margin:0 auto;padding:10px 16px 0}
.marca{font-weight:700;color:var(--menta);letter-spacing:.04em;font-size:15px}
nav{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;margin-top:6px}nav::-webkit-scrollbar{display:none}
nav a{color:var(--sec);text-decoration:none;padding:8px 12px;border-bottom:2px solid transparent;white-space:nowrap;font-size:15px}
nav a.on{color:var(--txt);border-color:var(--verde)}
main{max-width:1080px;margin:0 auto;padding:16px 16px 56px}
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
.so-celular{display:none}
@media (max-width:720px){.cal-grade{display:none}.so-celular{display:block}}
.cena{border-left:3px solid var(--linha);padding:6px 10px;margin:8px 0}.cena .tipo{font-size:12px;color:var(--menta);text-transform:uppercase;letter-spacing:.06em}
.narr{font-style:italic;color:var(--txt)}
.grafico svg{display:block;width:100%;height:auto}.grafico .rot{fill:var(--sec);font-size:11px}
.grafico rect.barra{fill:var(--verde)}.grafico rect.barra:hover{fill:var(--menta)}.grafico line{stroke:var(--linha)}
code{background:#141917;border:1px solid var(--linha);border-radius:6px;padding:1px 5px;font-size:13px}
`;

const NAV = [
  ["/", "Hoje"],
  ["/agenda", "Agenda"],
  ["/pautas", "Pautas"],
  ["/producao", "Produção"],
  ["/views", "Views"],
  ["/telegram", "Telegram"],
];

export const pagina = (titulo, corpo, ativo = "/") => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0e1210">
<title>${esc(titulo)} · Cabe No Seu Time</title><style>${CSS}</style></head>
<body><header><div class="in"><div class="marca">CABE NO SEU TIME · PAINEL</div>
<nav>${NAV.map(([h, t]) => `<a href="${h}"${h === ativo ? ' class="on"' : ""}>${t}</a>`).join("")}</nav></div></header>
<main>${corpo}</main></body></html>`;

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
    <h2>Fila de sugestões (${agenda.fila.length})</h2>
    ${agenda.fila.length ? agenda.fila.map((f) => cardFila(f, livres)).join("") : `<p class="vazio">Fila vazia. Sugira pelo formulário ou pelo Telegram: /pauta sua ideia</p>`}
    <h2>Histórico</h2>${hist}`,
    "/pautas",
  );
}

export function paginaEditar(p, flash) {
  return pagina(
    `Pauta #${p.id}`,
    `<h1>Pauta #${p.id}</h1><p class="sub"><a href="/pautas">← pautas</a> · ${ROTULO_STATUS[p.status]}${p.semana ? ` · <a href="/semana/${p.semana}">${p.semana}</a>` : ""}</p>
    ${avisos(flash)}
    <form class="card" method="post" action="/pautas/${p.id}/editar">
      <label for="titulo">Pauta</label><input type="text" id="titulo" name="titulo" required maxlength="120" value="${esc(p.titulo)}">
      <label for="tema">Tema</label><select id="tema" name="tema">${opcoesTema(p.tema)}</select>
      <label for="descricao">Detalhes para o cérebro</label><textarea id="descricao" name="descricao" maxlength="1000">${esc(p.descricao)}</textarea>
      <div class="acoes"><button>Salvar</button></div>
    </form>`,
    "/pautas",
  );
}
