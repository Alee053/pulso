import { TestBed } from '@angular/core/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { currentLanguage } from '../../../core/i18n/language'
import { toStartupViewModel } from '../data-access/startup-view-model'
import { catalogLabel } from '../strings/catalog.strings'
import { DiscoveryViewComponent } from './discovery-view'
import { SavedViewComponent } from './saved-view'

describe('Project catalog labels', () => {
  afterEach(() => currentLanguage.set('es'))

  it('translates a user project in discovery and both collections without changing the API values', () => {
    const project = toStartupViewModel({
      id: 'project-1',
      slug: 'salud-local',
      name: 'Salud local',
      tagline: 'Tecnología para la salud',
      sector: 'Tecnología',
      stage: 'MVP',
      city: 'La Paz',
    })
    const discovery = TestBed.createComponent(DiscoveryViewComponent)
    discovery.componentRef.setInput('currentStartup', project)
    const saved = TestBed.createComponent(SavedViewComponent)
    saved.componentRef.setInput('savedStartups', [project])
    saved.componentRef.setInput('interestedStartups', [project])
    saved.componentRef.setInput('savedCount', 1)
    saved.componentRef.setInput('interestedCount', 1)

    for (const language of ['es', 'en', 'es'] as const) {
      currentLanguage.set(language)
      discovery.detectChanges()
      saved.detectChanges()
      const sector = language === 'en' ? 'Technology' : 'Tecnología'
      expect(discovery.nativeElement.querySelector('.discovery-card__metadata span').textContent).toBe(sector)
      const cards = saved.nativeElement.querySelectorAll('.collection-card')
      expect(cards).toHaveLength(2)
      for (const card of cards) {
        expect(card.querySelector('small').textContent).toContain(sector)
        expect(card.textContent).toContain('Salud local')
        expect(card.textContent).toContain('Tecnología para la salud')
      }
      expect(project).toMatchObject({ id: 'project-1', sector: 'Tecnología', tags: ['technology', 'innovation'] })
    }
  })

  it('preserves unknown names and resolves accented summaries and catalog slugs', () => {
    currentLanguage.set('en')
    expect(catalogLabel('  ENERGÍA LIMPIA ')).toBe('Clean energy')
    expect(catalogLabel({ slug: 'agricultura', name: 'Agricultura' })).toBe('Agriculture')
    expect(catalogLabel({ slug: 'nuevo', name: 'Nuevo sector' })).toBe('Nuevo sector')
    expect(catalogLabel('Otro sector')).toBe('Otro sector')
  })
})
