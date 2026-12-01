import { useTheme } from '../theme/ThemeContext'

// Chart colours per theme. SVG attributes cannot rely on CSS variables everywhere, so the values are resolved here.
const LIGHT = {
  ink: '#1f1f1f',
  accent: '#0b57d0',
  muted: '#bdc1c6',
  axis: '#5f6368',
  grid: '#e3e3e3',
  cursor: '#f0f4f9',
  tooltipBg: '#ffffff',
  tooltipBorder: '#e3e3e3',
  tooltipText: '#1f1f1f',
}
const DARK = {
  ink: '#e3e3e3',
  accent: '#a8c7fa',
  muted: '#5f6368',
  axis: '#9aa0a6',
  grid: '#333537',
  cursor: '#282a2c',
  tooltipBg: '#1e1f20',
  tooltipBorder: '#333537',
  tooltipText: '#e3e3e3',
}

export function useChartColors() {
  const { resolved } = useTheme()
  const c = resolved === 'dark' ? DARK : LIGHT
  return {
    ...c,
    // Line series are told apart by dash pattern as well as colour, so they stay readable without colour.
    series: [
      { stroke: c.ink },
      { stroke: c.accent },
      { stroke: c.ink, dash: '6 4' },
      { stroke: c.muted },
      { stroke: c.accent, dash: '6 4' },
      { stroke: c.axis, dash: '2 3' },
    ] as { stroke: string; dash?: string }[],
    tooltip: {
      border: `1px solid ${c.tooltipBorder}`,
      background: c.tooltipBg,
      borderRadius: 12,
      boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
      fontFamily: '"Google Sans", system-ui, sans-serif',
      fontSize: 12.5,
      color: c.tooltipText,
    },
  }
}
