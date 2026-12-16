import { catalogLabel } from '../strings/catalog.strings'
import { CommonModule } from '@angular/common'
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, signal } from '@angular/core'
import { IconComponent } from '../../../shared/icon/icon'
import { commonStrings } from '../../../shared/strings/common.strings'
import type { Startup } from '../domain/startup'
import { savedStrings } from '../strings/saved.strings'
import { SavedProjectComparisonComponent } from './saved-project-comparison'
import { StartupThumbComponent } from './startup-thumb'

@Component({
  selector: 'pulso-saved-view',
  standalone: true,
  imports: [CommonModule, IconComponent, SavedProjectComparisonComponent, StartupThumbComponent],
  templateUrl: './saved-view.html',
  styleUrl: './saved-view.css',
})
export class SavedViewComponent implements OnChanges {
  readonly strings = savedStrings
  readonly catalogLabel = catalogLabel
  readonly common = commonStrings
  readonly comparisonSelection = signal<string[]>([])
  readonly comparisonOpen = signal(false)
  @Input() savedStartups: Startup[] = []
  @Input() interestedStartups: Startup[] = []
  @Input() isSavingInteraction = false
  @Input() savedCount = 0
  @Input() interestedCount = 0
  @Input() savedHasMore = false
  @Input() interestedHasMore = false
  @Input() hasLoadedSavedProjects = false
  @Input() hasLoadedInterestedProjects = false
  @Input() isLoadingSavedProjects = false
  @Input() isLoadingInterestedProjects = false
  @Input() savedProjectsErrorMessage: string | null = null
  @Input() interestedProjectsErrorMessage: string | null = null
  @Output() discoverRequested = new EventEmitter<void>()
  @Output() startupSelected = new EventEmitter<Startup>()
  @Output() savedRemoved = new EventEmitter<string>()
  @Output() interestCleared = new EventEmitter<string>()
  @Output() retrySavedRequested = new EventEmitter<void>()
  @Output() retryInterestedRequested = new EventEmitter<void>()
  @Output() loadMoreSavedRequested = new EventEmitter<void>()
  @Output() loadMoreInterestedRequested = new EventEmitter<void>()

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['savedStartups']) {
      const savedIds = new Set(this.savedStartups.map((project) => project.id))
      this.comparisonSelection.update((selection) => selection.filter((id) => savedIds.has(id)))
    }
  }

  isSelectedForComparison(projectId: string): boolean {
    return this.comparisonSelection().includes(projectId)
  }

  toggleComparisonSelection(projectId: string): void {
    const selection = this.comparisonSelection()
    if (selection.includes(projectId)) {
      this.comparisonSelection.set(selection.filter((id) => id !== projectId))
      return
    }

    if (selection.length < 3) {
      this.comparisonSelection.set([...selection, projectId])
    }
  }

  openComparison(): void {
    const count = this.comparisonSelection().length
    if (count >= 2 && count <= 3) this.comparisonOpen.set(true)
  }

  returnToSaved(): void {
    this.comparisonOpen.set(false)
  }

  removeFromComparison(projectId: string): void {
    this.comparisonSelection.update((selection) => selection.filter((id) => id !== projectId))
  }

  removeSavedProject(projectId: string): void {
    this.removeFromComparison(projectId)
    this.savedRemoved.emit(projectId)
  }

  clearComparison(): void {
    this.comparisonSelection.set([])
    this.comparisonOpen.set(false)
  }
}
