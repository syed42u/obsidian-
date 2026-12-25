import { LISTS } from './problem-lists'
import { Modal, Notice, PluginSettingTab, Setting, normalizePath, type ButtonComponent, type SettingDefinitionRender } from 'obsidian'
import { defaultSettings, fieldNames, promptTemplate, queueRules, sameRules, type Settings } from './config'
import { practicePrompt } from './notes'
import type CodingPlugin from './plugin-main'
import type { Limits } from './model'

export function previewPrompt(folder: string, date: string, template: string) {
  return practicePrompt({ title: 'Two Sum', number: 1, id: 'leetcode:1', path: folder + '/Two Sum.md',
    url: 'https://leetcode.com/problems/two-sum/' }, date, template)
}

class ReplanQueueModal extends Modal {
  constructor(private plugin: CodingPlugin, private rules: Limits, private day: string, private folder: string) {
    super(plugin.app)
  }

  override onOpen() {
    const { t } = this.plugin
    this.setTitle(t("Replan today's remaining practice queue?", "Replan today's remaining practice queue?"))
    this.contentEl.createEl('p', { text: t("Rules saved. Yes replaces pending problems, including manual additions and ordering. Completed practice counts toward the new limits. No keeps today's queue and uses the new rules for extra batches and future days.",
      "Rules saved. Yes replaces pending problems, including manual additions and ordering. Completed practice counts toward the new limits. No keeps today's queue and uses the new rules for extra batches and future days.") })
    const actions = this.contentEl.createDiv({ cls: 'modal-button-container' })
    const yes = actions.createEl('button', { text: t('Yes', 'Yes') })
    const no = actions.createEl('button', { cls: 'mod-cta', text: t('No', 'No') })
    no.onclick = () => this.close()
    yes.onclick = () => this.plugin.run(async () => {
      if (yes.disabled) return
      yes.disabled = no.disabled = true
      try {
        if (!this.plugin.ready) {
          new Notice(t('Wait for the problem library to finish indexing, then try again.', 'Wait for the problem library to finish indexing, then try again.'))
          return
        }
        if (!await this.plugin.replanToday(this.day, this.folder, this.rules)) {
          new Notice(t('Could not replan. Check the current day, problem folder and rules.', 'Could not replan. Check the current day, problem folder and rules.'))
        }
        this.close()
      } finally {
        yes.disabled = no.disabled = false
      }
    })
    no.focus()
  }

  override onClose() {
    this.contentEl.empty()
  }
}

type SettingRow = Omit<SettingDefinitionRender, 'render' | 'visible' | 'desc'> & {
  render: (setting: Setting) => void
  desc?: string
}

type SettingsSection = { type: 'group'; heading: string; items: SettingRow[] }

export class PracticeSettings extends PluginSettingTab {
  constructor(private plugin: CodingPlugin) { super(plugin.app, plugin) }

  private draft?: Limits
  override hide() { this.draft = undefined }

  private refreshSettings() {
    if (typeof this.update === 'function') this.update()
    else this.display()
  }

  // Before Obsidian 1.13 the host calls display() directly.
  override display() {
    const root = this.containerEl
    root.empty()
    for (const section of this.getSettingDefinitions()) {
      new Setting(root).setName(section.heading).setHeading()
      for (const def of section.items) {
        const setting = new Setting(root).setName(def.name)
        if (def.desc) setting.setDesc(def.desc)
        def.render(setting)
      }
    }
  }

  override getSettingDefinitions(): SettingsSection[] {
    const { config: s, t } = this.plugin
    const save = (index = false) => this.plugin.run(() => this.plugin.settingsChanged(index, false))
    const sections: SettingsSection[] = []
    const section = (en: string, zh: string) => {
      const items: SettingRow[] = []
      sections.push({ type: 'group', heading: t(en, zh), items })
      return items
    }
    let rows = section('General', 'General')
    const row = (en: string, zh: string, draw: (setting: Setting) => void, desc?: string) => rows.push({
      name: t(en, zh), desc, render: setting => {
        // update() can reuse a row. Its custom children belong to the previous render.
        setting.settingEl.querySelectorAll('.cp-template-tools, .cp-template-preview, .cp-field-error').forEach(el => el.remove())
        draw(setting)
        for (const control of setting.controlEl.querySelectorAll('input, select:not([aria-hidden=true]), textarea')) {
          setting.nameEl.id ||= crypto.randomUUID()
          control.setAttribute('aria-labelledby', setting.nameEl.id)
          if (setting.descEl.textContent) {
            setting.descEl.id ||= crypto.randomUUID()
            control.setAttribute('aria-describedby', setting.descEl.id)
          }
        }
      },
    })
    const issue = (input: HTMLInputElement | HTMLTextAreaElement, message: string, saved: string) => {
      const setting = input.closest('.setting-item')!
      if (setting.querySelector('.cp-field-error')) return
      const hint = setting.querySelector('.setting-item-info')!.createDiv({ cls: 'cp-field-error' })
      const text = hint.createDiv({ text: message, attr: { role: 'alert', id: crypto.randomUUID() } })
      const description = input.getAttribute('aria-describedby') ?? ''
      input.setAttribute('aria-describedby', [description,text.id].filter(Boolean).join(' '))
      input.setAttribute('aria-invalid', 'true')
      function clear() {
        hint.remove()
        input.removeAttribute('aria-invalid')
        if (description) input.setAttribute('aria-describedby', description)
        else input.removeAttribute('aria-describedby')
      }
      input.addEventListener('input', clear, { once: true, capture: true })
      hint.createEl('button', { text: t('Restore saved value', 'Restore saved value') }).onclick = () => {
        input.value = saved
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.focus()
      }
    }
    row('Problem folder', 'Problem folder', folderRow => folderRow.addText(input => {
      input.setValue(s.folder)
      const suggestions = folderRow.controlEl.createEl('datalist', {attr: {id: crypto.randomUUID()}})
      for (const folder of this.app.vault.getAllFolders()) suggestions.createEl('option', {value: folder.path})
      input.inputEl.setAttribute('list', suggestions.id)
      input.inputEl.onblur = () => {
        const folder = normalizePath(input.getValue().trim())
        if (folder === s.folder) return
        if (!folder || !this.app.vault.getFolderByPath(folder) || folder === '/') {
          issue(input.inputEl, t('Choose an existing folder inside this vault.', 'Choose an existing folder inside this vault.'), s.folder)
          return
        }
        s.folder = folder
        save(true)
      }
    }))
    row('Language', 'Language', setting => setting.addDropdown(d => d.addOptions({ auto: t('Follow Obsidian', 'Follow Obsidian'), en: 'English', zh: 'English' })
      .setValue(s.language).onChange(value => {
        s.language = value as Settings['language']
        this.plugin.refreshCommands()
        save()
        this.refreshSettings()
      })))
    const scheduled = this.plugin.scheduledRules
    const baseline = queueRules(scheduled?.rules ?? s)
    const draft = this.draft ?? { ...baseline }
    rows = section('Daily queue rules', 'Daily queue rules')
    const saveDescription = scheduled
      ? t('Editing the rules scheduled for ' + scheduled.from + '.', 'Editing the rules scheduled for ' + scheduled.from + '.')
      : t("Save changes, then choose whether to replan today's queue.", "Save changes, then choose whether to replan today's queue.")
    let saveButton: ButtonComponent | undefined
    const invalid = new Set<string>()
    const updateSave = () => {
      this.draft = draft
      saveButton?.setDisabled(invalid.size > 0 || (!scheduled && sameRules(draft, baseline)))
    }
    const numeric = (key: 'reviewLimit' | 'newLimit', en: string, zh: string, min: number, max: number, desc?: string) =>
      row(en, zh, setting => setting.addText(input => {
        input.inputEl.type = 'number'
        input.inputEl.min = String(min)
        input.inputEl.max = String(max)
        input.setValue(String(draft[key]))
        const edit = () => {
          const raw = input.getValue().trim(), n = Number(raw)
          if (!raw || !Number.isInteger(n) || n < min || n > max) {
            invalid.add(key)
            issue(input.inputEl, t(`Enter a whole number from ${min} to ${max}.`, `Enter a whole number from ${min} to ${max}.`),
              String(baseline[key]))
          } else {
            invalid.delete(key)
            draft[key] = n
          }
          updateSave()
        }
        input.inputEl.oninput = edit
      }), desc)
    const policy = <K extends 'practiceScope' | 'mixPolicy'>(key: K, en: string, zh: string,
      desc: string, options: Record<Limits[K], string>) =>
      row(en, zh, setting => setting.addDropdown(d => d.addOptions(options).setValue(draft[key]).onChange(value => {
        draft[key] = value as Limits[K]
        updateSave()
      })), desc)
    policy('practiceScope', 'Daily practice scope', 'Daily practice scope',
      t('Choose the list for automatic picks and queue suggestions.', 'Choose the list for automatic picks and queue suggestions.'), {
        all: t('All', 'All'), blind75: LISTS.blind75, neetcode150: LISTS.neetcode150, neetcode250: LISTS.neetcode250,
      })
    numeric('reviewLimit', 'Daily review limit', 'Daily review limit', 0, 10000,
      t('Reviews start with the earliest due date.', 'Reviews start with the earliest due date.'))
    numeric('newLimit', 'Daily new problem limit', 'Daily new problem limit', 0, 10000)
    row('Maximum patterns for daily new problems', 'Maximum patterns for daily new problems', setting => setting.addText(input => {
      input.inputEl.type = 'number'
      input.inputEl.min = '1'
      input.setPlaceholder(t('Unlimited', 'Unlimited')).setValue(draft.patternLimit ? String(draft.patternLimit) : '')
      input.onChange(raw => {
        const value = Number(raw)
        if (input.inputEl.validity.badInput || (raw !== '' && (!Number.isSafeInteger(value) || value < 1))) {
          invalid.add('patternLimit')
          issue(input.inputEl, t('Enter a positive whole number or leave blank.', 'Enter a positive whole number or leave blank.'),
            baseline.patternLimit ? String(baseline.patternLimit) : '')
        } else {
          invalid.delete('patternLimit')
          draft.patternLimit = value
        }
        updateSave()
      })
    }))
    policy('mixPolicy', 'Queue order', 'Queue order',
      t('Order the selected problems. Random order is stable for the day.', 'Order the selected problems. Random order is stable for the day.'), {
        'reviews-first': t('Reviews first', 'Reviews first'), 'new-first': t('New problems first', 'New problems first'),
        interleave: t('Alternate review and new', 'Alternate review and new'), random: t('Random', 'Random'),
      })
    row('Save daily rules', 'Save daily rules', setting => setting.addButton(button => {
      saveButton = button.setButtonText(t('Save rules', 'Save rules')).setCta().onClick(() => this.plugin.run(async () => {
        if (invalid.size || button.buttonEl.disabled) return
        const rules = { ...draft }, day = this.plugin.day(), folder = this.plugin.folder
        button.setDisabled(true)
        let saved = false
        try {
          saved = await this.plugin.saveRules(rules, day)
          if (!saved) {
            new Notice(t('The practice day changed. Save the rules again.', 'The practice day changed. Save the rules again.'))
            return
          }
          this.draft = undefined
          this.refreshSettings()
          new ReplanQueueModal(this.plugin, rules, day, folder).open()
        } finally {
          if (!saved && button.buttonEl.isConnected) updateSave()
        }
      }))
      updateSave()
    }), saveDescription)
    rows = section('Template', 'Template')
    row('Practice prompt', 'Practice prompt', setting => {
      setting.settingEl.addClass('cp-template')
      setting.addTextArea(input => {
        const activeTemplate = () => promptTemplate(s, t)
        input.setValue(activeTemplate())
        input.inputEl.id = crypto.randomUUID()
        input.inputEl.rows = 3
        const tools = setting.controlEl.createDiv({ cls: 'cp-template-tools' })
        const preview = setting.controlEl.createEl('pre', { cls: 'cp-template-preview', attr: { id: crypto.randomUUID() } })
        preview.hidden = true
        let edited = false
        const updatePreview = () => {
          // A textarea normalizes line endings in saved templates.
          const template = edited ? input.getValue() : activeTemplate()
          preview.setText(previewPrompt(s.folder, this.plugin.day(), template))
        }
        const expand = tools.createEl('button', {
          text: t('Expand editor', 'Expand editor'), attr: { 'aria-expanded': 'false', 'aria-controls': input.inputEl.id },
        })
        expand.onclick = () => {
          const expanded = input.inputEl.rows === 3
          input.inputEl.rows = expanded ? 10 : 3
          expand.setAttribute('aria-expanded', String(expanded))
          expand.setText(expanded ? t('Collapse editor', 'Collapse editor') : t('Expand editor', 'Expand editor'))
        }
        const show = tools.createEl('button', {
          text: t('Preview sample', 'Preview sample'), attr: { 'aria-expanded': 'false', 'aria-controls': preview.id },
        })
        show.onclick = () => {
          preview.hidden = !preview.hidden
          show.setAttribute('aria-expanded', String(!preview.hidden))
          updatePreview()
        }
        input.inputEl.addEventListener('input', event => {
          edited = event.isTrusted
          if (!preview.hidden) updatePreview()
        })
        tools.createEl('button', {text: t('Restore default', 'Restore default')}).onclick = () => {
          s.practiceOverride = defaultSettings.practiceOverride
          input.setValue(activeTemplate())
          input.inputEl.dispatchEvent(new Event('input', {bubbles:true}))
          save()
        }
        input.inputEl.onblur = () => {
          const value = input.getValue()
          if (!edited) return
          if (!value.trim()) { issue(input.inputEl, t('Enter a template.', 'Enter a template.'), activeTemplate()); return }
          edited = false
          s.practiceOverride = value
          save()
        }
      })
    }, '{{title}} · {{id}} · {{path}} · {{url}} · {{date}}')
    rows = section('Advanced · note property mappings', 'Advanced · note property mappings')
    for (const field of fieldNames) row(field, field, setting => setting.addText(input => {
      input.setValue(s.fields[field])
      input.inputEl.onblur = () => {
        const value = input.getValue().trim()
        this.plugin.run(async () => {
          try {
            const valid = await this.plugin.saveFieldMapping(field, value)
            if (!valid && input.inputEl.isConnected && input.getValue().trim() === value)
              issue(input.inputEl, t('Use a distinct property name for each field.', 'Use a distinct property name for each field.'), s.fields[field])
          } catch (error) {
            if (input.getValue().trim() === value) input.setValue(s.fields[field])
            throw error
          }
        })
      }
    }))
    return sections
  }
}
