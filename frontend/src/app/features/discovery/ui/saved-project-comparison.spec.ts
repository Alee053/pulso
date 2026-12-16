import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { currentLanguage } from '../../../core/i18n/language'
import type { PublicProjectDetail } from '../domain/startup'
import { MOCK_PUBLIC_PROJECTS } from '../data-access/mock-public-projects'
import { SavedProjectComparisonComponent } from './saved-project-comparison'

const publicProjectUrl = 'http://localhost:8080/api/v1/projects'

describe('SavedProjectComparisonComponent', () => {
  let http: HttpTestingController

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] })
    http = TestBed.inject(HttpTestingController)
  })

  afterEach(() => {
    http.verify()
    currentLanguage.set('es')
  })

  it('loads two or three projects through the public detail contract and aligns their public data', () => {
    const fixture = TestBed.createComponent(SavedProjectComparisonComponent)
    fixture.componentRef.setInput('projectIds', ['eco-pack', 'andesolar', 'qhatu'])
    fixture.detectChanges()
    expect(fixture.nativeElement.textContent).toContain('Cargando datos públicos…')

    const projects = [
      makeProject('eco-pack', 'EcoPack Bolivia'),
      makeProject('andesolar', 'AndeSolar'),
      makeProject('qhatu', 'Qhatu'),
    ]
    for (const project of projects) {
      const request = http.expectOne(`${publicProjectUrl}/${project.slug}`)
      expect(request.request.method).toBe('GET')
      const response = {
        ...project,
        reviewNotes: 'private review notes',
        members: [{ ...project.members[0]!, email: 'private@example.test', invite_token_digest: 'private digest' }],
      }
      request.flush({ data: response })
    }
    fixture.detectChanges()

    const table = fixture.nativeElement.querySelector('table') as HTMLTableElement
    expect(table).not.toBeNull()
    expect(table.querySelectorAll('tbody tr')).toHaveLength(8)
    expect(table.textContent).toContain('EcoPack Bolivia')
    expect(table.textContent).toContain('AndeSolar')
    expect(table.textContent).toContain('Qhatu')
    expect(table.textContent).toContain('Propuesta de EcoPack Bolivia.')
    expect(table.textContent).toContain('Descripción pública de AndeSolar.')
    expect(table.textContent).toContain('Etiqueta eco-pack')
    expect(table.textContent).toContain('Desarrollador Frontend')
    expect(table.textContent).not.toContain('private review notes')
    expect(table.textContent).not.toContain('private@example.test')
    expect(table.textContent).not.toContain('private digest')
    fixture.destroy()
  })

  it('preserves successful projects when another is unavailable or fails and retries only the failed project', () => {
    const fixture = TestBed.createComponent(SavedProjectComparisonComponent)
    fixture.componentRef.setInput('projectIds', ['eco-pack', 'unavailable-project', 'temporary-error'])
    fixture.detectChanges()

    http.expectOne(`${publicProjectUrl}/eco-pack`).flush({ data: makeProject('eco-pack', 'EcoPack Bolivia') })
    http.expectOne(`${publicProjectUrl}/unavailable-project`).flush({}, { status: 404, statusText: 'Not Found' })
    http.expectOne(`${publicProjectUrl}/temporary-error`).flush({}, { status: 503, statusText: 'Unavailable' })
    fixture.detectChanges()

    expect(fixture.nativeElement.textContent).toContain('EcoPack Bolivia')
    expect(fixture.nativeElement.textContent).toContain('Este proyecto ya no está publicado o disponible.')
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar los datos públicos de este proyecto.')
    const retry = fixture.nativeElement.querySelector('.comparison-project-status__retry') as HTMLButtonElement
    expect(retry).toBeDefined()
    retry.click()
    http.expectOne(`${publicProjectUrl}/temporary-error`).flush({ data: makeProject('temporary-error', 'Kawsay Market') })
    fixture.detectChanges()

    expect(fixture.nativeElement.textContent).toContain('EcoPack Bolivia')
    expect(fixture.nativeElement.textContent).toContain('Kawsay Market')
    expect(fixture.nativeElement.textContent).toContain('Este proyecto ya no está publicado o disponible.')
    fixture.destroy()
  })

  it('keeps loaded results when a project is removed and renders a minimum-selection state', () => {
    const fixture = TestBed.createComponent(SavedProjectComparisonComponent)
    fixture.componentRef.setInput('projectIds', ['eco-pack', 'andesolar'])
    fixture.detectChanges()
    http.expectOne(`${publicProjectUrl}/eco-pack`).flush({ data: makeProject('eco-pack', 'EcoPack Bolivia') })
    http.expectOne(`${publicProjectUrl}/andesolar`).flush({ data: makeProject('andesolar', 'AndeSolar') })
    fixture.detectChanges()

    const removed: string[] = []
    fixture.componentInstance.projectRemoved.subscribe((projectId) => removed.push(projectId))
    const remove = fixture.nativeElement.querySelector('.comparison-project-heading__remove') as HTMLButtonElement
    remove.click()
    expect(removed).toEqual(['eco-pack'])

    fixture.componentRef.setInput('projectIds', ['andesolar'])
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('table')).toBeNull()
    expect(fixture.nativeElement.textContent).toContain('Selecciona al menos dos proyectos guardados para comparar.')
    expect(fixture.nativeElement.textContent).toContain('Volver a guardados')
    expect(fixture.componentInstance.projects()).toMatchObject([
      { projectId: 'andesolar', status: 'loaded', project: { name: 'AndeSolar' } },
    ])
    http.expectNone(`${publicProjectUrl}/andesolar`)
    fixture.destroy()
  })

  it('updates catalog labels and opportunity types in an open comparison without reloading', () => {
    const fixture = TestBed.createComponent(SavedProjectComparisonComponent)
    fixture.componentRef.setInput('projectIds', ['eco-pack', 'andesolar'])
    fixture.detectChanges()
    const project = makeProject('eco-pack', 'EcoPack Bolivia')
    http.expectOne(`${publicProjectUrl}/eco-pack`).flush({ data: {
      ...project,
      sector: { ...project.sector, slug: 'tecnologia', name: 'Tecnología' },
      tags: [{ ...project.tags[0]!, slug: 'innovacion', name: 'Innovación' }],
    } })
    http.expectOne(`${publicProjectUrl}/andesolar`).flush({ data: makeProject('andesolar', 'AndeSolar') })

    for (const language of ['es', 'en', 'es'] as const) {
      currentLanguage.set(language)
      fixture.detectChanges()
      const table = fixture.nativeElement.querySelector('table') as HTMLTableElement
      expect(table.textContent).toContain(language === 'en' ? 'Technology' : 'Tecnología')
      expect(table.querySelector('.comparison-tag-list li')?.textContent).toBe(language === 'en' ? 'Innovation' : 'Innovación')
      expect(table.querySelector('.comparison-opportunity-list__type')?.textContent).toBe(language === 'en' ? 'Talent' : 'Talento')
      expect(table.textContent).toContain('Desarrollador Frontend')
    }
    fixture.destroy()
  })

  it('shows the translated minimum-selection state without requesting a single project', () => {
    currentLanguage.set('en')
    const fixture = TestBed.createComponent(SavedProjectComparisonComponent)
    fixture.componentRef.setInput('projectIds', ['one-project'])
    fixture.detectChanges()
    expect(fixture.nativeElement.textContent).toContain('Select at least two saved projects to compare.')
    expect(fixture.nativeElement.textContent).toContain('Back to saved projects')
    http.expectNone(() => true)

    currentLanguage.set('es')
    fixture.detectChanges()
    expect(fixture.nativeElement.textContent).toContain('Selecciona al menos dos proyectos guardados para comparar.')
    fixture.destroy()
  })
})

function makeProject(reference: string, name: string): PublicProjectDetail {
  const template = MOCK_PUBLIC_PROJECTS['eco-pack']!
  return {
    ...template,
    id: `id-${reference}`,
    slug: reference,
    name,
    tagline: `${name}: una solución para Bolivia.`,
    description: `Descripción pública de ${name}.`,
    valueProposition: reference === 'andesolar' ? null : `Propuesta de ${name}.`,
    sector: { ...template.sector, id: `sector-${reference}`, slug: `sector-${reference}`, name: `Sector ${reference}` },
    stage: reference === 'andesolar' ? 'EARLY_STAGE' : 'MVP',
    city: reference === 'andesolar' ? 'La Paz' : 'Cochabamba',
    department: reference === 'andesolar' ? 'La Paz' : 'Cochabamba',
    tags: [{ ...template.tags[0]!, id: `tag-${reference}`, slug: `tag-${reference}`, name: `Etiqueta ${reference}` }],
    members: template.members.map((member) => ({ ...member })),
    opportunities: reference === 'eco-pack'
      ? [{
          id: 'open-1',
          title: 'Desarrollador Frontend',
          opportunityType: 'TALENT',
          description: 'Implementa una experiencia web accesible.',
          city: 'Cochabamba',
          department: 'Cochabamba',
          remoteAllowed: true,
          requiredSkills: ['Angular'],
        }]
      : [],
  }
}
