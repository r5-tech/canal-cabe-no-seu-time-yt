import { config, log } from "./config.mjs";
import { db, kv } from "./db.mjs";
import { lerWorker } from "./worker.mjs";

/**
 * Coleta de views: lê do YouTube Data API (videos.list e channels.list, 1 unidade de cota cada chamada)
 * as estatísticas dos vídeos que o worker publicou, e guarda um retrato a cada STATS_HORAS.
 * Usa o mesmo OAuth do worker (YT_CLIENT_ID / YT_CLIENT_SECRET / YT_REFRESH_TOKEN).
 */
export const youtubeConfigurado = () => Boolean(config.ytClientId && config.ytClientSecret && config.ytRefreshToken);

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
    signal: AbortSignal.timeout(20_000),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`OAuth: ${j.error} ${j.error_description ?? ""}`);
  cacheToken = { valor: j.access_token, expira: Date.now() + j.expires_in * 1000 };
  return cacheToken.valor;
}

async function get(url) {
  const r = await fetch(url, { headers: { authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(20_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`YouTube ${r.status}: ${j.error?.message ?? JSON.stringify(j).slice(0, 200)}`);
  return j;
}

/** Vídeos que o worker já subiu (ignora os "dry-" do DRY_RUN). */
function videosDoWorker() {
  const w = lerWorker();
  const lista = [];
  for (const s of w.shorts)
    if (s.youtube_id && !s.youtube_id.startsWith("dry-")) lista.push({ video_id: s.youtube_id, tipo: "short", ref: s.id, semana: s.semana, publicado_em: s.publish_at });
  for (const l of w.longos)
    if (l.youtube_id && !l.youtube_id.startsWith("dry-")) lista.push({ video_id: l.youtube_id, tipo: "longo", ref: l.semana, semana: l.semana, publicado_em: l.publish_at });
  return lista;
}

const salvarVideo = db.prepare(`INSERT INTO videos (video_id, tipo, ref, semana, titulo, publicado_em) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(video_id) DO UPDATE SET tipo = excluded.tipo, ref = excluded.ref, semana = excluded.semana,
    titulo = COALESCE(excluded.titulo, videos.titulo), publicado_em = COALESCE(excluded.publicado_em, videos.publicado_em)`);
const salvarStat = db.prepare("INSERT OR REPLACE INTO stats_videos (video_id, coletado_em, views, likes, comentarios) VALUES (?, ?, ?, ?, ?)");
const salvarCanal = db.prepare("INSERT OR REPLACE INTO stats_canal (coletado_em, inscritos, views, videos) VALUES (?, ?, ?, ?)");

/** Coleta agora (o ciclo chama a cada minuto; só roda de fato a cada STATS_HORAS, ou com forcar). */
export async function coletarStats({ forcar = false } = {}) {
  if (!youtubeConfigurado() || config.dryRun) return { ok: false, motivo: "YouTube não configurado no cérebro" };
  const ultima = Number(kv.get("stats_ultima", 0));
  if (!forcar && Date.now() - ultima < config.statsHoras * 3_600_000) return { ok: false, motivo: "cedo" };
  kv.set("stats_ultima", Date.now());
  const agora = new Date().toISOString();
  try {
    const lista = videosDoWorker();
    const titulos = new Map();
    for (let i = 0; i < lista.length; i += 50) {
      const ids = lista.slice(i, i + 50).map((v) => v.video_id);
      const j = await get(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(",")}`);
      for (const it of j.items ?? []) {
        titulos.set(it.id, it.snippet?.title);
        const st = it.statistics ?? {};
        salvarStat.run(it.id, agora, Number(st.viewCount ?? 0), Number(st.likeCount ?? 0), Number(st.commentCount ?? 0));
      }
    }
    for (const v of lista) salvarVideo.run(v.video_id, v.tipo, v.ref, v.semana, titulos.get(v.video_id) ?? null, v.publicado_em ?? null);
    const c = await get("https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true");
    const st = c.items?.[0]?.statistics;
    if (st) salvarCanal.run(agora, st.hiddenSubscriberCount ? null : Number(st.subscriberCount), Number(st.viewCount), Number(st.videoCount));
    kv.set("stats_erro", "");
    log(`views coletadas: ${titulos.size} vídeo(s)`);
    return { ok: true, videos: titulos.size };
  } catch (e) {
    kv.set("stats_erro", e.message.slice(0, 500));
    log("erro na coleta de views:", e.message);
    return { ok: false, motivo: e.message };
  }
}

/** Valor de uma série no instante mais próximo de `antesDe` (o último retrato até lá). */
const viewsAte = db.prepare("SELECT views FROM stats_videos WHERE video_id = ? AND coletado_em <= ? ORDER BY coletado_em DESC LIMIT 1");
const canalAte = db.prepare("SELECT * FROM stats_canal WHERE coletado_em <= ? ORDER BY coletado_em DESC LIMIT 1");

const horasAtras = (h) => new Date(Date.now() - h * 3_600_000).toISOString();

/** Tudo o que a página de views e o resumo do Telegram precisam. */
export function resumoViews() {
  const agora = new Date().toISOString();
  const canal = canalAte.get(agora) ?? null;
  const canal24 = canalAte.get(horasAtras(24));
  const canal7d = canalAte.get(horasAtras(24 * 7));
  const videos = db
    .prepare(
      `SELECT v.*, s.views, s.likes, s.comentarios, s.coletado_em FROM videos v
       JOIN stats_videos s ON s.video_id = v.video_id
       AND s.coletado_em = (SELECT MAX(coletado_em) FROM stats_videos WHERE video_id = v.video_id)`,
    )
    .all()
    .map((v) => {
      const d24 = viewsAte.get(v.video_id, horasAtras(24))?.views;
      const d7 = viewsAte.get(v.video_id, horasAtras(24 * 7))?.views;
      return { ...v, ganho24h: d24 === undefined ? null : v.views - d24, ganho7d: d7 === undefined ? null : v.views - d7 };
    })
    .sort((a, b) => b.views - a.views);

  const porSemana = {};
  for (const v of videos) {
    const s = (porSemana[v.semana] ??= { semana: v.semana, shorts: 0, longo: 0, total: 0 });
    s[v.tipo === "longo" ? "longo" : "shorts"] += v.views;
    s.total += v.views;
  }
  // evolução das views do canal: último retrato de cada dia, 30 dias
  const diario = db
    .prepare(
      `SELECT substr(coletado_em, 1, 10) AS dia, MAX(coletado_em) AS ult FROM stats_canal
       WHERE coletado_em >= ? GROUP BY dia ORDER BY dia`,
    )
    .all(horasAtras(24 * 31))
    .map((r) => ({ dia: r.dia, ...db.prepare("SELECT views, inscritos FROM stats_canal WHERE coletado_em = ?").get(r.ult) }));
  const viewsPorDia = diario.slice(1).map((d, i) => ({ dia: d.dia, views: d.views - diario[i].views }));

  return {
    configurado: youtubeConfigurado(),
    ultimaColeta: canal?.coletado_em ?? videos[0]?.coletado_em ?? null,
    erro: kv.get("stats_erro") || null,
    canal,
    ganhoCanal24h: canal && canal24 ? canal.views - canal24.views : null,
    ganhoCanal7d: canal && canal7d ? canal.views - canal7d.views : null,
    inscritos7d: canal?.inscritos != null && canal7d?.inscritos != null ? canal.inscritos - canal7d.inscritos : null,
    videos,
    semanas: Object.values(porSemana).sort((a, b) => b.semana.localeCompare(a.semana)),
    viewsPorDia,
  };
}
