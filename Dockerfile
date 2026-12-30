FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18
USER root
ARG DEBIAN_MIRROR=https://deb.debian.org
RUN sed -i "s|http://deb.debian.org|$DEBIAN_MIRROR|g" /etc/apt/sources.list.d/debian.sources \
 && apt-get update -o APT::Update::Error-Mode=any \
 && apt-get install -y --no-install-recommends ca-certificates openssl python3 python3-pymysql git openssh-client \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json local.ts dispatch.ts LICENSE ./
COPY src ./src
COPY web ./web
USER bun
ENV UWORK_MODE=hosted UWORK_DATA=/data UWORK_CONTAINER=1
ENTRYPOINT ["bun","--no-env-file"]
CMD ["local.ts"]
