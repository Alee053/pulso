import type { Routes } from '@angular/router'

export const profileRoute = '/perfil'

export const appRoutes: Routes = [
  { path: profileRoute.slice(1), children: [] },
  { path: '**', children: [] },
]
