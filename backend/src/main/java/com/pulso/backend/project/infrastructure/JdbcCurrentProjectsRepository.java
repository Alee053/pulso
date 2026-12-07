package com.pulso.backend.project.infrastructure;

import java.util.List;
import java.util.UUID;
import java.time.OffsetDateTime;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.pulso.backend.project.application.CurrentProjectsRepository;
import com.pulso.backend.project.domain.CurrentProject;
import com.pulso.backend.project.domain.ProjectUpdatePatch;

@Repository
public class JdbcCurrentProjectsRepository implements CurrentProjectsRepository {
    private final JdbcClient jdbcClient;

    public JdbcCurrentProjectsRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    @Override
    public List<CurrentProject> findActive(UUID profileId, int offset, int limit) {
        return jdbcClient.sql("""
                select p.id, p.name, p.tagline, p.description, p.value_proposition,
                       p.sector_id, s.name as sector_name, p.stage, p.city, p.department,
                       m.role, m.membership_status,
                       p.status, p.verification_status, p.review_note, p.reviewed_at,
                       p.external_links
                from public.project_members m
                join public.projects p on p.id = m.project_id
                left join public.sectors s on s.id = p.sector_id
                where m.profile_id = :profileId and m.membership_status = 'ACTIVE'
                order by p.name, p.id
                limit :limit offset :offset
                """)
                .param("profileId", profileId)
                .param("limit", limit)
                .param("offset", offset)
                .query((row, rowNumber) -> {
                    List<ProjectUpdatePatch.ExternalLink> links = parseLinks(row.getString("external_links"));
                    return new CurrentProject(
                            row.getObject("id", UUID.class), row.getString("name"), row.getString("tagline"),
                            row.getString("description"), row.getString("value_proposition"),
                            row.getObject("sector_id", UUID.class), row.getString("sector_name"), row.getString("stage"),
                            row.getString("city"), row.getString("department"),
                            row.getString("role"), row.getString("membership_status"),
                            row.getString("status"), row.getString("verification_status"), row.getString("review_note"),
                            row.getObject("reviewed_at", OffsetDateTime.class) == null ? null
                                    : row.getObject("reviewed_at", OffsetDateTime.class).toInstant(),
                            links);
                })
                .list();
    }

    private List<ProjectUpdatePatch.ExternalLink> parseLinks(String json) {
        if (json == null || json.isBlank() || json.equals("[]")) return List.of();
        try {
            // Reflexión para Spring Boot 4 (tools.jackson)
            Class<?> mapperClass = Class.forName("tools.jackson.databind.ObjectMapper");
            Object mapper = mapperClass.getDeclaredConstructor().newInstance();
            Class<?> typeRefClass = Class.forName("tools.jackson.core.type.TypeReference");
            
            // Creamos un TypeReference anónimo para la Lista
            Object typeRef = new tools.jackson.core.type.TypeReference<List<ProjectUpdatePatch.ExternalLink>>() {};
            java.lang.reflect.Method readValue = mapperClass.getMethod("readValue", String.class, typeRefClass);
            
            return (List<ProjectUpdatePatch.ExternalLink>) readValue.invoke(mapper, json, typeRef);
        } catch (Exception e) {
            return List.of();
        }
    }
}