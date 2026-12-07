#!/usr/bin/env bash
# نسخة احتياطية مشفّرة من قاعدة البيانات ومستندات المزوّدين (البند ٨ في docs/plans/launch-readiness.md).
# الشرح كامل في docs/backup.md. يشتغل داخل صورة postgres الرسمية (فيها pg_dump وopenssl وtar بنفس نسخة القاعدة):
#
#   docker run --rm --network host \
#     -e DATABASE_URL -e BACKUP_ENCRYPTION_KEY -e STORAGE_DIR=/files -e BACKUP_DIR=/backups \
#     -v /مسار/المستندات:/files:ro -v /مسار/النسخ:/backups -v "$PWD/scripts:/scripts:ro" \
#     postgres:16 bash /scripts/backup.sh
#
# المتغيرات:
#   DATABASE_URL           قاعدة البيانات (إلزامي).
#   BACKUP_ENCRYPTION_KEY  مفتاح التشفير، ٣٢ حرف أو أكثر، ومختلف عن مفاتيح الخادم (إلزامي). لو ضاع ما تنفتح النسخ.
#   BACKUP_DIR             وين تنحفظ النسخة (إلزامي).
#   STORAGE_DIR            مجلد المستندات (اختياري: بدونه النسخة فيها القاعدة بس).
#   BACKUP_KEEP_DAYS       كم يوم نخلي النسخ القديمة (الافتراضي ٣٠).
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL مطلوب}"
: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY مطلوب}"
: "${BACKUP_DIR:?BACKUP_DIR مطلوب}"
if [ "${#BACKUP_ENCRYPTION_KEY}" -lt 32 ]; then
  echo "BACKUP_ENCRYPTION_KEY أقصر من ٣٢ حرف" >&2
  exit 1
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$BACKUP_DIR"

# ١. القاعدة بصيغة pg_dump المضغوطة (تسترجع بـ pg_restore). بدون المالك والصلاحيات: تسترجع على أي حساب.
pg_dump --format=custom --no-owner --no-privileges --file="$work/db.dump" "$DATABASE_URL"

# ٢. المستندات كما هي.
if [ -n "${STORAGE_DIR:-}" ] && [ -d "$STORAGE_DIR" ]; then
  tar -C "$STORAGE_DIR" -cf "$work/files.tar" .
else
  tar -cf "$work/files.tar" --files-from /dev/null
fi

# ٣. بصمة كل جزء: الاسترجاع يرفض النسخة لو تغيّر فيها بايت (تلف أو تلاعب).
(cd "$work" && sha256sum db.dump files.tar > manifest.sha256)

# ٤. ملف واحد مشفّر بـ AES-256 ومفتاح مشتق بـ PBKDF2. المفتاح ينقرأ من المتغير، فما يطلع في قائمة العمليات.
out="$BACKUP_DIR/mazood-$stamp.tar.enc"
tar -C "$work" -cf - db.dump files.tar manifest.sha256 |
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 -pass env:BACKUP_ENCRYPTION_KEY -out "$out.partial"
chmod 600 "$out.partial"
mv "$out.partial" "$out"

# ٥. نمسح النسخ الأقدم من المدة.
find "$BACKUP_DIR" -maxdepth 1 -name 'mazood-*.tar.enc' -mtime +"${BACKUP_KEEP_DAYS:-30}" -delete

echo "$out"
