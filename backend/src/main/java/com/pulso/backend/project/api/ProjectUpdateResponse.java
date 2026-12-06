package com.pulso.backend.project.api;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.pulso.backend.project.domain.ProjectUpdatePatch;
import com.pulso.backend.project.domain.UpdatedProject;

public record ProjectUpdateResponse(
        ProjectData project) {

    public static ProjectUpdateResponse from(UpdatedProject project) {
        return new ProjectUpdateResponse(ProjectData.from(project));
    }

    public record ProjectData(
            UUID id,
            String slug,
            String name,
            String tagline,
            String description,
            String valueProposition,
            UUID sectorId,
            String stage,
            String city,
            String department,
            String status,
            String verificationStatus,
            UUID createdByProfileId,
            OffsetDateTime createdAt,
            OffsetDateTime updatedAt,
            List<ProjectUpdatePatch.ExternalLink> externalLinks) { // <-- Lista de objetos

        private static ProjectData from(UpdatedProject project) {
            // Parseamos el String JSON de la base de datos a una lista de objetos
            // sin usar ObjectMapper (para evitar problemas de dependencias)
            List<ProjectUpdatePatch.ExternalLink> links = new ArrayList<>();
            String json = project.externalLinks();
            
            if (json != null && !json.isBlank() && !json.equals("[]")) {
                // Parseo manual básico (asumiendo que el JSON es un array de objetos con type, url, label)
                // Esto es seguro porque el backend mismo generó este JSON con un formato fijo.
                String content = json.trim().substring(1, json.length() - 1); // Quitar [ y ]
                if (!content.isBlank()) {
                    String[] objects = content.split("\\},\\{"); // Separar objetos
                    for (String obj : objects) {
                        if (!obj.startsWith("{")) obj = "{" + obj;
                        if (!obj.endsWith("}")) obj = obj + "}";
                        
                        String type = extractValue(obj, "type");
                        String url = extractValue(obj, "url");
                        String label = extractValue(obj, "label");
                        
                        links.add(new ProjectUpdatePatch.ExternalLink(type, url, label));
                    }
                }
            }

            return new ProjectData(
                    project.id(),
                    project.slug(),
                    project.name(),
                    project.tagline(),
                    project.description(),
                    project.valueProposition(),
                    project.sectorId(),
                    project.stage(),
                    project.city(),
                    project.department(),
                    project.status(),
                    project.verificationStatus(),
                    project.createdByProfileId(),
                    project.createdAt(),
                    project.updatedAt(),
                    links); // <-- Lista parseada
        }

        // Método auxiliar para extraer valores del JSON sin librerías
        private static String extractValue(String jsonObj, String key) {
            String search = "\"" + key + "\":\"";
            int start = jsonObj.indexOf(search);
            if (start == -1) return "";
            start += search.length();
            int end = jsonObj.indexOf("\"", start);
            if (end == -1) return "";
            return jsonObj.substring(start, end).replace("\\\"", "\""); // Desescapar comillas
        }
    }
}