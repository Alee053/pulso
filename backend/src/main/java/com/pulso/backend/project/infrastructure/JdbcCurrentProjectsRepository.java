package com.pulso.backend.project.infrastructure;

import java.util.ArrayList;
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
                    List<ProjectUpdatePatch.ExternalLink> links = new ArrayList<>();
                    String json = row.getString("external_links");
                    
                    if (json != null && !json.isBlank() && !json.equals("[]")) {
                        try {
                            String content = json.trim().substring(1, json.length() - 1);
                            if (!content.isBlank()) {
                                String[] objects = content.split("\\},\\{");
                                for (String obj : objects) {
                                    if (!obj.startsWith("{")) obj = "{" + obj;
                                    if (!obj.endsWith("}")) obj = obj + "}";
                                    
                                    String type = extract(obj, "type");
                                    String url = extract(obj, "url");
                                    String label = extract(obj, "label");
                                    links.add(new ProjectUpdatePatch.ExternalLink(type, url, label));
                                }
                            }
                        } catch (Exception e) {
                            // Si falla, la lista queda vacía
                        }
                    }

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

    private static String extract(String jsonObj, String key) {
        String search = "\"" + key + "\":\"";
        int start = jsonObj.indexOf(search);
        if (start == -1) return "";
        start += search.length();
        int end = jsonObj.indexOf("\"", start);
        if (end == -1) return "";
        return jsonObj.substring(start, end).replace("\\\"", "\"");
    }
}