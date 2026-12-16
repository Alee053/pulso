import { CommonModule } from '@angular/common'
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core'
import { Subscription, take } from 'rxjs'
import { IconComponent } from '../../../shared/icon/icon'
import { PublicProjectApi, type PublicProjectError } from '../data-access/public-project-api'
import type { PublicProjectDetail } from '../domain/startup'
import { catalogLabel } from '../strings/catalog.strings'
import { opportunitySkillsStrings } from '../strings/opportunity-skills.strings'
import { projectStageStrings } from '../strings/project.strings'
import { savedStrings } from '../strings/saved.strings'

export type ComparisonProjectState =
  | { projectId: string; status: 'loading' }
  | { projectId: string; status: 'loaded'; project: PublicProjectDetail }
  | { projectId: string; status: 'unavailable' }
  | { projectId: string; status: 'error'; retryable: boolean }

@Component({
  selector: 'pulso-saved-project-comparison',
  standalone: true,
  imports: [CommonModule, IconComponent],
  templateUrl: './saved-project-comparison.html',
  styleUrl: './saved-project-comparison.css',
})
export class SavedProjectComparisonComponent implements OnChanges, OnDestroy {
  readonly strings = savedStrings
  readonly catalogLabel = catalogLabel
  readonly projects = signal<ComparisonProjectState[]>([])

  @Input() projectIds: string[] = []
  @Output() returnRequested = new EventEmitter<void>()
  @Output() projectRemoved = new EventEmitter<string>()
  @Output() clearRequested = new EventEmitter<void>()

  private readonly api = inject(PublicProjectApi)
  private requests = new Subscription()
  private generation = 0

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectIds']) this.loadSelection()
  }

  ngOnDestroy(): void {
    this.generation += 1
    this.requests.unsubscribe()
  }

  private loadSelection(): void {
    this.generation += 1
    const generation = this.generation
    this.requests.unsubscribe()
    this.requests = new Subscription()

    const previous = new Map(this.projects().map((state) => [state.projectId, state]))
    const ids = [...new Set(this.projectIds)]
    if (ids.length < 2) {
      this.projects.set(ids.flatMap((projectId) => {
        const state = previous.get(projectId)
        return state ? [state] : []
      }))
      return
    }

    this.projects.set(ids.map((projectId) => {
      const state = previous.get(projectId)
      return state?.status === 'loaded' || state?.status === 'unavailable'
        ? state
        : { projectId, status: 'loading' }
    }))

    for (const projectId of ids) {
      const state = previous.get(projectId)
      if (state?.status === 'loaded' || state?.status === 'unavailable') continue
      this.fetchProject(projectId, generation)
    }
  }

  private fetchProject(projectId: string, generation = this.generation): void {
    this.updateProject(projectId, { projectId, status: 'loading' })
    const request = this.api.getPublicDetail(projectId).pipe(take(1)).subscribe({
      next: (project) => {
        if (generation !== this.generation) return
        const next: ComparisonProjectState = project?.id
          ? { projectId, status: 'loaded', project }
          : { projectId, status: 'unavailable' }
        this.updateProject(projectId, next)
      },
      error: (error: PublicProjectError) => {
        if (generation !== this.generation) return
        const next: ComparisonProjectState = error?.status === 404
          ? { projectId, status: 'unavailable' }
          : { projectId, status: 'error', retryable: error?.retryable ?? true }
        this.updateProject(projectId, next)
      },
    })
    this.requests.add(request)
  }

  private updateProject(projectId: string, next: ComparisonProjectState): void {
    this.projects.update((current) => current.map((state) =>
      state.projectId === projectId ? next : state,
    ))
  }

  projectFor(state: ComparisonProjectState): PublicProjectDetail | null {
    return state.status === 'loaded' ? state.project : null
  }

  opportunityTypeLabel(type: string): string {
    const options = opportunitySkillsStrings.typeOptions
    return Object.hasOwn(options, type) ? options[type as keyof typeof options] : type
  }

  stageLabel(stage: string): string {
    return (projectStageStrings as Record<string, string>)[stage] ?? stage
  }

  location(project: PublicProjectDetail): string {
    const parts = [...new Set([project.city, project.department]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part))) ]
    return parts.length ? parts.join(', ') : this.strings.comparisonEmptyValue
  }

  proposal(project: PublicProjectDetail): string {
    return project.valueProposition?.trim()
      || project.description?.trim()
      || this.strings.comparisonEmptyValue
  }

  valueOrFallback(value: string | null | undefined): string {
    return value?.trim() || this.strings.comparisonEmptyValue
  }

  retry(projectId: string): void {
    this.fetchProject(projectId)
  }

  remove(projectId: string): void {
    this.projectRemoved.emit(projectId)
  }

  removeLabel(state: ComparisonProjectState, index: number): string {
    const name = state.status === 'loaded'
      ? state.project.name
      : this.strings.comparisonProjectNumber(index + 1)
    return this.strings.comparisonRemove(name)
  }

  isLoading(state: ComparisonProjectState): boolean {
    return state.status === 'loading'
  }
}
