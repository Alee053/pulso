package com.pulso.backend.project.api;

import java.time.OffsetDateTime;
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
            List<ProjectUpdatePatch.ExternalLink> externalLinks) {

        private static ProjectData from(UpdatedProject project) {
            List<ProjectUpdatePatch.ExternalLink> links = parseLinks(project.externalLinks());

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
                    links);
        }

        private static List<ProjectUpdatePatch.ExternalLink> parseLinks(String json) {
            if (json == null || json.isBlank() || json.equals("[]")) return List.of();
            try {
                // Reflexión para Spring Boot 4 (tools.jackson)
                Class<?> mapperClass = Class.forName("tools.jackson.databind.ObjectMapper");
                Object mapper = mapperClass.getDeclaredConstructor().newInstance();
                Class<?> typeRefClass = Class.forName("tools.jackson.core.type.TypeReference");
                
                Object typeRef = new tools.jackson.core.type.TypeReference<List<ProjectUpdatePatch.ExternalLink>>() {};
                java.lang.reflect.Method readValue = mapperClass.getMethod("readValue", String.class, typeRefClass);
                
                return (List<ProjectUpdatePatch.ExternalLink>) readValue.invoke(mapper, json, typeRef);
            } catch (Exception e) {
                return List.of();
            }
        }
    }
}