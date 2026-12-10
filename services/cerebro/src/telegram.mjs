import { config, log } from "./config.mjs";
import { kv } from "./db.mjs";

/**
 * O cérebro só envia mensagens (avisos e o resumo do dia). Os comandos e os botões continuam
 * com o worker: a API de bots aceita um único leitor de getUpdates por bot.
 */
export const telegramConfigurado = () => Boolean(config.telegramToken && config.telegramChatId);

export async function enviar(html) {
  if (config.dryRun || !telegramConfigurado()) {
    log("[telegram:off]", html.replace(/<[^>]+>/g, "").slice(0, 200));
    return null;
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${config.telegramToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: config.telegramChatId, text: html, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(15_000),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.description);
    return j.result;
  } catch (e) {
    log("aviso: Telegram não enviou:", e.message);
    return null;
  }
}

/** Link para uma página do painel, quando PAINEL_URL está configurado. */
export const linkPainel = (caminho, texto = "abrir no painel") => {
  const base = config.painelUrl || kv.get("tunel_url");
  return base ? `<a href="${base}${caminho}">${texto}</a>` : "";
};
