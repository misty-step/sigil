declare module '@misty-step/manaburn/theme.mjs' {
  export const THEME_KEY: string
  export const THEME_MODES: readonly ['system', 'light', 'dark']
  export function createTheme(env?: Window): {
    readonly preference: 'system' | 'light' | 'dark'
    readonly resolved: 'light' | 'dark'
    set(next: 'system' | 'light' | 'dark'): void
    subscribe(listener: (state: { preference: 'system' | 'light' | 'dark'; resolved: 'light' | 'dark' }) => void): () => void
    destroy(): void
  }
}

declare module '@misty-step/manaburn/field.mjs' {
  export function mountField(
    box: HTMLElement,
    canvas: HTMLCanvasElement,
    theme: 'light' | 'dark',
    calmBox?: () => NodeListOf<Element>,
  ): {
    setTheme(to: 'light' | 'dark', origin?: [number, number] | null): void
    setForm(to: 'organic' | 'currents' | 'caustics' | 'bloom' | 'cinders'): void
    pause(on: boolean): void
    tune(opts: Record<string, number>): void
    destroy(): void
  }
}
