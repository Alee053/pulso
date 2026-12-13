import { TestBed } from '@angular/core/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentLanguage } from '../../../core/i18n/language'
import { mockStartups } from '../data-access/mock-startups'
import { savedStrings } from '../strings/saved.strings'
import { SavedViewComponent } from './saved-view'

describe('SavedViewComponent', () => {
  afterEach(() => currentLanguage.set('es'))

  it('removes a saved project independently of an interest decision', () => {
    const startup = mockStartups[0]!
    const fixture = TestBed.createComponent(SavedViewComponent)
    fixture.componentRef.setInput('savedStartups', [startup])
    fixture.componentRef.setInput('savedCount', 1)
    const removed = vi.fn()
    const interest = vi.fn()
    fixture.componentInstance.savedRemoved.subscribe(removed)
    fixture.componentInstance.interestCleared.subscribe(interest)
    fixture.detectChanges()
    fixture.nativeElement.querySelector('.collection-card__remove').click()
    expect(removed).toHaveBeenCalledExactlyOnceWith(startup.id)
    expect(interest).not.toHaveBeenCalled()
  })

  it('allows removing an interested project without exposing public popularity', () => {
    const startup = mockStartups[0]!
    const fixture = TestBed.createComponent(SavedViewComponent)
    fixture.componentRef.setInput('interestedStartups', [startup])
    fixture.componentRef.setInput('interestedCount', 1)
    fixture.componentRef.setInput('hasLoadedSavedProjects', true)
    fixture.componentRef.setInput('hasLoadedInterestedProjects', true)
    const cleared = vi.fn()
    fixture.componentInstance.interestCleared.subscribe(cleared)
    fixture.detectChanges()

    const card = fixture.nativeElement.querySelector('.collection-card--interested') as HTMLElement
    const button = Array.from<HTMLButtonElement>(
      card.querySelectorAll('button'),
    ).find((element) => element.classList.contains('collection-card__remove'))
    expect(card).not.toBeNull()
    expect(button).toBeDefined()
    expect(button!.getAttribute('aria-label')).toBe(`${savedStrings.clearInterest}: ${startup.name}`)
    expect(fixture.nativeElement.querySelector('button button')).toBeNull()
    button!.click()
    expect(cleared).toHaveBeenCalledExactlyOnceWith(startup.id)

    fixture.componentRef.setInput('isSavingInteraction', true)
    fixture.detectChanges()
    expect(button!.disabled).toBe(true)
    fixture.destroy()
  })

  it('selects two or three saved projects and disables a fourth selection', () => {
    const saved = mockStartups.slice(0, 4)
    const fixture = TestBed.createComponent(SavedViewComponent)
    fixture.componentRef.setInput('savedStartups', saved)
    fixture.componentRef.setInput('savedCount', saved.length)
    const removed = vi.fn()
    fixture.componentInstance.savedRemoved.subscribe(removed)
    fixture.detectChanges()

    const compareButtons = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('.collection-card__compare'),
    )
    const compareNow = fixture.nativeElement.querySelector('.comparison-picker__actions .solid-button') as HTMLButtonElement
    expect(compareNow.disabled).toBe(true)

    compareButtons[0]!.click()
    fixture.detectChanges()
    expect(compareNow.disabled).toBe(true)
    expect(compareButtons[0]!.getAttribute('aria-pressed')).toBe('true')
    fixture.componentInstance.openComparison()
    expect(fixture.componentInstance.comparisonOpen()).toBe(false)
    compareButtons[1]!.click()
    fixture.detectChanges()
    expect(fixture.componentInstance.comparisonSelection()).toEqual(saved.slice(0, 2).map(({ id }) => id))
    expect(compareNow.disabled).toBe(false)

    compareButtons[2]!.click()
    fixture.detectChanges()
    expect(fixture.componentInstance.comparisonSelection()).toEqual(saved.slice(0, 3).map(({ id }) => id))
    expect(compareButtons[3]!.disabled).toBe(true)
    compareButtons[3]!.click()
    expect(fixture.componentInstance.comparisonSelection()).toHaveLength(3)
    expect(fixture.componentInstance.savedStartups).toEqual(saved)
    expect(removed).not.toHaveBeenCalled()

    fixture.componentRef.setInput('savedStartups', saved.slice(0, 2))
    fixture.detectChanges()
    expect(fixture.componentInstance.comparisonSelection()).toEqual(saved.slice(0, 2).map(({ id }) => id))
    fixture.componentInstance.openComparison()
    expect(fixture.componentInstance.comparisonOpen()).toBe(true)
    fixture.destroy()
  })

  it('removes and clears temporary selection without changing saved projects', () => {
    const saved = mockStartups.slice(0, 3)
    const fixture = TestBed.createComponent(SavedViewComponent)
    fixture.componentRef.setInput('savedStartups', saved)
    fixture.componentRef.setInput('savedCount', saved.length)
    const removed = vi.fn()
    fixture.componentInstance.savedRemoved.subscribe(removed)
    fixture.detectChanges()

    const compareButtons = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('.collection-card__compare'),
    )
    compareButtons[0]!.click()
    compareButtons[1]!.click()
    fixture.detectChanges()
    compareButtons[0]!.click()
    fixture.detectChanges()
    expect(fixture.componentInstance.comparisonSelection()).toEqual([saved[1]!.id])

    const clear = fixture.nativeElement.querySelector('.comparison-picker__actions .contact-button') as HTMLButtonElement
    clear.click()
    fixture.detectChanges()
    expect(fixture.componentInstance.comparisonSelection()).toEqual([])
    expect(fixture.componentInstance.savedStartups).toEqual(saved)
    expect(removed).not.toHaveBeenCalled()
    fixture.destroy()
  })

  it('keeps the saved projects view translated when the language changes', () => {
    currentLanguage.set('en')
    const fixture = TestBed.createComponent(SavedViewComponent)
    fixture.componentRef.setInput('savedStartups', mockStartups.slice(0, 2))
    fixture.componentRef.setInput('savedCount', 2)
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Your collection')
    expect(fixture.nativeElement.querySelector('.comparison-picker .eyebrow')?.textContent).toContain('Compare saved projects')

    currentLanguage.set('es')
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Tu colección')
    fixture.destroy()
  })
})
