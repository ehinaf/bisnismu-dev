# Image backup BisnisMu: pg_dump terjadwal (lihat backup.sh). Konteks build: deploy/backup/.
#   manual: docker exec <container-backup> /bin/sh /backup.sh now
FROM postgres:16-alpine
COPY backup.sh /backup.sh
ENTRYPOINT ["/bin/sh", "/backup.sh"]
