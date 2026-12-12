# Backend image for Render (owner: Ahmed). Render has no Java runtime, so it builds this Dockerfile.
# Build:  docker build -t resort-clinic-backend backend
# Run:    docker run -p 8080:8080 --env-file backend/.env resort-clinic-backend

# ---- 1) build the jar ----
FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -B -q dependency:go-offline
COPY src src
RUN ./mvnw -B -q package -DskipTests

# ---- 2) small runtime image ----
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
# Render tells the app which port to use in $PORT
ENV PORT=8080
EXPOSE 8080
# Secrets (DB_URL, DB_USERNAME, DB_PASSWORD, JWT_SECRET, CORS_ORIGINS) come from Render's environment variables
ENTRYPOINT ["sh", "-c", "java -jar app.jar --server.port=${PORT}"]
