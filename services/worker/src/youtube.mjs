import fs from "node:fs";
import { config, log } from "./config.mjs";
import { kv } from "./db.mjs";

let cacheToken = { valor: "", expira: 0 };

async function accessToken() {
  if (cacheToken.valor && Date.now() < cacheToken.expira - 60_000) return cacheToken.valor;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.ytClientId,
      client_secret: config.ytClientSecret,
      refresh_token: config.ytRefreshToken,
      grant_type: "refresh_token",
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`OAuth: ${j.error} ${j.error_description ?? ""} (refresh token expirado? rode npm run youtube-auth)`);
  cacheToken = { valor: j.access_token, expira: Date.now() + j.expires_in * 1000 };
  return cacheToken.valor;
}

const dataBr = (ymd) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
const limpar = (s, max) => s.replace(/[<>]/g, "").slice(0, max);
const hashtag = (s) => "#" + s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "");

/** Monta título, descrição e tags a partir da ficha (campos `youtube` do JSON têm prioridade). */
export function metadados(f) {
  const yt = f.youtube ?? {};
  const j = f.jogador;
  const r = f.rumor;
  const titulo =
    yt.titulo ??
    (r && r.estagio !== "oficial"
      ? `${r.clubeInteressado} quer ${j.nome}: cabe no seu time? #shorts`
      : f.avulso
        ? `${j.nome}: cabe no seu time? | ${f.tema} #shorts`
        : `#${f.posicao} ${j.nome}: cabe no seu time? | ${f.tema} #shorts`);
  const veredito = f.cenas.at(-1);
  const descricao =
    yt.descricao ??
    [
      // rumor: a origem vem primeiro, com o link da matéria
      ...(r ? [`Rumor: segundo ${r.fonte}, em ${dataBr(r.data)}. ${r.url}`, ""] : []),
      f.avulso ? f.tema : `TOP 10 · ${f.tema} · #${f.posicao}`,
      `${j.nome} · ${j.posicao} · ${j.clube}${j.idade ? ` · ${j.idade} anos` : ""}`,
      "",
      veredito?.narracao ?? "",
      "",
      "Fontes dos números:",
      ...f.fontes.map((x) => `• ${x.titulo}: ${x.url}`),
      "",
      `${config.canalNome}: scout de futebol fora do óbvio. Short novo todo dia e o top 10 completo toda sexta.`,
      "",
      ["#shorts", "#scout", "#futebol", "#mercadodabola", hashtag(j.nome)].join(" "),
    ].join("\n");
  const tags = yt.tags ?? [j.nome, j.clube, ...(r ? [r.clubeInteressado, "rumor", "mercado"] : []), "scout", "futebol brasileiro", "mercado da bola", "brasileirão", "cabe no seu time", f.tema];
  return { titulo: limpar(titulo, 100), descricao: limpar(descricao, 4900), tags };
}

async function api(metodo, url, corpo) {
  const token = await accessToken();
  const r = await fetch(url, {
    method: metodo,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`YouTube ${metodo} ${url.split("?")[0]} ${r.status}: ${JSON.stringify(j)}`);
  return j;
}

/** Playlist pública da semana (criada uma vez e guardada no kv). */
async function playlistDaSemana(f) {
  const chave = `playlist:${f.semana}`;
  const existente = kv.get(chave);
  if (existente) return existente;
  const j = await api("POST", "https://www.googleapis.com/youtube/v3/playlists?part=snippet,status", {
    snippet: {
      title: limpar(`Top 10 · ${f.tema}`, 150),
      description: `${config.canalNome} · semana ${f.semana}. Os 10 nomes, do #10 ao #1.`,
      defaultLanguage: "pt-BR",
    },
    status: { privacyStatus: "public" },
  });
  kv.set(chave, j.id);
  return j.id;
}

const mmss = (seg) => {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const ss = String(Math.floor(seg % 60)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
};

/**
 * Título, descrição e tags do vídeo longo. A descrição leva os capítulos (o YouTube cria as marcações
 * sozinho a partir dos tempos), o link de cada short da semana e as fontes de todas as fichas.
 * `shorts`: [{ posicao, youtube_id }] dos shorts já enviados.
 */
export function metadadosLongo(fichas, capitulos, shorts = []) {
  const ordem = [...fichas].sort((a, b) => b.posicao - a.posicao);
  const tema = ordem[0].tema;
  const n = ordem.length;
  const titulo = `${tema}: quem cabe no seu time? Do #${ordem[0].posicao} ao #1`;
  const links = ordem
    .map((f) => ({ f, id: shorts.find((s) => s.posicao === f.posicao)?.youtube_id }))
    .filter((x) => x.id && !x.id.startsWith("dry-"))
    .map((x) => `#${x.f.posicao} ${x.f.jogador.nome}: https://youtube.com/shorts/${x.id}`);
  const fontes = [];
  const vistas = new Set();
  for (const f of ordem)
    for (const x of f.fontes)
      if (!vistas.has(x.url)) {
        vistas.add(x.url);
        fontes.push(`• ${x.titulo}: ${x.url}`);
      }
  const inicio = [
    `${tema}: ${n} nomes fora do óbvio, do #${ordem[0].posicao} ao #1. Em cada um, o número que importa e o veredito do scout: cabe ou não cabe no seu time?`,
    "",
    ...(capitulos?.length ? ["Capítulos", ...capitulos.map((c) => `${mmss(c.seg)} ${c.titulo}`), ""] : []),
    ...(links.length ? ["Os shorts da semana", ...links, ""] : []),
  ];
  const fim = ["", `${config.canalNome}: scout de futebol fora do óbvio. Short novo todo dia e o top 10 completo toda sexta.`, "", "#scout #futebol #mercadodabola #top10"];
  // as fontes entram inteiras enquanto couberem nos 5.000 caracteres da descrição
  const LIMITE = 4900;
  let corpo = [...inicio, "Fontes dos números"];
  let usadas = 0;
  for (const linha of fontes) {
    const resto = fontes.length - usadas - 1;
    const aviso = resto ? [`• e mais ${resto} fonte(s) na descrição de cada short`] : [];
    if ([...corpo, linha, ...aviso, ...fim].join("\n").length > LIMITE) break;
    corpo.push(linha);
    usadas++;
  }
  if (usadas < fontes.length) corpo.push(`• e mais ${fontes.length - usadas} fonte(s) na descrição de cada short`);
  const descricao = [...corpo, ...fim].join("\n");
  // tags: até 500 caracteres no total
  const tags = [];
  for (const t of [tema, "scout", "futebol brasileiro", "mercado da bola", "cabe no seu time", ...ordem.map((f) => f.jogador.nome), ...new Set(ordem.map((f) => f.jogador.clube))]) {
    if ([...tags, t].join(",").length > 480) break;
    tags.push(t);
  }
  return { titulo: limpar(titulo, 100), descricao: limpar(descricao, 4950), tags };
}

/**
 * Upload resumable. O vídeo sobe como privado com `publishAt`, e o próprio YouTube publica no horário.
 * Retorna o id do vídeo.
 */
export async function subir(arquivo, m, publishAt) {
  const token = await accessToken();
  const tamanho = fs.statSync(arquivo).size;
  const ini = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json; charset=UTF-8",
      "x-upload-content-length": String(tamanho),
      "x-upload-content-type": "video/mp4",
    },
    body: JSON.stringify({
      snippet: {
        title: m.titulo,
        description: m.descricao,
        tags: m.tags,
        categoryId: "17", // Esportes
        defaultLanguage: "pt-BR",
        defaultAudioLanguage: "pt-BR",
      },
      status: {
        privacyStatus: "private",
        publishAt,
        selfDeclaredMadeForKids: false,
        // gráficos e narração de análise: não mostra pessoa real fazendo ou dizendo algo que não fez
        containsSyntheticMedia: false,
      },
    }),
  });
  if (!ini.ok) throw new Error(`YouTube init ${ini.status}: ${await ini.text()}`);
  const url = ini.headers.get("location");
  const up = await fetch(url, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "video/mp4", "content-length": String(tamanho) },
    body: await fs.openAsBlob(arquivo),
  });
  const j = await up.json();
  if (!up.ok) throw new Error(`YouTube upload ${up.status}: ${JSON.stringify(j)}`);
  return j.id;
}

/**
 * Thumbnail personalizada (JPEG até 2 MB). Exige canal verificado por telefone: sem isso o YouTube responde 403.
 * No short, ela aparece na busca, na aba Shorts do canal e nas sugestões no lugar do primeiro frame.
 */
export async function definirThumb(videoId, arquivo) {
  if (config.dryRun || videoId.startsWith("dry-")) {
    log(`[youtube:dry] thumb ${arquivo} → ${videoId}`);
    return;
  }
  const token = await accessToken();
  const r = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "image/jpeg", "content-length": String(fs.statSync(arquivo).size) },
    body: await fs.openAsBlob(arquivo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const motivo = j.error?.errors?.[0]?.reason ?? j.error?.message ?? r.status;
    const dica = r.status === 403 ? " (o canal precisa estar verificado por telefone para usar thumbnail: youtube.com/verify)" : "";
    throw new Error(`YouTube thumbnail ${r.status}: ${motivo}${dica}`);
  }
}

/** Muda o horário de um vídeo já agendado (continua privado até `publishAt`). */
export async function reagendar(videoId, publishAt) {
  if (config.dryRun || videoId.startsWith("dry-")) {
    log(`[youtube:dry] ${videoId} reagendado para ${publishAt}`);
    return;
  }
  await api("PUT", "https://www.googleapis.com/youtube/v3/videos?part=status", {
    id: videoId,
    // o update troca a parte status inteira: repete o que o upload mandou
    status: { privacyStatus: "private", publishAt, selfDeclaredMadeForKids: false, containsSyntheticMedia: false },
  });
}

/** Short: sobe e entra na playlist da semana. */
export async function enviar(arquivo, f, publishAt) {
  const m = metadados(f);
  if (config.dryRun) {
    log(`[youtube:dry] "${m.titulo}" agendado para ${publishAt}`);
    return `dry-${f.id}`;
  }
  const id = await subir(arquivo, m, publishAt);
  if (config.playlistSemanal && !f.avulso) {
    try {
      const pl = await playlistDaSemana(f);
      await api("POST", "https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", {
        snippet: { playlistId: pl, resourceId: { kind: "youtube#video", videoId: id }, position: 10 - f.posicao },
      });
    } catch (e) {
      log(`[${f.id}] aviso: não entrou na playlist: ${e.message}`);
    }
  }
  return id;
}

/** Vídeo longo da semana: sobe agendado, fora da playlist dos shorts. */
export async function enviarLongo(arquivo, m, semana, publishAt) {
  if (config.dryRun) {
    log(`[youtube:dry] longo "${m.titulo}" agendado para ${publishAt}`);
    return `dry-${semana}-longo`;
  }
  return subir(arquivo, m, publishAt);
}
