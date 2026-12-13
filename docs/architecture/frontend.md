# Frontend architecture

## Current implementation: Angular standalone

The frontend is an Angular 22 application in the `frontend/` project seam. It uses standalone components, strict TypeScript, Tailwind CSS for utility styling, and feature-oriented source layout.

```text
frontend/src/
├── main.ts                              # Angular browser bootstrap
├── index.html                           # document shell
├── index.css                            # global theme and shared visual primitives
└── app/
    ├── app.ts                           # application composition
    ├── app.config.ts                    # application-wide providers
    ├── core/
    │   ├── auth/                        # Supabase session gateway and interceptor
    │   ├── config/                      # public API/Auth configuration
    │   └── i18n/                        # language state, preference service, and defineStrings
    ├── features/
    │   └── discovery/
    │       ├── application/             # session state and orchestration
    │       ├── data-access/             # mock fixture, HTTP adapter, and view-model mapper
    │       ├── domain/                  # startup types, recommendation and membership policy
    │       └── ui/                      # onboarding, feed, saved, profile, and modal UI
    └── shared/
        ├── brand-mark/                  # stable Pulso brand primitive
        ├── icon/                        # small local icon surface for the prototype
        ├── language-switcher/           # Spanish/English selector
        └── theme-switcher/              # system, light and dark appearance
```

[`PulsoSession`](../../frontend/src/app/features/discovery/application/pulso-session.ts) is the application-facing session module: it owns onboarding completion, the active view, the API-backed discovery feed, saved items, interested items, and learned preference weights. [`recommendations.ts`](../../frontend/src/app/features/discovery/domain/recommendations.ts) is a pure policy module and has no Angular or browser dependency. [`mock-startups.ts`](../../frontend/src/app/features/discovery/data-access/mock-startups.ts) remains a fixture for domain tests, not the runtime catalog source.

[`membership-administration.ts`](../../frontend/src/app/features/discovery/domain/membership-administration.ts) is the interface seam for membership administration: which actions an owner, admin, or member may be offered, and the permission, invalid-transition, and owner-invariant copy. The backend remains the source of truth for transitions.

`ProjectTeamsComponent` offers the opportunity-skill manager only for active
project owners and admins. Its feature adapter calls the authenticated
opportunity and catalog APIs; the public project detail has a separate DTO
containing up to 50 open opportunities and active required-skill names. The
public opportunity ID ties the detail to the authenticated match response and
to the form that creates a contextual connection request.

The application shell opens shared project links at `/proyectos/{reference}`
and signed-in messaging at `/conversaciones` and `/conversaciones/{id}`. The sent and
received request screens also open directly from notifications. The request
and conversation screens own their page and action state. The notifications
screen and the navigation badge share the server's `unreadCount`, refreshed on
sign-in, window focus, and when a notification is marked read.

[`StartupsApi`](../../frontend/src/app/features/discovery/data-access/startups-api.ts) adapts the public `GET /api/v1/startups` catalog contract. Authenticated discovery and product state use [`ProjectInteractionsApi`](../../frontend/src/app/features/discovery/data-access/project-interactions-api.ts) and [`PreferencesApi`](../../frontend/src/app/features/discovery/data-access/preferences-api.ts), which read and write through the Spring API. [`SupabaseAuthGateway`](../../frontend/src/app/core/auth/supabase-auth.gateway.ts) hides the provider client, owns the current session, exposes sign-up/sign-in/sign-out operations, and returns only the current access token to data-access code. [`AuthPanelComponent`](../../frontend/src/app/core/auth/auth-panel.ts) is the small UI surface for local Auth. The global [`authInterceptor`](../../frontend/src/app/core/auth/auth.interceptor.ts) adds that token only to backend API requests without placing Auth or raw URLs in discovery UI components.

[`app-config.ts`](../../frontend/src/app/core/config/app-config.ts) is compiled
with safe local defaults by `angular.json`. The frontend build wrapper
[`build-frontend.mjs`](../../frontend/scripts/build-frontend.mjs) replaces those
values from `PULSO_API_BASE_URL`, `PULSO_SUPABASE_URL`, and
`PULSO_SUPABASE_PUBLISHABLE_KEY` for deployment builds. Only the publishable
key is allowed in the browser bundle; backend credentials are rejected by the
wrapper and are never read as frontend configuration.

The `Startup*` names in this first adapter match the temporary HTTP contract,
not the canonical domain name. The database cutover to `projects` is documented
in [ADR 0004](../adr/0004-project-startup-compatibility.md); the adapter can be
renamed only when its consumers are migrated deliberately.

The former Vite/React demo has been removed from the project. There is one frontend framework and one root development command: `pnpm dev`.

## Boundaries and dependency direction

```text
Angular UI → discovery session/application → domain policy
                                      └──→ feature data-access adapter → HTTP API

Angular HTTP interceptor → Auth gateway → Supabase Auth session
```

- UI components receive inputs and emit user intents. They do not rank startups or own the whole session.
- Application state coordinates feature workflows but does not contain template markup or browser-only rendering details.
- Domain rules accept data and return results. They should remain testable without Angular, HTTP, or a DOM.
- Data-access modules own HTTP requests, transport-to-domain mapping, and test
  fixtures. `StartupsApi` is wired into `PulsoSession`; API failures remain
  visible through the discovery error state instead of falling back to mocks.
- Supabase is an Auth dependency only in the browser. Product data goes through backend adapters so the server remains the authorization boundary.
- Shared components are intentionally small and stable. A feature-local component should move into `shared/` only after a second feature needs the same interface.

These are deep-module seams: the caller-facing surface is small, while the module hides state transitions, ranking policy, or rendering details. Keep the interface stable and the implementation local.

## Feature rules

### State

- Keep ephemeral presentation state in the smallest component that owns it.
- Keep discovery session state in the discovery application module until another feature genuinely shares it.
- Do not introduce a global store for a single feature. Add one only when state ownership and update semantics are clearer than the existing application service.
- Treat loading, empty, error, and retry states as part of every server-backed feature interface.

### Data access

- Keep HTTP clients, Auth session storage, analytics, and retry policy behind feature data-access modules. Product preferences and discovery interactions are stored by the backend; the browser does not keep a second product-data copy in local storage.
- Conversation sends and history remain on the backend HTTP adapter. The live update adapter authenticates STOMP `CONNECT` with the current Supabase access token, subscribes only to the current conversation's private user queue, and uses exponential reconnect plus paginated REST history recovery. It merges by message ID and uses `wss` for secure pages.
- Map transport DTOs to frontend domain types at the adapter seam. Backend field names and nullable transport details must not spread through templates.
- Keep API base URLs and public Auth configuration in the build configuration,
  never in UI components. Missing public Auth values leave the gateway
  inactive; the session gateway persists the browser session and data-access
  errors must remain visible to their caller.
- Prefer a small adapter interface that returns domain results over exposing a concrete HTTP client to every consumer.

### UI and accessibility

- Use semantic elements and meaningful labels for all interactive controls.
- Treat keyboard access, focus management, modal focus trapping, reduced-motion behavior, and visible focus states as acceptance criteria.
- Keep component templates focused on composition and user intent. Move non-trivial policy into a class, application module, or pure domain function.
- Use route-level lazy loading once feature routes exist and the feature weight justifies it.

### Language support (PUL-108)

The interface can switch between Spanish and English without reloading. Spanish is the default and the reference language. Account access, preferences, discovery, project and team management, invitations, membership feedback, activity, and messaging all use bilingual copy.

How it works:

- [`LanguageService`](../../frontend/src/app/core/i18n/language.service.ts) restores the language from `localStorage` (`pulso.language`), ignores invalid values, persists a change, and sets `<html lang>`. The preference belongs to the browser, not to the account, and it falls back to Spanish when storage is unavailable.
- [`defineStrings(es, en)`](../../frontend/src/app/core/i18n/define-strings.ts) turns a strings module into an object with the same shape that reads the current language on every access. Templates keep using `{{ strings.title }}` and `strings.count(2)`. Reads inside templates, `computed`, and `effect` react to a language change because the language is a signal.
- The English module must have exactly the Spanish keys, nested keys, and function parameters, or the project does not compile. [`translated-strings.spec.ts`](../../frontend/src/app/translated-strings.spec.ts) also checks that both languages expose the same texts and that the English texts contain no Spanish characters.
- [`LanguageSwitcherComponent`](../../frontend/src/app/shared/language-switcher/language-switcher.ts) appears on sign-in, invitations, preferences and in the workspace header when its feature flag is enabled. Language names are always written in their own language.

To make another strings module translatable:

1. Wrap it: `export const xStrings = defineStrings({ ...spanish }, { ...english })`. Keep the same key names and add the module to `translated-strings.spec.ts`.
2. Do not copy a string into a class field, a constant, or an array when the module loads, because it would keep the language active at that moment. Read it where it is displayed, or expose it through a getter or `computed`, as `interestOptions` and `projectStageOptions` do.
3. Put every visible text, `aria-label`, placeholder, and error message in the module; do not leave literals in templates.

Discovery, saved and interested lists, and public project details use `catalogLabel` for known sectors and tags. It resolves the catalog slug or the canonical name in project summaries at render time. Unknown labels, skills and user text keep their original values.

Known limits: a message already stored in a signal (for example an error shown a moment ago) keeps its language until it is produced again. The backend keeps its English `ProblemDetail` messages, and the frontend chooses what to show.

### Visual system

`frontend/src/index.css` defines light and dark semantic colors, spacing, radii, type and navigation breakpoints. Opaque stone and graphite surfaces use cobalt for actions and selection. Bricolage Grotesque sets display type and DM Sans sets interface copy. Both fonts ship locally. Feature styles compose the shared form, panel, button, status and page classes.

The default theme follows the device through CSS. A system, light or dark override is stored in `pulso.theme` per browser. The same controls serve sign-in, invitations, preferences and the workspace.

On desktop the workspace has a labeled sidebar. Mobile keeps Discover, Saved and Messages visible beside More. Project cards expose buttons for each gesture. Dialogs contain focus, close on Escape and restore the opener. The app respects reduced motion and reserves space for fixed navigation and device safe areas. [Design decisions and contrast](../research/interfaz-pulso.md) · [Screen gallery](../evidence/interfaz/README.md)

### Naming and files

- Use lower-kebab-case filenames for Angular code.
- Keep a component's TypeScript, template, styles, and test together when separate files are used.
- Name folders after product behavior (`discovery`, `saved`, `profile`), not generic buckets such as `utils`, `helpers`, or `common`.
- Keep feature-local code local until reuse is demonstrated. `shared/` is a curated public surface, not a dumping ground.

## Project teams and invitations

The profile page also hosts administrative [project review](./project-review.md)
for active platform moderators/admins. `ProjectReviewsComponent` owns its queue
and decision state, while `ProjectReviewsApi` adapts the protected backend
contract. Team cards display the publication status and review note returned
by `CurrentProjectsApi`. Review strings support Spanish and English.

`CurrentProjectsApi` reads the authenticated account's paginated active teams.
`ProjectTeamsComponent` owns its page, loading/error/retry state, and account
changes. `MemberInvitationFormComponent` uses the existing membership policy to
show owner/admin controls, while `MemberInvitationsApi` sends create/accept
requests through the Auth interceptor and translates server failures into localizable
feedback. No browser product query goes to Supabase.

`ProjectMembersComponent` owns each team's roster, pagination, inline action
confirmation, and mutation feedback. `ProjectMembersApi` consumes the protected
GET roster and existing PATCH membership contract, validates responses, and maps
recognized failures to localizable copy. Controls and the invitation form use the
roster's persisted actor role; a member sees only the public read projection.
Successful mutations replace the row by membership ID and reload its page for
public fields while preserving other loaded pages. Own role changes update the
parent team permissions; leaving removes that team. Requests and confirmations
are cancelled when the project or authenticated account changes.

`ProjectManagementComponent` uses the authorized current-team projection to
edit project information, request publication review, and archive a project.
It sends only changed information fields through `ProjectsApi`; role checks in
the team view and the backend remain authoritative. The existing review note
and status display remain visible to every active team member.

`ProjectOpportunitySkillsComponent` manages opportunities and their skill
associations inside the same project-team card. It creates a draft for a
non-public project and an open opportunity for a published project, then uses
the backend transition contract for edits and status actions. Reports on
projects, public member profiles, and non-deleted conversation messages reuse
`ReportFormComponent`. `ProfileBlockControlComponent` uses the profile block
adapter beside public member profiles and the active conversation; the backend
enforces bilateral contact policy for new requests, acceptance, and messages.

The Messages view lists accessible conversations from the authorized sent and
received request histories, ordered by request creation date. A private thread
opens from that list, a request, a notification, or its own URL and survives a
reload. The thread supports message history, sending, reporting and profile
blocking. [Conversation behavior](./conversation-messages.md)

`InvitationLink` consumes the initial `invitation` or SMTP `invite` URL fragment before Auth
initialization and observes subsequent fragment changes. It removes the fragment
from the location and holds its token privately in
memory for the acceptance request. The app composes `InvitationAcceptanceComponent`
before onboarding so an invited account can authenticate, accept, or switch
accounts. These components clear stale results on identity changes while keeping
session refreshes for the same account stable. See [member invitation](./member-invitation.md)
for the HTTP contract, token lifecycle, and delivery limitation.

## Current discovery integration

The authenticated discovery feed and its profile collections use the backend API while preserving the domain and UI interfaces:

1. Map the API summary DTO to the discovery domain type without leaking transport fields into templates.
2. Model loading, empty, error, retry, and stale-data behavior in the application module.
3. Decide how much server data is needed for the full startup detail before changing the response contract.
4. Persist onboarding preferences, tag/skill selections, saved projects, feedback decisions, and learned recommendation weights through authenticated backend APIs.
5. Reload saved and interested collections for the active account and discard stale responses when the account changes.
6. Extend the response contract deliberately if the detail view needs more than the current summary.

Do not create a shared TypeScript package for the first endpoint. Generate or share contract artifacts only after repeated cross-project duplication proves that it reduces rather than increases coupling.

See the [Angular style guide](https://angular.dev/style-guide), [Angular file structure reference](https://angular.dev/reference/configs/file-structure), and [current stack](../stack.md).

## Onboarding completion and editing

The catalog adapter loads supported intentions/stages from the backend and active
sectors/tags/skills from its catalog endpoint. Interests use selected tags, as in
the existing domain model. `PulsoSession` owns the draft skill levels, validates
that each selected skill has a level, and saves with `completeOnboarding: true`.
The persisted `onboardingCompletedAt` determines whether onboarding is complete.

Discover and Profile open the same onboarding component for later edits.
Cancelling restores the persisted selections. Saving runs the original
validation. Both actions return to the view that opened the editor. Controls are locked during load/save and
responses from previous authenticated accounts are discarded. Legacy preference
calls using skill IDs remain supported by the backend; see [API](../api.md).
