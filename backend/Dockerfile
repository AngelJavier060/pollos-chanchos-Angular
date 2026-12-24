# Etapa de build
FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN mvn clean package -DskipTests

# Etapa de producción
FROM eclipse-temurin:21-jre-alpine
RUN apk add --no-cache curl
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8088
HEALTHCHECK --interval=15s --timeout=5s --retries=10 --start-period=120s \
  CMD curl -f http://127.0.0.1:8088/health || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]