import crypto from "node:crypto";
import { config, log } from "./config.mjs";
import { db, kv } from "./db.mjs";
import * as tg from "./telegram.mjs";

/**
 * Login do painel, para ele poder ficar aberto na internet.
 *  - Fator principal: código de 6 dígitos mandado no Telegram (só o chat autorizado recebe).
 *  - PAINEL_SENHA (opcional): senha pedida antes de mandar o código. Sem Telegram, a senha sozinha entra.
 * Sessão: cookie HttpOnly, SameSite=Lax (Secure atrás do HTTPS), guardada só como hash no banco.
 */
db.exec(`CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  expira_em TEXT NOT NULL,
  ip TEXT,
  agente TEXT
)`);

const COOKIE = "painel_sessao";
const DIAS_SESSAO = Number(process.env.PAINEL_SESSAO_DIAS ?? 30);
const CODIGO_MIN = 10;
const MAX_TENTATIVAS = 5;
const MAX_PEDIDOS = 5; // códigos por janela de 15 min (o painel tem um dono só: limite global)

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const iguais = (a, b) => {
  const x = Buffer.from(sha(a));
  const y = Buffer.from(sha(b));
  return crypto.timingSafeEqual(x, y);
};

export const authLigada = () => (process.env.PAINEL_AUTH ?? "1") !== "0";
export const senhaConfigurada = () => Boolean(process.env.PAINEL_SENHA);
export const loginPossivel = () => tg.telegramConfigurado() || senhaConfigurada();

/** IP do cliente: o Caddy põe o real no X-Forwarded-For. */
export const ipDe = (req) => String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "").split(",")[0].trim();
/** Chegou pelo proxy público? (o worker fala direto com cerebro:8080, sem esse cabeçalho) */
export const externo = (req) => Boolean(req.headers["x-forwarded-for"]);
const https = (req) => req.headers["x-forwarded-proto"] === "https";

function lerCookie(req) {
  for (const parte of String(req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = parte.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return null;
}

export function sessaoValida(req) {
  const token = lerCookie(req);
  if (!token) return false;
  const s = db.prepare("SELECT * FROM sessoes WHERE token_hash = ? AND expira_em > datetime('now')").get(sha(token));
  return Boolean(s);
}

function criarSessao(req, res) {
  const token = crypto.randomBytes(32).toString("base64url");
  db.prepare(`INSERT INTO sessoes (token_hash, expira_em, ip, agente) VALUES (?, datetime('now', ?), ?, ?)`).run(
    sha(token),
    `+${DIAS_SESSAO} days`,
    ipDe(req),
    String(req.headers["user-agent"] ?? "").slice(0, 200),
  );
  db.prepare("DELETE FROM sessoes WHERE expira_em <= datetime('now')").run();
  res.setHeader("set-cookie", `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DIAS_SESSAO * 86400}${https(req) ? "; Secure" : ""}`);
}

export function sair(req, res) {
  const token = lerCookie(req);
  if (token) db.prepare("DELETE FROM sessoes WHERE token_hash = ?").run(sha(token));
  res.setHeader("set-cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${https(req) ? "; Secure" : ""}`);
}

export const sairDeTodas = () => db.prepare("DELETE FROM sessoes").run();
export const sessoesAtivas = () => db.prepare("SELECT criado_em, expira_em, ip, agente FROM sessoes WHERE expira_em > datetime('now') ORDER BY criado_em DESC").all();

/** POST vindo de outro site? (além do SameSite=Lax, confere o Origin) */
export function origemEstranha(req) {
  const origem = req.headers.origin;
  if (!origem || origem === "null") return Boolean(origem);
  try {
    return new URL(origem).host !== req.headers.host;
  } catch {
    return true;
  }
}

const pedidosRecentes = () => JSON.parse(kv.get("login_pedidos", "[]")).filter((t) => Date.now() - t < 15 * 60_000);

/** 1º passo: confere a senha (se houver) e manda o código no Telegram. Devolve { ok, erro, entrou }. */
export async function pedirCodigo(req, res, senha) {
  if (senhaConfigurada() && !iguais(senha ?? "", process.env.PAINEL_SENHA)) {
    log(`login: senha errada de ${ipDe(req)}`);
    await new Promise((r) => setTimeout(r, 800));
    return { erro: "Senha incorreta." };
  }
  if (!tg.telegramConfigurado()) {
    if (!senhaConfigurada()) return { erro: "Login indisponível: configure o Telegram ou PAINEL_SENHA." };
    criarSessao(req, res); // sem Telegram, a senha basta
    return { ok: true, entrou: true };
  }
  const pedidos = pedidosRecentes();
  if (pedidos.length >= MAX_PEDIDOS) return { erro: "Muitos códigos pedidos. Espere 15 minutos." };
  kv.set("login_pedidos", JSON.stringify([...pedidos, Date.now()]));
  const codigo = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  kv.set("login_codigo", JSON.stringify({ hash: sha(codigo), expira: Date.now() + CODIGO_MIN * 60_000, tentativas: 0 }));
  const r = await tg.enviar(
    `🔐 Código para entrar no painel: <code>${codigo}</code>\nVale ${CODIGO_MIN} min. Pedido de ${ipDe(req)}.\nSe não foi você, ignore e não passe o código para ninguém.`,
  );
  if (!r) return { erro: "Não consegui mandar o código no Telegram (veja os logs)." };
  log(`login: código enviado (pedido de ${ipDe(req)})`);
  return { ok: true };
}

/** 2º passo: confere o código e cria a sessão. */
export async function conferirCodigo(req, res, codigo) {
  const c = JSON.parse(kv.get("login_codigo", "null") ?? "null");
  if (!c || Date.now() > c.expira) return { erro: "Código expirado. Peça outro." };
  if (c.tentativas >= MAX_TENTATIVAS) return { erro: "Tentativas demais. Peça outro código." };
  if (!/^\d{6}$/.test(String(codigo ?? "").trim()) || !iguais(sha(String(codigo).trim()), c.hash)) {
    kv.set("login_codigo", JSON.stringify({ ...c, tentativas: c.tentativas + 1 }));
    log(`login: código errado de ${ipDe(req)}`);
    await new Promise((r) => setTimeout(r, 800));
    return { erro: `Código incorreto (${MAX_TENTATIVAS - c.tentativas - 1} tentativa(s) restante(s)).` };
  }
  kv.set("login_codigo", "null");
  criarSessao(req, res);
  log(`login: sessão nova para ${ipDe(req)}`);
  tg.enviar(`✅ Novo login no painel (${ipDe(req)}).`);
  return { ok: true };
}
