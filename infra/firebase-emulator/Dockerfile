FROM node:24-bookworm-slim AS node-runtime

FROM eclipse-temurin:21-jre-noble
COPY --from=node-runtime /usr/local/ /usr/local/

# Install Firebase CLI
RUN npm install -g firebase-tools@15.37.0

# Download both emulators at build time so startup can pass its health check offline.
RUN firebase setup:emulators:firestore && firebase setup:emulators:ui

WORKDIR /app

# Copy Firebase emulator configuration
COPY firebase.json firestore.indexes.json ./
COPY apps/firestore.rules ./apps/firestore.rules

EXPOSE 8080 4000

CMD ["firebase", "emulators:start", "--only", "firestore", "--project", "codepath-local"]
