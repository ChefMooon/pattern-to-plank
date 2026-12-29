import { Check } from '@phosphor-icons/react'
import { useId } from 'react'
import { SPECIES, type SpeciesId } from '@/domain/shared/species'

export function SpeciesPicker({ value, onChange }: { value: SpeciesId; onChange: (speciesId: SpeciesId) => void }) {
  const name = useId()
  return (
    <div className="species-picker" role="radiogroup" aria-label="Quick species">
      {SPECIES.map((species) => {
        const checked = species.id === value
        return (
          <label
            key={species.id}
            className="species-picker__swatch"
            data-checked={checked || undefined}
            title={species.name}
            style={{ background: species.color, color: species.textColor }}
          >
            <input
              className="species-picker__input"
              type="radio"
              name={name}
              value={species.id}
              checked={checked}
              aria-label={species.name}
              onChange={() => onChange(species.id)}
            />
            {checked && <Check size={16} weight="bold" aria-hidden="true" />}
          </label>
        )
      })}
    </div>
  )
}
