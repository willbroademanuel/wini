declare module '*.css'
declare module '*.svg' {
  const url: string
  export default url
}

// Vite's import.meta.glob (the project does not load vite/client types).
interface ImportMeta {
  glob(pattern: string, options: { eager: true; import: 'default' }): Record<string, unknown>
}
