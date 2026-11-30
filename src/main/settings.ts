import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import type { AppSettings } from '../shared/types'

const DEFAULTS: AppSettings = {
  audioOutput: 'auto',
  fadeMs: 500,
  duckMusic: true
}

/** Small JSON settings file in the app's userData folder. */
export class Settings {
  private file = path.join(app.getPath('userData'), 'settings.json')
  private value: AppSettings = { ...DEFAULTS }

  load(): void {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      this.value = { ...DEFAULTS, ...raw }
    } catch {
      this.value = { ...DEFAULTS }
    }
  }

  get(): AppSettings {
    return this.value
  }

  set(patch: Partial<AppSettings>): AppSettings {
    this.value = { ...this.value, ...patch }
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file, JSON.stringify(this.value, null, 2))
    } catch (err) {
      console.error('Could not save settings', err)
    }
    return this.value
  }
}
