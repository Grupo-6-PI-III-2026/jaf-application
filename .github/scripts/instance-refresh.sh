#!/usr/bin/env bash
# Troca as EC2 dos Auto Scaling Groups do JAF por instâncias novas (instance refresh).
# O launch template não muda: cada instância nova roda o user_data e baixa a imagem "latest" do GHCR.
#
# Variáveis:
#   JAF_PROJECT_NAME               prefixo dos ASGs (var.project_name do Terraform)
#   DEPLOY_MAX_HEALTHY_PERCENTAGE  100 = derruba antes de subir (cabe no limite do Learner Lab);
#                                  200 = sobe a nova antes de derrubar (precisa de cota de EC2 sobrando)
#   DEPLOY_INSTANCE_WARMUP         segundos de espera após a instância ficar saudável
#   DEPLOY_TIMEOUT_MINUTES         tempo máximo por ASG
set -euo pipefail

PROJETO="${JAF_PROJECT_NAME:-jaf-application}"
MAX_HEALTHY="${DEPLOY_MAX_HEALTHY_PERCENTAGE:-100}"
WARMUP="${DEPLOY_INSTANCE_WARMUP:-300}"
TIMEOUT_MIN="${DEPLOY_TIMEOUT_MINUTES:-40}"

if [ "$MAX_HEALTHY" -gt 100 ]; then
  MIN_HEALTHY=100
else
  # Com 2 instâncias troca uma por vez; com 1 instância há alguns minutos fora do ar.
  MIN_HEALTHY=50
fi

declare -A REFRESH_IDS=()
FALHAS=0

resumo() {
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    echo "$1" >> "$GITHUB_STEP_SUMMARY"
  fi
}

aguardar_cancelamento() {
  local asg="$1"
  for _ in $(seq 1 60); do
    local ativos
    ativos=$(aws autoscaling describe-instance-refreshes \
      --auto-scaling-group-name "$asg" \
      --query "length(InstanceRefreshes[?Status=='Pending' || Status=='InProgress' || Status=='Cancelling' || Status=='Baking' || Status=='RollbackInProgress'])" \
      --output text)
    if [ "$ativos" = "0" ]; then
      return 0
    fi
    sleep 10
  done
  echo "::error::$asg: refresh anterior não terminou de cancelar."
  return 1
}

iniciar() {
  local papel="$1"
  local asg="${PROJETO}-${papel}-asg"

  local desejado
  desejado=$(aws autoscaling describe-auto-scaling-groups \
    --auto-scaling-group-names "$asg" \
    --query 'AutoScalingGroups[0].DesiredCapacity' \
    --output text)

  if [ "$desejado" = "None" ] || [ -z "$desejado" ]; then
    echo "::error::ASG $asg não encontrado em $AWS_REGION. O laboratório está ligado e o terraform apply foi feito? JAF_PROJECT_NAME confere com project_name?"
    return 1
  fi
  if [ "$desejado" = "0" ]; then
    echo "$asg está com capacidade 0; nada a trocar."
    resumo "| $papel | \`$asg\` | ignorado (capacidade 0) |"
    return 0
  fi

  # Um refresh antigo ainda rodando terminaria com instâncias da imagem anterior.
  local anteriores
  anteriores=$(aws autoscaling describe-instance-refreshes \
    --auto-scaling-group-name "$asg" \
    --query "length(InstanceRefreshes[?Status=='Pending' || Status=='InProgress' || Status=='Baking'])" \
    --output text)
  if [ "$anteriores" != "0" ]; then
    echo "$asg: cancelando refresh anterior."
    aws autoscaling cancel-instance-refresh --auto-scaling-group-name "$asg" >/dev/null || true
    aguardar_cancelamento "$asg"
  fi

  local preferencias
  preferencias=$(printf '{"MinHealthyPercentage":%d,"MaxHealthyPercentage":%d,"InstanceWarmup":%d,"SkipMatching":false}' \
    "$MIN_HEALTHY" "$MAX_HEALTHY" "$WARMUP")

  local id
  id=$(aws autoscaling start-instance-refresh \
    --auto-scaling-group-name "$asg" \
    --strategy Rolling \
    --preferences "$preferencias" \
    --query InstanceRefreshId \
    --output text)

  echo "$asg: refresh $id iniciado ($desejado instância(s), saudáveis entre $MIN_HEALTHY% e $MAX_HEALTHY%)."
  REFRESH_IDS[$papel]="$id"
}

aguardar() {
  local papel="$1"
  local asg="${PROJETO}-${papel}-asg"
  local id="${REFRESH_IDS[$papel]:-}"
  [ -z "$id" ] && return 0

  local limite=$(( $(date +%s) + TIMEOUT_MIN * 60 ))
  local ultimo=""
  while :; do
    local status percentual motivo
    read -r status percentual motivo < <(aws autoscaling describe-instance-refreshes \
      --auto-scaling-group-name "$asg" \
      --instance-refresh-ids "$id" \
      --query 'InstanceRefreshes[0].[Status,PercentageComplete,StatusReason]' \
      --output text) || true

    if [ "$status $percentual" != "$ultimo" ]; then
      echo "$asg: $status (${percentual:-0}%)"
      ultimo="$status $percentual"
    fi

    case "$status" in
      Successful)
        resumo "| $papel | \`$asg\` | ✅ concluído |"
        return 0
        ;;
      Failed|Cancelled|RollbackSuccessful|RollbackFailed)
        echo "::error::$asg: refresh $status. ${motivo:-}"
        resumo "| $papel | \`$asg\` | ❌ $status |"
        return 1
        ;;
    esac

    if [ "$(date +%s)" -ge "$limite" ]; then
      echo "::error::$asg: refresh não terminou em $TIMEOUT_MIN minutos (continua rodando na AWS)."
      resumo "| $papel | \`$asg\` | ⏱️ tempo esgotado |"
      return 1
    fi
    sleep 20
  done
}

resumo "### Instance refresh"
resumo ""
resumo "| Serviço | ASG | Resultado |"
resumo "| --- | --- | --- |"

# Backend primeiro: o Flyway migra o banco antes de o frontend novo chamar endpoints novos.
iniciar backend
iniciar ocr
aguardar backend || FALHAS=$((FALHAS + 1))

if [ "$FALHAS" -eq 0 ]; then
  iniciar frontend
  aguardar frontend || FALHAS=$((FALHAS + 1))
else
  echo "::warning::Frontend não foi trocado porque o backend falhou."
  resumo "| frontend | \`${PROJETO}-frontend-asg\` | ⏭️ não executado |"
fi

aguardar ocr || FALHAS=$((FALHAS + 1))

exit "$FALHAS"
