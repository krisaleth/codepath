FROM debian:bookworm-slim AS isolate-builder
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential ca-certificates git libcap-dev libseccomp-dev pkg-config \
    && rm -rf /var/lib/apt/lists/*
RUN git clone --branch v2.4 --depth 1 https://github.com/ioi/isolate.git /src/isolate \
    && make -C /src/isolate isolate LDFLAGS=-static

FROM judge0/judge0:1.13.1
USER root
COPY --from=isolate-builder --chmod=4755 /src/isolate/isolate /usr/local/bin/isolate
COPY infra/judge0/isolate.conf /usr/local/etc/isolate
COPY --chmod=0755 infra/judge0/start-worker.sh /usr/local/bin/start-judge0-worker
RUN sed -i '/^export | sudo tee \/api\/environment$/s/$/ >\/dev\/null/' scripts/server scripts/workers \
    && sed -i 's/config.log_level = :debug/config.log_level = :warn/' config/environments/production.rb \
    && sed -i 's/greater_than_or_equal_to: 1, less_than_or_equal_to: Config::MAX_WALL_TIME_LIMIT/greater_than: 0, less_than_or_equal_to: Config::MAX_WALL_TIME_LIMIT/' app/models/submission.rb \
    && sed -i \
        -e 's/@box_id = submission.id%2147483647/@box_id = 0/' \
        -e 's/File.read(compile_output_file)/File.read(compile_output_file, 65536).to_s/' \
        -e 's/submission.message = metadata\[:message\]/submission.message = metadata.key?(:"cg-oom-killed") ? "Memory limit exceeded" : metadata[:message]/' \
        -e 's/-E LANG -E LANGUAGE/-E GOMAXPROCS=1 -E LANG -E LANGUAGE/' \
        -e '/#{submission.enable_per_process_and_thread_time_limit ? /d' \
        app/jobs/isolate_job.rb \
    && sed -i \
        -e 's|/usr/local/go-1.13.5/bin/go build %s main.go|/usr/local/go-1.13.5/bin/go build -p 1 %s main.go|' \
        -e 's|/usr/local/openjdk13/bin/javac %s Main.java|/usr/local/openjdk13/bin/javac -J-XX:ActiveProcessorCount=2 -J-XX:+UseSerialGC %s Main.java|' \
        -e 's|/usr/local/openjdk13/bin/java Main|/usr/local/openjdk13/bin/java -XX:ActiveProcessorCount=2 -XX:+UseSerialGC Main|' \
        db/languages/active.rb \
    && install -d -m 0755 /var/local/lib/isolate /run/isolate/locks
USER judge0
