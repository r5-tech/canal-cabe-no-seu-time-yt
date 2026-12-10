import fs from "node:fs";
import path from "node:path";
import { config, log } from "./config.mjs";
import { kv } from "./db.mjs";

const API = () => `https://api.telegram.org/bot${config.telegramToken}`;

async function chamar(metodo, corpo) {
  if (config.dryRun) {
    log(`[telegram:dry] ${metodo}`, corpo instanceof FormData ? Object.fromEntries([...corpo].filter(([, v]) => !(v instanceof Blob))) : corpo);
    return { message_id: Math.floor(Math.random() * 1e6) };
  }
  const r = await fetch(`${API()}/${metodo}`, {
    method: "POST",
    ...(corpo instanceof FormData
      ? { body: corpo }
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(corpo ?? {}) }),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram ${metodo}: ${j.description}`);
  return j.result;
}

export const botoesRevisao = (id) => ({
  inline_keyboard: [
    [
      { text: "✅ Aprovar", callback_data: `ok:${id}` },
      { text: "🔁 Refazer", callback_data: `no:${id}` },
    ],
  ],
});

export const botoesLongo = (semana) => ({
  inline_keyboard: [
    [
      { text: "✅ Aprovar o longo", callback_data: `lok:${semana}` },
      { text: "🔁 Refazer", callback_data: `lno:${semana}` },
    ],
  ],
});

/** Prévia da arte do jogador (/arte): usar, gerar outra ou ficar sem. */
export const botoesArte = (id) => ({
  inline_keyboard: [
    [
      { text: "✅ Usar", callback_data: `aok:${id}` },
      { text: "🔁 Outra", callback_data: `anova:${id}` },
      { text: "❌ Sem arte", callback_data: `ano:${id}` },
    ],
  ],
});

export const botoesLote = (semana, n) => ({
  inline_keyboard: [[{ text: `✅ Aprovar os ${n} da semana`, callback_data: `lote:${semana}` }]],
});

export async function enviarMensagem(texto, extra = {}) {
  if (!config.telegramChatId && !config.dryRun) return null;
  return chamar("sendMessage", { chat_id: config.telegramChatId, text: texto, parse_mode: "HTML", ...extra });
}

export async function enviarVideo(arquivo, legenda, replyMarkup, { largura = 1080, altura = 1920, nome = "short.mp4" } = {}) {
  const form = new FormData();
  form.set("chat_id", config.telegramChatId);
  form.set("caption", legenda);
  form.set("parse_mode", "HTML");
  form.set("supports_streaming", "true");
  form.set("width", String(largura));
  form.set("height", String(altura));
  if (replyMarkup) form.set("reply_markup", JSON.stringify(replyMarkup));
  form.set("video", await fs.openAsBlob(arquivo, { type: "video/mp4" }), nome);
  return chamar("sendVideo", form);
}

export async function enviarFoto(arquivo, legenda, replyMarkup) {
  const form = new FormData();
  form.set("chat_id", config.telegramChatId);
  form.set("caption", legenda);
  form.set("parse_mode", "HTML");
  if (replyMarkup) form.set("reply_markup", JSON.stringify(replyMarkup));
  form.set("photo", await fs.openAsBlob(arquivo, { type: "image/jpeg" }), path.basename(arquivo));
  return chamar("sendPhoto", form);
}

/** Álbum de até 10 fotos (as thumbs da semana); a legenda vai na primeira. */
export async function enviarAlbum(arquivos, legenda) {
  const form = new FormData();
  form.set("chat_id", config.telegramChatId);
  const media = arquivos.slice(0, 10).map((a, i) => ({
    type: "photo",
    media: `attach://f${i}`,
    ...(i === 0 && legenda ? { caption: legenda, parse_mode: "HTML" } : {}),
  }));
  form.set("media", JSON.stringify(media));
  for (const [i, a] of arquivos.slice(0, 10).entries()) form.set(`f${i}`, await fs.openAsBlob(a, { type: "image/jpeg" }), path.basename(a));
  return chamar("sendMediaGroup", form);
}

export async function editarLegenda(messageId, legenda) {
  return chamar("editMessageCaption", {
    chat_id: config.telegramChatId,
    message_id: messageId,
    caption: legenda,
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [] },
  }).catch((e) => log("aviso:", e.message));
}

/** Troca o texto de uma mensagem com vídeo (legenda) ou só de texto, e tira os botões. */
export async function editarMensagem(messageId, html) {
  const base = { chat_id: config.telegramChatId, message_id: messageId, parse_mode: "HTML", reply_markup: { inline_keyboard: [] } };
  try {
    return await chamar("editMessageCaption", { ...base, caption: html });
  } catch {
    return chamar("editMessageText", { ...base, text: html }).catch((e) => log("aviso:", e.message));
  }
}

/** Baixa um arquivo mandado ao bot (áudio, documento) para `destino`. Limite da API de bots: 20 MB. */
export async function baixarArquivo(fileId, destino) {
  const f = await chamar("getFile", { file_id: fileId });
  const r = await fetch(`https://api.telegram.org/file/bot${config.telegramToken}/${f.file_path}`);
  if (!r.ok) throw new Error(`download do Telegram falhou (${r.status})`);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
  return destino;
}

/**
 * Long polling. Chama `aoComando(texto)`, `aoBotao(acao, id)`, `aoAudio(fileId, legenda, mime)` e `aoFoto(fileId, legenda)`
 * apenas para mensagens do chat autorizado.
 * Fica em loop para sempre.
 */
export async function escutar({ aoComando, aoBotao, aoAudio, aoFoto }) {
  if (config.dryRun || !config.telegramToken) {
    log("[telegram] polling desligado (DRY_RUN ou sem token)");
    return;
  }
  let offset = Number(kv.get("telegram_offset", 0));
  for (;;) {
    try {
      const updates = await chamar("getUpdates", { offset, timeout: 50, allowed_updates: ["message", "callback_query"] });
      for (const u of updates) {
        offset = u.update_id + 1;
        kv.set("telegram_offset", offset);
        const chatId = String(u.message?.chat.id ?? u.callback_query?.message?.chat.id ?? "");

        // /id funciona em qualquer chat, para descobrir o TELEGRAM_CHAT_ID na configuração
        if (u.message?.text?.trim() === "/id") {
          await chamar("sendMessage", { chat_id: chatId, text: `Seu chat id: ${chatId}` });
          continue;
        }
        if (chatId !== String(config.telegramChatId)) {
          log(`[telegram] ignorando chat não autorizado ${chatId}`);
          continue;
        }
        if (u.callback_query) {
          const [acao, id] = u.callback_query.data.split(":"); // ok:<id> | no:<id> | lote:<semana> | lok:<semana> | lno:<semana>
          await chamar("answerCallbackQuery", { callback_query_id: u.callback_query.id }).catch(() => {});
          await aoBotao(acao, id, u.callback_query.message.message_id);
        } else if (u.message?.text) {
          await aoComando(u.message.text.trim());
        } else if (aoFoto && (u.message?.photo || u.message?.document?.mime_type?.startsWith("image/"))) {
          // foto do jogador para a arte (/arte); como arquivo vem na resolução original
          const m = u.message;
          const arq = m.photo ? m.photo.at(-1) : m.document; // a última do array é a maior
          await aoFoto(arq.file_id, (m.caption ?? "").trim());
        } else if (aoAudio && (u.message?.voice || u.message?.audio || u.message?.document)) {
          // mensagem de voz, arquivo de áudio ou documento (ex.: .wav mandado como arquivo)
          const m = u.message;
          const arq = m.voice ?? m.audio ?? m.document;
          await aoAudio(arq.file_id, (m.caption ?? "").trim(), arq.mime_type ?? "");
        }
      }
    } catch (e) {
      log("[telegram] erro no polling:", e.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
