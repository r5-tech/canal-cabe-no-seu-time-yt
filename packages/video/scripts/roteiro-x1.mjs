// Roteiro do "Quem é melhor no X1?": o vídeo sai sem áudio, e a narração é gravada e editada à parte (CapCut).
// O render grava, ao lado do mp4:
//   <id>.roteiro.md  o texto de cada cena com o tempo em que ela aparece na tela (para gravar e alinhar)
//   <id>.srt         o roteiro como legenda, uma entrada por cena: no CapCut, importe para ter as marcas
//                    na linha do tempo (ou use como guia e apague depois de gerar as legendas da sua voz)
import fs from "node:fs";

const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const srtTempo = (s) => {
  const ms = Math.round(s * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const seg = Math.floor((ms % 60_000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(seg).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
};
const palavras = (t) => t.split(/\s+/).filter(Boolean).length;

const NOMES = {
  abertura: "Abertura",
  fichaTecnica: "Ficha técnica",
  radar: "Radar",
  duelo: "Duelo",
  fortesFracos: "Fortes e fracos",
  encaixe: "Encaixe no time",
  placar: "Placar",
  veredito: "Veredito",
  final: "Cartela final",
};

/** Escreve <base>.roteiro.md e <base>.srt a partir da ficha X1 já com as marcações (calculateMetadata). */
export function escreverRoteiroX1(x, base) {
  const m = x.marcacoes;
  const nome = (l) => x[l].curto ?? x[l].nome;
  const total = m.at(-1).fim;
  const linhas = [
    `# Quem é melhor no X1? · EP. ${String(x.episodio).padStart(2, "0")}`,
    "",
    `**${x.a.nome}** (${x.a.clube}) × **${x.b.nome}** (${x.b.clube}) · ${x.time.nome}, ${x.time.vaga}`,
    "",
    `Duração do vídeo: ${mmss(total)} · ${x.cenas.reduce((a, c) => a + palavras(c.roteiro), 0)} palavras de roteiro.`,
    "O vídeo sai sem áudio: grave cada bloco abaixo e encaixe no tempo indicado. Se a fala passar do tempo,",
    "aumente `duracao` da cena na ficha e renderize de novo (o resto do vídeo anda junto).",
    "",
  ];
  x.cenas.forEach((c, i) => {
    const t = m[i];
    const extra = c.tipo === "fortesFracos" ? ` (${nome(c.lado)})` : "";
    linhas.push(`## ${i + 1}. ${NOMES[c.tipo]}${extra} · ${mmss(t.inicio)} → ${mmss(t.fim)} (${(t.fim - t.inicio).toFixed(1)} s)`, "");
    linhas.push(c.roteiro, "");
    if (c.edicao) linhas.push(`> ✂️ Edição: ${c.edicao}`, "");
  });
  const fim = m.at(-1);
  linhas.push(`## Cartela final · ${mmss(fim.inicio)} → ${mmss(fim.fim)}`, "", "(sem fala: \"comenta quem você leva\" na tela; deixe a trilha subir)", "");
  linhas.push("## Fontes", "", ...x.fontes.map((f) => `- [${f.titulo}](${f.url})`), "");
  fs.writeFileSync(`${base}.roteiro.md`, linhas.join("\n"));

  const srt = x.cenas.map((c, i) => `${i + 1}\n${srtTempo(m[i].inicio)} --> ${srtTempo(m[i].fim - 0.05)}\n${c.roteiro}\n`);
  fs.writeFileSync(`${base}.srt`, srt.join("\n"));
  return [`${base}.roteiro.md`, `${base}.srt`];
}
