#!/usr/bin/env bash
# تجربة استرجاع فعلية (المرحلة ٨ في PLAN.md): نسوي قاعدة فيها بيانات ومستند، وناخذ نسخة، ونرجّعها في
# قاعدة ثانية فاضية، ونتأكد إن البيانات والملفات نفسها بالضبط. يشغّلها الفحص التلقائي (.github/workflows/ci.yml).
#
# تحتاج: PostgreSQL على localhost:5432 (المستخدم postgres وكلمة المرور postgres)، وDocker، وNode مع pnpm.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
base="postgres://postgres:postgres@localhost:5432"
src="$base/mazood_src"
dst="$base/mazood_restored"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/files" "$tmp/files-restored" "$tmp/backups"

# أدوات PostgreSQL من الصورة الرسمية، بنفس الطريقة الموصوفة في docs/backup.md.
pg() {
  docker run --rm --network host \
    -e DATABASE_URL -e BACKUP_ENCRYPTION_KEY -e STORAGE_DIR -e BACKUP_DIR -e RESTORE_CONFIRM \
    -v "$root/scripts:/scripts:ro" -v "$tmp:$tmp" postgres:16 "$@"
}

pg psql "$base/postgres" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS mazood_src" -c "DROP DATABASE IF EXISTS mazood_restored" \
  -c "CREATE DATABASE mazood_src" -c "CREATE DATABASE mazood_restored"

# ١. قاعدة حقيقية بكل التحديثات (migrations)، وفيها مستخدمين ومستند.
(cd "$root" && DATABASE_URL="$src" NODE_ENV=development pnpm --silent api:migrate)
pg psql "$src" -v ON_ERROR_STOP=1 -q \
  -c "INSERT INTO users (phone, role, display_name) VALUES ('+966500000001','factory','عميل تجربة'), ('+966500000002','provider','مزوّد تجربة')"
head -c 4096 /dev/urandom > "$tmp/files/11111111-2222-3333-4444-555555555555"

# ٢. النسخة.
export BACKUP_ENCRYPTION_KEY="ci-only-backup-key-not-secret-0123456789"
file="$(DATABASE_URL="$src" STORAGE_DIR="$tmp/files" BACKUP_DIR="$tmp/backups" pg bash /scripts/backup.sh | tail -n 1)"
echo "النسخة: $file"

# ٣. مفتاح غلط: لازم يفشل وما يلمس القاعدة.
if DATABASE_URL="$dst" BACKUP_ENCRYPTION_KEY="wrong-key-wrong-key-wrong-key-wrong" RESTORE_CONFIRM=yes pg bash /scripts/restore.sh "$file" 2> /dev/null; then
  echo "✗ الاسترجاع نجح بمفتاح غلط" >&2
  exit 1
fi

# ٤. الاسترجاع في قاعدة ثانية.
DATABASE_URL="$dst" STORAGE_DIR="$tmp/files-restored" RESTORE_CONFIRM=yes pg bash /scripts/restore.sh "$file"

# ٥. المقارنة: كل البيانات وكل الملفات. ترتيب الجداول في pg_dump يتبع ترتيب إنشائها، والاسترجاع ينشئها من جديد،
# فنحوّل كل صف لسطر «الجدول + الصف» ونرتّب، عشان نقارن المحتوى مو الترتيب. وقيم العدّادات (setval) تنقارن كمان.
dump() {
  pg pg_dump --data-only --no-owner --no-privileges "$1" |
    awk '/^COPY /{t=$0; next} /^\\\.$/{t=""; next} t!=""{print t "\t" $0; next} /setval/{print}' |
    LC_ALL=C sort
}
if ! diff <(dump "$src") <(dump "$dst") > "$tmp/data.diff"; then
  echo "✗ البيانات بعد الاسترجاع تختلف:" >&2
  head -n 40 "$tmp/data.diff" >&2
  exit 1
fi
diff -r "$tmp/files" "$tmp/files-restored"
users="$(pg psql "$dst" -At -c "SELECT count(*) FROM users WHERE phone LIKE '+96650000000_'")"
[ "$users" = "2" ] || {
  echo "✗ المستخدمين بعد الاسترجاع: $users" >&2
  exit 1
}

echo "✓ النسخة الاحتياطية انسترجعت كاملة: نفس البيانات ونفس الملفات، والمفتاح الغلط انرفض"
