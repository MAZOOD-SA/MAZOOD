#!/usr/bin/env bash
# يسترجع نسخة من scripts/backup.sh. الشرح كامل في docs/backup.md.
#
#   RESTORE_CONFIRM=yes bash scripts/restore.sh /backups/mazood-20261207T030000Z.tar.enc
#
# ⚠️ يمسح الجداول الموجودة في DATABASE_URL ويحط مكانها اللي في النسخة. جرّبه أول على قاعدة فاضية.
# المتغيرات:
#   DATABASE_URL           القاعدة اللي نسترجع فيها (إلزامي).
#   BACKUP_ENCRYPTION_KEY  نفس مفتاح النسخة (إلزامي).
#   STORAGE_DIR            وين نرجّع المستندات (اختياري: بدونه نرجّع القاعدة بس).
#   RESTORE_CONFIRM=yes    تأكيد إنك تبي تكتب فوق القاعدة (إلزامي).
set -euo pipefail

file="${1:?اكتب مسار النسخة: restore.sh <ملف .tar.enc>}"
: "${DATABASE_URL:?DATABASE_URL مطلوب}"
: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY مطلوب}"
if [ "${RESTORE_CONFIRM:-}" != "yes" ]; then
  echo "الاسترجاع يكتب فوق القاعدة. شغّله مع RESTORE_CONFIRM=yes لو متأكد." >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# ١. فك التشفير. مفتاح غلط = خطأ هنا، وما يتغيّر شي.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_ENCRYPTION_KEY -in "$file" | tar -C "$work" -xf -

# ٢. البصمات لازم تطابق قبل ما نلمس القاعدة.
(cd "$work" && sha256sum --check --quiet manifest.sha256)

# ٣. القاعدة: عملية وحدة، فلو فشل شي ترجع القاعدة مثل ما كانت.
pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --exit-on-error --dbname="$DATABASE_URL" "$work/db.dump"

# ٤. المستندات.
if [ -n "${STORAGE_DIR:-}" ]; then
  mkdir -p "$STORAGE_DIR"
  chmod 700 "$STORAGE_DIR"
  tar -C "$STORAGE_DIR" -xf "$work/files.tar"
fi

echo "تم الاسترجاع من $file"
