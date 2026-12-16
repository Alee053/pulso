import { defineStrings } from '../../../core/i18n/define-strings'
import { recommendationStrings } from './recommendations.strings'

export const catalogStrings = defineStrings(
  {
    agroindustria: 'Agroindustria',
    salud: 'Salud',
    bienestar: 'Bienestar',
    'impacto-social': 'Impacto social',
    'economia-circular': 'Economía circular',
    'inteligencia-artificial': 'Inteligencia artificial',
    'comercio-electronico': 'Comercio electrónico',
    'inclusion-financiera': 'Inclusión financiera',
    agricultura: 'Agricultura',
    'talento-local': 'Talento local',
  },
  {
    agroindustria: 'Agribusiness',
    salud: 'Health',
    bienestar: 'Wellness',
    'impacto-social': 'Social impact',
    'economia-circular': 'Circular economy',
    'inteligencia-artificial': 'Artificial intelligence',
    'comercio-electronico': 'E-commerce',
    'inclusion-financiera': 'Financial inclusion',
    agricultura: 'Agriculture',
    'talento-local': 'Local talent',
  },
)

const signals = {
  sostenibilidad: 'sustainability',
  'energia-limpia': 'clean-energy',
  educacion: 'education',
  tecnologia: 'technology',
  innovacion: 'innovation',
  comercio: 'commerce',
  alimentos: 'food',
  movilidad: 'mobility',
} as const

export function catalogLabel(item: string | { name: string; slug: string }): string {
  const name = typeof item === 'string' ? item : item.name
  // Project summaries only carry the canonical name.
  const slug = typeof item === 'string' ? '' : item.slug
  const key = slug || name.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, '-')
  if (Object.hasOwn(signals, key)) {
    return recommendationStrings.signalLabels[signals[key as keyof typeof signals]]
  }
  return Object.hasOwn(catalogStrings, key) ? catalogStrings[key as keyof typeof catalogStrings] : name
}
