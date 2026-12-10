import { config, log } from "./config.mjs";
import { kv } from "./db.mjs";
import * as tg from "./telegram.mjs";

/**
 * Túnel rápido da Cloudflare (container "tunel", perfil "tunel" do compose): endereço público
 * https://<palavras>.trycloudflare.com, sem domínio, sem conta e sem abrir porta na VPS.
 * O endereço muda quando o túnel reinicia; o cérebro pergunta ao cloudflared (/quicktunnel nas métricas)
 * a cada minuto e, quando muda, guarda e manda o link novo no Telegram.
 */
const METRICAS = (process.env.TUNEL_METRICAS ?? "http://tunel:2000").replace(/\/$/, "");

/** Endereço público do painel: PAINEL_URL fixo (domínio próprio) ou o do túnel rápido. */
export const urlPainel = () => config.painelUrl || kv.get("tunel_url") || "";

export async function verificarTunel() {
  if (config.painelUrl || process.env.TUNEL === "0") return;
  let hostname;
  try {
    const r = await fetch(`${METRICAS}/quicktunnel`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return;
    hostname = (await r.json()).hostname;
  } catch {
    return; // sem túnel (perfil desligado) ou ainda subindo
  }
  if (!hostname || !/^[a-z0-9-]+\.trycloudflare\.com$/.test(hostname)) return;
  const url = `https://${hostname}`;
  if (kv.get("tunel_url") === url) return;
  kv.set("tunel_url", url);
  log("painel no ar em", url);
  await tg.enviar(`🔗 <b>Painel no ar</b>\n${url}\n\nO endereço muda quando o túnel reinicia (atualização ou reboot da VPS): quando mudar, eu mando o novo aqui. A qualquer hora: /painel`);
}
