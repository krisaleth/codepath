FROM node:20-alpine

# Install Java JRE (required for Firebase Firestore Emulator) and bash/curl
RUN apk add --no-cache openjdk21-jre bash curl

# Install Firebase CLI
RUN npm install -g firebase-tools

WORKDIR /app

# Copy Firebase emulator configuration
COPY firebase.json firestore.rules firestore.indexes.json ./

EXPOSE 8080 4000

CMD ["firebase", "emulators:start", "--only", "firestore", "--project", "codepath-local"]
