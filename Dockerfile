# Mine Calculators — static web app served by unprivileged nginx.
# Everything (parsing mods, schematics, calculations) runs in the browser,
# so the container only needs to serve files.
FROM nginxinc/nginx-unprivileged:1.27-alpine

LABEL org.opencontainers.image.title="Mine Calculators" \
      org.opencontainers.image.description="Create stress and material calculators for Minecraft" \
      org.opencontainers.image.source="https://github.com/DerFacn/mine-calculators" \
      org.opencontainers.image.licenses="LicenseRef-Mine-Calculators-1.0"

COPY deploy/app/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/app/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY web/ /usr/share/nginx/html/

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
