#!/usr/bin/env bash
# Prepara uma VPS Ubuntu/Debian do zero e sobe o canal.
# Uso (como root ou com sudo), uma única vez:
#   curl -fsSL https://raw.githubusercontent.com/r5-tech/canal-cabe-no-seu-time-yt/main/deploy/setup-vps.sh | bash
# ou, com o repositório já clonado:  bash deploy/setup-vps.sh
set -euo pipefail

DIR=${DIR:-/opt/canal-cabe-no-seu-time-yt}
REPO=${REPO:-https://github.com/r5-tech/canal-cabe-no-seu-time-yt.git}

echo "==> Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi

echo "==> Swap de 4 GB"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> Código em $DIR"
if [ ! -d "$DIR/.git" ]; then
  git clone "$REPO" "$DIR"   # repositório privado: use um token ou deploy key
else
  git -C "$DIR" pull --ff-only
fi
cd "$DIR"

if [ ! -f services/worker/.env ]; then
  cp services/worker/.env.example services/worker/.env
  sed -i 's/^DRY_RUN=0/DRY_RUN=1/' services/worker/.env
  echo
  echo "Criei services/worker/.env em modo DRY_RUN=1 (simulação)."
  echo "Preencha TELEGRAM_*, YT_* e troque para DRY_RUN=0 quando estiver tudo certo."
fi

echo "==> Cron: sincroniza o repositório a cada 10 min (chegam as fichas; sai a agenda do cérebro)"
CRON="*/10 * * * * DIR=$DIR bash $DIR/deploy/sincronizar-repo.sh >> $DIR/data/git-pull.log 2>&1"
( crontab -l 2>/dev/null | grep -v "$DIR && git pull" | grep -v "sincronizar-repo.sh" ; echo "$CRON" ) | crontab -

if [ ! -f /root/.ssh/cabe_deploy ]; then
  echo "==> Deploy key do cérebro (push do cerebro/agenda.json)"
  mkdir -p /root/.ssh && chmod 700 /root/.ssh
  ssh-keygen -q -t ed25519 -N "" -C "cerebro@vps" -f /root/.ssh/cabe_deploy
  echo
  echo "Cadastre esta chave em GitHub → repositório → Settings → Deploy keys → Add deploy key,"
  echo "marcando 'Allow write access':"
  cat /root/.ssh/cabe_deploy.pub
  echo
fi

mkdir -p data/vozes data/modelos
if [ ! -f data/vozes/narrador.wav ]; then
  echo
  echo "⚠️  Falta a voz de referência: copie a gravação para $DIR/data/vozes/narrador.wav"
  echo "    (15 a 30 s, veja a seção Voz do README). Sem ela, o preparo falha; para usar a voz antiga, TTS_MOTOR=kokoro no .env da raiz."
  echo
fi
echo "==> Painel na internet (Caddy com HTTPS)"
touch .env
if ! grep -q '^PAINEL_DOMINIO=.' .env; then
  NOME=$(hostname -f 2>/dev/null || hostname)
  if [[ "$NOME" == *.* ]]; then
    sed -i '/^PAINEL_DOMINIO=/d' .env
    echo "PAINEL_DOMINIO=$NOME" >> .env
    echo "PAINEL_DOMINIO=$NOME (o nome da VPS; troque no .env da raiz se tiver um domínio)"
  else
    echo "⚠️  Não achei o nome da VPS: ponha PAINEL_DOMINIO=<nome-da-vps ou domínio> no .env da raiz e rode de novo."
  fi
fi
PERFIL=()
if grep -q '^PAINEL_DOMINIO=.' .env; then
  # o Caddy precisa das portas 80 e 443 (se já forem do Caddy deste projeto, tudo bem)
  if ss -ltnH '( sport = :80 or sport = :443 )' | grep -q . && ! docker compose ps --services --status running 2>/dev/null | grep -qx caddy; then
    echo "⚠️  As portas 80/443 estão ocupadas (o Deslogar ainda está no ar?). O painel sobe sem o Caddy;"
    echo "    libere as portas e rode: docker compose --profile publico up -d caddy"
  else
    PERFIL=(--profile publico)
  fi
fi

echo "==> Subindo containers (o 1º build baixa o PyTorch e o Chrome; o 1º start do tts baixa ~3 GB de modelos de voz)"
docker compose "${PERFIL[@]}" up -d --build
docker compose "${PERFIL[@]}" ps
if [ ${#PERFIL[@]} -gt 0 ]; then
  echo
  echo "Painel: https://$(grep '^PAINEL_DOMINIO=' .env | cut -d= -f2) (login com código no Telegram)"
fi
echo
echo "Pronto. Acompanhe com: cd $DIR && docker compose logs -f worker"
