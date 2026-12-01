import { Desktop, Moon, Sun } from '@phosphor-icons/react'
import { useTheme, type ThemePref } from './ThemeContext'

const OPTIONS: { value: ThemePref; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light theme', Icon: Sun },
  { value: 'system', label: 'Match system theme', Icon: Desktop },
  { value: 'dark', label: 'Dark theme', Icon: Moon },
]

/** Three-way switch: light, follow the system, dark. Uses aria-pressed so it reads correctly to screen readers. */
export function ThemeToggle() {
  const { pref, setPref } = useTheme()
  return (
    <div className="segmented" role="group" aria-label="Colour theme">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button key={value} type="button" aria-label={label} aria-pressed={pref === value} title={label} onClick={() => setPref(value)} style={{ padding: '0.3rem 0.5rem', lineHeight: 0 }}>
          <Icon size={16} weight={pref === value ? 'fill' : 'bold'} aria-hidden />
        </button>
      ))}
    </div>
  )
}
