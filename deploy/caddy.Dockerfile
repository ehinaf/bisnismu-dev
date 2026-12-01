# Image Caddy BisnisMu: Caddyfile ditanam di image supaya stack Portainer tidak
# butuh bind mount relatif (./deploy/Caddyfile). Konteks build: folder deploy/.
FROM caddy:2.8-alpine
COPY Caddyfile /etc/caddy/Caddyfile
