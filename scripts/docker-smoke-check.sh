#!/usr/bin/env bash
# تجربة صورة الخادم (docs/deploy.md): تشتغل بإعدادات إنتاج، وتطبّق التحديثات على PostgreSQL حقيقي، وترد على
# /health/ready، وترسل رؤوس الأمان، وتوقف بنظافة مع SIGTERM، وترفض تشتغل لو نقص إعداد مهم.
# يشغّلها الفحص التلقائي بعد: docker build -f apps/api/Dockerfile -t mazood-api .
set -euo pipefail

image="${IMAGE:-mazood-api}"
port=3901
db="postgres://postgres:postgres@localhost:5432/postgres"
rand() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | head -c 48; }

prod_env=(
  -e "DATABASE_URL=$db"
  -e "AUTH_SECRET=$(rand)"
  -e "DATA_ENCRYPTION_KEY=$(rand)"
  -e "CORS_ORIGINS=https://app.example.test"
  -e "STORAGE_DIR=/data/files"
  -e "SMS_PROVIDER=none"
  -e "PORT=$port"
)

# ١. إعداد ناقص (بدون AUTH_SECRET): لازم يرفض ويطلع.
if docker run --rm --network host -e "DATABASE_URL=$db" -e NODE_ENV=production "$image" > /tmp/refuse.log 2>&1; then
  echo "✗ الخادم اشتغل بدون AUTH_SECRET" >&2
  exit 1
fi
grep -q "AUTH_SECRET" /tmp/refuse.log || {
  echo "✗ رسالة الرفض ما تذكر الإعداد الناقص:" >&2
  cat /tmp/refuse.log >&2
  exit 1
}

# ٢. إعداد كامل: يشتغل ويصير جاهز.
docker run -d --name mazood-api-smoke --network host "${prod_env[@]}" "$image" > /dev/null
trap 'docker rm -f mazood-api-smoke > /dev/null 2>&1 || true' EXIT
for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:$port/health/ready" > /dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS "http://127.0.0.1:$port/health/ready" | grep -q '"ok":true' || {
  echo "✗ الخادم ما صار جاهز" >&2
  docker logs mazood-api-smoke >&2
  exit 1
}

# ٣. رؤوس الأمان في الإنتاج.
headers="$(curl -fsS -D - -o /dev/null "http://127.0.0.1:$port/health")"
echo "$headers" | grep -qi "^strict-transport-security: max-age=31536000" || {
  echo "✗ HSTS ناقص" >&2
  exit 1
}
echo "$headers" | grep -qi "^x-frame-options: DENY" || {
  echo "✗ x-frame-options ناقص" >&2
  exit 1
}

# ٤. الخادم ما يشتغل بصلاحيات root داخل الصورة.
[ "$(docker exec mazood-api-smoke id -u)" != "0" ] || {
  echo "✗ الخادم يشتغل كـ root" >&2
  exit 1
}

# ٥. إيقاف نظيف: SIGTERM ويطلع بـ 0 خلال ١٥ ثانية.
docker stop --time 15 mazood-api-smoke > /dev/null
code="$(docker inspect -f '{{.State.ExitCode}}' mazood-api-smoke)"
[ "$code" = "0" ] || {
  echo "✗ الإيقاف ما كان نظيف (رمز الخروج $code)" >&2
  docker logs mazood-api-smoke >&2
  exit 1
}

echo "✓ صورة الخادم: ترفض الإعداد الناقص، وتشتغل وتصير جاهزة، ورؤوس الأمان موجودة، وبدون root، وتوقف بنظافة"
