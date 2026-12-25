import { Modal, Notice } from 'obsidian'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type CodingPlugin from './plugin-main'
import { PickProblems } from './ui/queue-picker'

export class QueuePicker extends Modal {
  private root?: Root
  private opener?: HTMLElement

  constructor(private plugin: CodingPlugin) { super(plugin.app) }

  override onOpen() {
    const { t } = this.plugin
    this.opener = this.modalEl.ownerDocument.activeElement as HTMLElement | undefined
    this.setTitle(t('Add practice problems', 'Add practice problems'))
    this.modalEl.addClass('cp-ui', 'cp-picker')
    this.root = createRoot(this.contentEl)
    this.root.render(createElement(PickProblems, {
      plugin: this.plugin, close: () => this.close(),
      save: async (count, day, ids) => {
        const n = await this.plugin.addExtraProblems(count, day, ids)
        if (!n) {
          new Notice(t('The queue changed. Check the current selection.', 'The queue changed. Check the current selection.'))
          return
        }
        new Notice(t('Added ' + n + ' to today', 'Added ' + n + ' to today'))
        this.close()
      },
    }))
  }

  override onClose() {
    this.root?.unmount()
    this.root = undefined
    if (this.opener?.isConnected) this.opener.focus()
  }
}
