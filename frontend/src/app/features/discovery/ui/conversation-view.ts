import { HttpErrorResponse } from '@angular/common/http'
import {
  afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, input, output,
  signal, viewChild, type OnChanges, type SimpleChanges,
} from '@angular/core'
import { takeUntilDestroyed } from '@angular/core/rxjs-interop'
import type { Subscription } from 'rxjs'
import { currentLanguage } from '../../../core/i18n/language'
import { IconComponent } from '../../../shared/icon/icon'
import { commonStrings } from '../../../shared/strings/common.strings'
import { ConversationMessagesApi } from '../data-access/conversation-messages-api'
import { ConversationLiveUpdates, type ConversationLiveUpdate } from '../data-access/conversation-live-updates'
import type { ConversationMessage } from '../domain/communication'
import { conversationStrings } from '../strings/conversation.strings'
import { reportStrings } from '../strings/report.strings'
import { ActivityDatePipe } from './activity-date'
import { ProfileBlockActionComponent } from './profile-block-action'
import { ReportFormComponent } from './report-form'

type SendError = 'restricted' | 'inactive' | 'invalid' | 'sendFailed'

@Component({
  selector: 'pulso-conversation-view',
  imports: [ActivityDatePipe, IconComponent, ProfileBlockActionComponent, ReportFormComponent],
  templateUrl: './conversation-view.html',
  styleUrl: './conversation-view.css',
})
export class ConversationViewComponent implements OnChanges {
  readonly conversationId = input.required<string>()
  readonly profileId = input.required<string>()
  readonly projectName = input<string | null>(null)
  readonly context = input<string | null>(null)
  readonly closed = output<void>()

  protected readonly strings = conversationStrings
  protected readonly reportStrings = reportStrings
  protected readonly common = commonStrings
  protected readonly language = currentLanguage

  private readonly history = signal<ConversationMessage[]>([])
  // A confirmed send can be newer than the page being read. Keep the API offset
  // tied to contiguous history until pagination reaches the delivered message.
  private readonly delivered = signal<ConversationMessage[]>([])
  protected readonly messages = computed(() => sortMessages([...this.history(), ...this.delivered()]))
  protected readonly historyLength = computed(() => this.history().length)
  protected readonly otherProfileId = computed(() =>
    this.messages().find(message => message.senderProfileId !== this.profileId())?.senderProfileId ?? null,
  )
  protected readonly loading = signal(false)
  protected readonly loaded = signal(false)
  protected readonly loadError = signal<'loadFailed' | 'unavailable' | null>(null)
  protected readonly hasMore = signal(false)
  protected readonly draft = signal('')
  protected readonly sending = signal(false)
  protected readonly sent = signal(false)
  protected readonly connectionState = signal<'connecting' | 'connected' | 'reconnecting'>('connecting')
  protected readonly sendError = signal<SendError | null>(null)
  protected readonly sendUnavailable = computed(() => this.sendError() === 'restricted' || this.sendError() === 'inactive')

  private readonly api = inject(ConversationMessagesApi)
  private readonly liveUpdates = inject(ConversationLiveUpdates)
  private readonly destroyRef = inject(DestroyRef)
  private readonly injector = inject(Injector)
  private readonly timeline = viewChild<ElementRef<HTMLElement>>('timeline')
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading')
  private pageRequest?: Subscription
  private sendRequest?: Subscription
  private recoveryRequest?: Subscription
  private liveRequest?: Subscription
  private recoveryRequested = false
  private recovering = false

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['conversationId'] && !changes['profileId']) return
    this.pageRequest?.unsubscribe()
    this.sendRequest?.unsubscribe()
    this.recoveryRequest?.unsubscribe()
    this.liveRequest?.unsubscribe()
    this.history.set([])
    this.delivered.set([])
    this.draft.set('')
    this.hasMore.set(false)
    this.loaded.set(false)
    this.sending.set(false)
    this.sent.set(false)
    this.connectionState.set('connecting')
    this.sendError.set(null)
    this.recoveryRequested = false
    this.recovering = false
    this.liveRequest = this.liveUpdates.watch(this.conversationId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(update => this.handleLiveUpdate(update))
    this.loadPage(0, true)
  }

  focusHeading(): void {
    this.heading()?.nativeElement.focus({ preventScroll: true })
  }

  protected isNewDay(index: number): boolean {
    if (index === 0) return true
    const messages = this.messages()
    return new Date(messages[index].createdAt).toDateString() !== new Date(messages[index - 1].createdAt).toDateString()
  }

  protected loadMore(): void {
    if (this.loadError()) {
      this.retryLoad()
      return
    }
    if (!this.loading() && !this.sending()) this.loadPage(this.history().length, false)
  }

  protected retryLoad(): void {
    this.loadError.set(null)
    if (!this.loaded()) {
      this.loadPage(0, true)
    } else {
      this.requestRecovery()
    }
  }

  protected send(event: Event, field: HTMLTextAreaElement): void {
    event.preventDefault()
    const body = this.draft().trim()
    if (!body || !this.loaded() || this.loading() || this.sending() || this.sendUnavailable()) return

    field.focus({ preventScroll: true })
    this.sending.set(true)
    this.sent.set(false)
    this.sendError.set(null)
    this.sendRequest = this.api.send(this.conversationId(), body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: message => {
          this.addDelivered(message)
          this.sending.set(false)
          this.draft.set('')
          this.sent.set(true)
          this.scrollToLatest()
          if (!this.hasMore()) this.loadMore()
        },
        error: (error: HttpErrorResponse) => {
          this.sending.set(false)
          switch (error.error?.code) {
            case 'messaging_blocked': this.sendError.set('restricted'); return
            case 'conversation_not_active': this.sendError.set('inactive'); return
            case 'conversation_not_found': this.onUnavailable(); return
          }
          this.sendError.set(error.status === 400 ? 'invalid' : 'sendFailed')
        },
      })
  }

  private loadPage(offset: number, opening: boolean): void {
    this.loading.set(true)
    this.loadError.set(null)
    this.pageRequest = this.api.list(this.conversationId(), offset)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data, meta }) => {
          this.mergeHistory(data)
          this.hasMore.set(meta.hasMore)
          this.loaded.set(true)
          this.loading.set(false)
          if (opening && !meta.hasMore) this.scrollToLatest()
          if (this.recoveryRequested) this.requestRecovery()
        },
        error: (error: HttpErrorResponse) => {
          this.loading.set(false)
          if (error.status === 404) this.onUnavailable()
          else this.loadError.set('loadFailed')
        },
      })
  }

  private scrollToLatest(): void {
    afterNextRender(() => {
      const container = this.timeline()?.nativeElement
      if (container) container.scrollTop = container.scrollHeight
    }, { injector: this.injector })
  }

  private onUnavailable(): void {
    this.liveRequest?.unsubscribe()
    this.recoveryRequest?.unsubscribe()
    this.connectionState.set('connecting')
    this.recoveryRequested = false
    this.recovering = false
    this.history.set([])
    this.delivered.set([])
    this.draft.set('')
    this.sent.set(false)
    this.hasMore.set(false)
    this.loaded.set(false)
    this.loadError.set('unavailable')
  }

  private handleLiveUpdate(update: ConversationLiveUpdate): void {
    if (update.type === 'connected') {
      this.connectionState.set('connected')
      this.requestRecovery()
      return
    }
    if (update.type === 'reconnecting') {
      this.connectionState.set('reconnecting')
      return
    }
    if (update.type === 'message') {
      if (update.message.conversationId !== this.conversationId()) return
      const shouldScroll = this.isNearBottom()
      this.addDelivered(update.message)
      if (shouldScroll) this.scrollToLatest()
    }
  }

  private requestRecovery(): void {
    this.recoveryRequested = true
    if (!this.loaded() || this.loading() || this.recovering) return

    this.recovering = true
    this.recoveryRequested = false
    const readNextPage = (): void => {
      this.recoveryRequest = this.api.list(this.conversationId(), this.history().length)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: ({ data, meta }) => {
            const shouldScroll = this.isNearBottom()
            this.mergeHistory(data)
            this.hasMore.set(meta.hasMore)
            if (shouldScroll && data.length) this.scrollToLatest()
            if (meta.hasMore) {
              readNextPage()
              return
            }
            this.recovering = false
            if (this.recoveryRequested) this.requestRecovery()
          },
          error: () => {
            this.recovering = false
            this.loadError.set('loadFailed')
          },
        })
    }
    readNextPage()
  }

  private mergeHistory(page: readonly ConversationMessage[]): void {
    this.history.update(messages => {
      const byId = new Map(messages.map(message => [message.id, message]))
      for (const message of page) byId.set(message.id, message)
      return sortMessages([...byId.values()])
    })
    const historyIds = new Set(this.history().map(message => message.id))
    this.delivered.update(messages => sortMessages(messages.filter(message => !historyIds.has(message.id))))
  }

  private addDelivered(message: ConversationMessage): void {
    if (this.messages().some(existing => existing.id === message.id)) return
    this.delivered.update(messages => sortMessages([...messages, message]))
  }

  private isNearBottom(): boolean {
    const container = this.timeline()?.nativeElement
    if (!container) return true
    return container.scrollHeight - container.scrollTop - container.clientHeight < 80
  }
}

function sortMessages(messages: ConversationMessage[]): ConversationMessage[] {
  return messages.sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt)
    || left.id.localeCompare(right.id))
}
