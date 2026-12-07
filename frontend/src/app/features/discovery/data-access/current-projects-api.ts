import { HttpClient, HttpParams } from '@angular/common/http'
import { inject, Injectable } from '@angular/core'
import { catchError, map, throwError, type Observable } from 'rxjs'
import { appConfig } from '../../../core/config/app-config'
import type { CurrentProjectsPage } from '../domain/member-invitation'
import { invitationStrings } from '../strings/invitation.strings'
import { projectStatuses } from '../domain/project-review'
import { projectStages } from '../domain/project'

@Injectable({ providedIn: 'root' })
export class CurrentProjectsApi {
  private readonly http = inject(HttpClient)

  list(offset = 0): Observable<CurrentProjectsPage> {
    if (!Number.isInteger(offset) || offset < 0 || offset > 100000) {
      throw new RangeError('Invalid project page offset')
    }
    return this.http.get<CurrentProjectsPage>(`${appConfig.apiBaseUrl}/api/v1/me/projects`, {
      params: new HttpParams().set('offset', offset).set('limit', 20),
    }).pipe(
      map((page) => {
        if (!page || !Array.isArray(page.data) || !page.meta || page.meta.offset !== offset
          || page.meta.limit !== 20 || typeof page.meta.hasMore !== 'boolean' || page.data.length > 20
          || page.data.some((project) => !project || typeof project.projectId !== 'string' || !project.projectId
            || typeof project.name !== 'string' || typeof project.tagline !== 'string'
            || !nullableText(project.description) || !nullableText(project.valueProposition)
            || typeof project.sectorId !== 'string' || !project.sectorId
            || typeof project.sectorName !== 'string' || !project.sectorName
            || !projectStages.includes(project.stage as (typeof projectStages)[number])
            || !nullableText(project.city) || !nullableText(project.department)
            || !['OWNER', 'ADMIN', 'MEMBER'].includes(project.role)
            || project.membershipStatus !== 'ACTIVE'
            || (project.status !== undefined && !projectStatuses.includes(project.status))
            || (project.reviewNote !== undefined && project.reviewNote !== null && typeof project.reviewNote !== 'string')
            || (project.externalLinks !== undefined && !Array.isArray(project.externalLinks)))) { // <-- NUEVO
          throw new Error('Invalid current projects response')
        }
        return {
          data: page.data.map((project) => ({ projectId: project.projectId, name: project.name,
            tagline: project.tagline, description: project.description,
            valueProposition: project.valueProposition, sectorId: project.sectorId,
            sectorName: project.sectorName,
            stage: project.stage as (typeof projectStages)[number], city: project.city,
            department: project.department,
            role: project.role, membershipStatus: project.membershipStatus,
            ...(project.status !== undefined ? { status: project.status } : {}),
            ...(project.verificationStatus !== undefined ? { verificationStatus: project.verificationStatus } : {}),
            ...(project.reviewNote !== undefined ? { reviewNote: project.reviewNote } : {}),
            ...(project.reviewedAt !== undefined ? { reviewedAt: project.reviewedAt } : {}),
            externalLinks: project.externalLinks || [], // <-- NUEVO
          })),
          meta: { offset: page.meta.offset, limit: page.meta.limit, hasMore: page.meta.hasMore },
        }
      }),
      catchError(() => throwError(() => ({ message: invitationStrings.teamsFailed }))),
    )
  }
}

function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}
