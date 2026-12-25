import { parse as parseYamlLib, stringify as stringifyYamlLib } from 'yaml'

export interface DomElementInfo {
  cls?: string | string[]
  text?: string | DocumentFragment
  attr?: Record<string, string | number | boolean | null>
  title?: string
  href?: string
  type?: string
  value?: string
}

function applyDomInfo(el: HTMLElement, info?: string | DomElementInfo) {
  if (!info) return
  if (typeof info === 'string') {
    el.className = info
    return
  }
  if (info.cls) {
    const classes = Array.isArray(info.cls) ? info.cls : info.cls.split(/\s+/).filter(Boolean)
    if (classes.length) el.classList.add(...classes)
  }
  if (info.text !== undefined) {
    if (typeof info.text === 'string') el.textContent = info.text
    else el.appendChild(info.text)
  }
  if (info.title !== undefined) el.title = info.title
  if (info.href !== undefined) el.setAttribute('href', info.href)
  if (info.type !== undefined) el.setAttribute('type', info.type)
  if (info.value !== undefined) el.setAttribute('value', info.value)
  if (info.attr) {
    for (const [k, v] of Object.entries(info.attr)) {
      if (v === null || v === undefined) el.removeAttribute(k)
      else el.setAttribute(k, String(v))
    }
  }
}

export function installObsidianDomHelpers() {
  if (typeof Element === 'undefined') return
  const proto = Element.prototype as Element & Record<string, unknown>
  if (!proto.createEl) {
    proto.createEl = function <K extends keyof HTMLElementTagNameMap>(
      this: HTMLElement,
      tag: K,
      o?: string | DomElementInfo,
      callback?: (el: HTMLElementTagNameMap[K]) => void,
    ) {
      const el = this.ownerDocument.createElement(tag)
      applyDomInfo(el, o)
      this.appendChild(el)
      callback?.(el)
      return el
    }
  }
  if (!proto.createDiv) {
    proto.createDiv = function (
      this: HTMLElement,
      o?: string | DomElementInfo,
      callback?: (el: HTMLDivElement) => void,
    ) {
      const el = this.ownerDocument.createElement('div')
      applyDomInfo(el, o)
      this.appendChild(el)
      callback?.(el)
      return el
    }
  }
  if (!proto.createSpan) {
    proto.createSpan = function (
      this: HTMLElement,
      o?: string | DomElementInfo,
      callback?: (el: HTMLSpanElement) => void,
    ) {
      const el = this.ownerDocument.createElement('span')
      applyDomInfo(el, o)
      this.appendChild(el)
      callback?.(el)
      return el
    }
  }
  if (!proto.empty) {
    proto.empty = function (this: HTMLElement) {
      while (this.firstChild) this.removeChild(this.firstChild)
    }
  }
  if (!proto.addClass) {
    proto.addClass = function (this: HTMLElement, ...classes: string[]) {
      for (const c of classes) {
        if (!c) continue
        this.classList.add(...c.split(/\s+/).filter(Boolean))
      }
    }
  }
  if (!proto.removeClass) {
    proto.removeClass = function (this: HTMLElement, ...classes: string[]) {
      for (const c of classes) {
        if (!c) continue
        this.classList.remove(...c.split(/\s+/).filter(Boolean))
      }
    }
  }
  if (!proto.toggleClass) {
    proto.toggleClass = function (this: HTMLElement, cls: string | string[], force?: boolean) {
      const list = Array.isArray(cls) ? cls : cls.split(/\s+/).filter(Boolean)
      for (const c of list) this.classList.toggle(c, force)
    }
  }
  if (!proto.hasClass) {
    proto.hasClass = function (this: HTMLElement, cls: string) {
      return this.classList.contains(cls)
    }
  }
  if (!proto.setText) {
    proto.setText = function (this: HTMLElement, val: string | DocumentFragment) {
      if (typeof val === 'string') this.textContent = val
      else {
        while (this.firstChild) this.removeChild(this.firstChild)
        this.appendChild(val)
      }
    }
  }
  if (!proto.appendText) {
    proto.appendText = function (this: HTMLElement, val: string) {
      this.appendChild(this.ownerDocument.createTextNode(val))
    }
  }

  const fragProto = DocumentFragment.prototype as DocumentFragment & Record<string, unknown>
  if (!fragProto.createEl) {
    fragProto.createEl = function <K extends keyof HTMLElementTagNameMap>(
      this: DocumentFragment,
      tag: K,
      o?: string | DomElementInfo,
      callback?: (el: HTMLElementTagNameMap[K]) => void,
    ) {
      const el = document.createElement(tag)
      applyDomInfo(el, o)
      this.appendChild(el)
      callback?.(el)
      return el
    }
  }
  if (!fragProto.createDiv) {
    fragProto.createDiv = function (
      this: DocumentFragment,
      o?: string | DomElementInfo,
      callback?: (el: HTMLDivElement) => void,
    ) {
      const el = document.createElement('div')
      applyDomInfo(el, o)
      this.appendChild(el)
      callback?.(el)
      return el
    }
  }
  if (!fragProto.createSpan) {
    fragProto.createSpan = function (
      this: DocumentFragment,
      o?: string | DomElementInfo,
      callback?: (el: HTMLSpanElement) => void,
    ) {
      const el = document.createElement('span')
      applyDomInfo(el, o)
      this.appendChild(el)
      callback?.(el)
      return el
    }
  }

  const g = globalThis as Record<string, unknown>
  if (typeof g.createFragment !== 'function') {
    g.createFragment = (callback?: (el: DocumentFragment) => void) => {
      const frag = document.createDocumentFragment()
      callback?.(frag)
      return frag
    }
  }
}

installObsidianDomHelpers()

const ICON_SVGS: Record<string, string> = {
  'arrow-down': '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  'arrow-up': '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  'arrow-up-right': '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  'arrow-up-to-line': '<path d="M5 3h14"/><path d="m18 13-6-6-6 6"/><path d="M12 7v14"/>',
  'calendar-plus': '<path d="M8 2v4"/><path d="M16 2v4"/><path d="M21 13V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8"/><path d="M3 10h18"/><path d="M16 19h6"/><path d="M19 16v6"/>',
  'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  'code-2': '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  ellipsis: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  'file-plus': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 18v-6"/>',
  'file-text': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  forward: '<polyline points="15 17 20 12 15 7"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>',
  'grip-vertical': '<circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>',
  'list-plus': '<path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="M18 9v6"/><path d="M21 12h-6"/>',
  'list-x': '<path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="m19 10-4 4"/><path d="m15 10 4 4"/>',
  pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
}

export function setIcon(parent: HTMLElement, iconId: string) {
  const inner = ICON_SVGS[iconId] ?? ''
  parent.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-${iconId}" aria-hidden="true">${inner}</svg>`
}

export function setTooltip(el: HTMLElement, tooltip: string) {
  el.setAttribute('aria-label', el.getAttribute('aria-label') || tooltip)
  el.title = tooltip
}

export function normalizePath(path: string): string {
  const cleaned = path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '')
  return cleaned || '/'
}

export function parseYaml(yaml: string): unknown {
  return parseYamlLib(yaml)
}

export function stringifyYaml(data: unknown): string {
  return stringifyYamlLib(data)
}

export function getLanguage(): string {
  if (typeof navigator !== 'undefined' && navigator.language) return navigator.language
  return 'en'
}

export const Keymap = {
  isModEvent: (evt?: MouseEvent | KeyboardEvent): boolean | 'tab' | 'split' | 'window' =>
    evt && (evt.metaKey || evt.ctrlKey) ? 'tab' : false,
}

export type Debouncer<T extends unknown[], V> = ((...args: T) => V | undefined) & {
  cancel: () => Debouncer<T, V>
}

export function debounce<T extends unknown[], V>(
  cb: (...args: T) => V,
  timeout = 0,
  resetTimer = false,
): Debouncer<T, V> {
  let timer: number | undefined
  const fn = ((...args: T) => {
    if (timer !== undefined) {
      if (!resetTimer) return undefined
      window.clearTimeout(timer)
    }
    timer = window.setTimeout(() => {
      timer = undefined
      cb(...args)
    }, timeout)
    return undefined
  }) as Debouncer<T, V>
  fn.cancel = () => {
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timer = undefined
    }
    return fn
  }
  return fn
}

export async function requestUrl(req: {
  url: string
  method?: string
  contentType?: string
  headers?: Record<string, string>
  body?: string
  throw?: boolean
}): Promise<{ status: number; text: string; json: unknown; headers: Record<string, string> }> {
  try {
    const res = await fetch(req.url, {
      method: req.method ?? 'GET',
      headers: {
        ...(req.contentType ? { 'Content-Type': req.contentType } : {}),
        ...(req.headers ?? {}),
      },
      body: req.body,
    })
    const text = await res.text()
    let json: unknown = null
    try { json = JSON.parse(text) } catch { json = null }
    return { status: res.status, text, json, headers: {} }
  } catch {
    if (req.throw === false) return { status: 0, text: '', json: null, headers: {} }
    throw new Error('Network request failed (CORS or offline).')
  }
}

export interface EventRef {
  name: string
  callback: (...args: unknown[]) => unknown
}

export class Events {
  private listeners = new Map<string, Set<(...args: unknown[]) => unknown>>()
  on(name: string, callback: (...args: any[]) => unknown): EventRef {
    let set = this.listeners.get(name)
    if (!set) {
      set = new Set()
      this.listeners.set(name, set)
    }
    set.add(callback)
    return { name, callback }
  }
  offref(ref: EventRef) {
    this.listeners.get(ref.name)?.delete(ref.callback)
  }
  trigger(name: string, ...args: unknown[]) {
    const set = this.listeners.get(name)
    if (!set) return
    for (const cb of [...set]) {
      try { cb(...args) } catch (err) { console.error(err) }
    }
  }
}

export class TAbstractFile {
  path: string
  name: string
  vault: Vault
  constructor(vault: Vault, path: string) {
    this.vault = vault
    this.path = path
    this.name = path.split('/').pop() ?? path
  }
}

export class TFolder extends TAbstractFile {}

export class TFile extends TAbstractFile {
  extension: string
  basename: string
  stat: { mtime: number; ctime: number; size: number }
  constructor(vault: Vault, path: string, size = 0) {
    super(vault, path)
    const dot = this.name.lastIndexOf('.')
    this.extension = dot >= 0 ? this.name.slice(dot + 1) : ''
    this.basename = dot >= 0 ? this.name.slice(0, dot) : this.name
    const now = Date.now()
    this.stat = { mtime: now, ctime: now, size }
  }
}

const VAULT_STORAGE_KEY = 'obsidian-coding-practice:vault:v1'
const PLUGIN_DATA_KEY = 'obsidian-coding-practice:data:v1'

type VaultPersistShape = {
  folders: string[]
  files: Record<string, string>
}

export class Vault extends Events {
  private folders = new Map<string, TFolder>()
  private files = new Map<string, TFile>()
  private contents = new Map<string, string>()
  private metadataCache?: MetadataCache

  constructor() {
    super()
    this.loadFromStorage()
    if (!this.folders.has('Coding/Problems')) {
      this.ensureFolder('Coding/Problems', false)
    }
  }

  attachMetadataCache(cache: MetadataCache) {
    this.metadataCache = cache
  }

  private loadFromStorage() {
    try {
      const raw = localStorage.getItem(VAULT_STORAGE_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw) as Partial<VaultPersistShape>
      for (const f of parsed.folders ?? []) {
        this.folders.set(f, new TFolder(this, f))
      }
      for (const [p, body] of Object.entries(parsed.files ?? {})) {
        const parent = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''
        if (parent) this.ensureFolder(parent, false)
        const file = new TFile(this, p, body.length)
        this.files.set(p, file)
        this.contents.set(p, body)
      }
    } catch (err) {
      console.warn('Could not load vault from localStorage:', err)
    }
  }

  private saveTimer: number | undefined
  private saveSuspended = false
  private scheduleSave() {
    if (this.saveSuspended || this.saveTimer !== undefined) return
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = undefined
      this.flushStorage()
    }, 60)
  }

  suspendSave() {
    this.saveSuspended = true
    if (this.saveTimer !== undefined) {
      window.clearTimeout(this.saveTimer)
      this.saveTimer = undefined
    }
  }

  lastSaveError: string | null = null

  resumeAndFlush(): boolean {
    this.saveSuspended = false
    const ok = this.flushStorage()
    this.trigger('bulk-updated')
    return ok
  }

  readSync(path: string): string {
    return this.contents.get(path) ?? this.contents.get(normalizePath(path)) ?? ''
  }

  flushStorage(): boolean {
    try {
      const payload: VaultPersistShape = {
        folders: [...this.folders.keys()],
        files: Object.fromEntries(this.contents.entries()),
      }
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(payload))
      this.lastSaveError = null
      return true
    } catch (err) {
      this.lastSaveError = err instanceof Error ? err.message : 'Browser storage limit reached'
      console.warn('Could not persist vault to localStorage:', err)
      return false
    }
  }

  private ensureFolder(path: string, persist = true): TFolder {
    const norm = normalizePath(path)
    const parts = norm.split('/')
    let acc = ''
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part
      if (!this.folders.has(acc)) {
        this.folders.set(acc, new TFolder(this, acc))
      }
    }
    if (persist) this.scheduleSave()
    return this.folders.get(norm)!
  }

  getFolderByPath(path: string): TFolder | null {
    return this.folders.get(normalizePath(path)) ?? null
  }

  getAllFolders(): TFolder[] {
    return [...this.folders.values()].sort((a, b) => a.path.localeCompare(b.path))
  }

  getFileByPath(path: string): TFile | null {
    return this.files.get(path) ?? this.files.get(normalizePath(path)) ?? null
  }

  getAbstractFileByPath(path: string): TAbstractFile | null {
    const norm = normalizePath(path)
    return this.files.get(norm) ?? this.folders.get(norm) ?? null
  }

  getMarkdownFiles(): TFile[] {
    return [...this.files.values()].filter(f => f.extension.toLowerCase() === 'md')
  }

  async createFolder(path: string): Promise<TFolder> {
    return this.ensureFolder(path)
  }

  async create(path: string, data: string): Promise<TFile> {
    const norm = normalizePath(path)
    if (this.files.has(norm)) throw new Error('File already exists: ' + norm)
    const parent = norm.includes('/') ? norm.slice(0, norm.lastIndexOf('/')) : ''
    if (parent) this.ensureFolder(parent, false)
    const file = new TFile(this, norm, data.length)
    this.files.set(norm, file)
    this.contents.set(norm, data)
    this.scheduleSave()
    this.trigger('create', file)
    this.metadataCache?.trigger('changed', file, data, {})
    return file
  }

  async read(file: TFile): Promise<string> {
    return this.contents.get(file.path) ?? ''
  }

  async cachedRead(file: TFile): Promise<string> {
    return this.contents.get(file.path) ?? ''
  }

  async modify(file: TFile, data: string): Promise<void> {
    this.contents.set(file.path, data)
    file.stat.mtime = Date.now()
    file.stat.size = data.length
    this.scheduleSave()
    this.trigger('modify', file)
    this.metadataCache?.trigger('changed', file, data, {})
  }

  async process(file: TFile, fn: (data: string) => string): Promise<string> {
    const current = this.contents.get(file.path) ?? ''
    const next = fn(current)
    if (next !== current) {
      await this.modify(file, next)
    }
    return next
  }

  async delete(file: TAbstractFile): Promise<void> {
    if (file instanceof TFile) {
      this.files.delete(file.path)
      this.contents.delete(file.path)
    } else {
      this.folders.delete(file.path)
    }
    this.scheduleSave()
    this.trigger('delete', file)
  }

  async rename(file: TAbstractFile, newPath: string): Promise<void> {
    const oldPath = file.path
    const norm = normalizePath(newPath)
    if (file instanceof TFile) {
      const body = this.contents.get(oldPath) ?? ''
      this.files.delete(oldPath)
      this.contents.delete(oldPath)
      file.path = norm
      file.name = norm.split('/').pop() ?? norm
      this.files.set(norm, file)
      this.contents.set(norm, body)
    }
    this.scheduleSave()
    this.trigger('rename', file, oldPath)
  }

  clearAll() {
    const oldFiles = [...this.files.values()]
    this.files.clear()
    this.contents.clear()
    this.folders.clear()
    this.lastSaveError = null
    this.ensureFolder('Coding/Problems', false)
    for (const file of oldFiles) {
      this.trigger('delete', file)
    }
    try {
      localStorage.removeItem(VAULT_STORAGE_KEY)
      localStorage.removeItem(PLUGIN_DATA_KEY)
    } catch { /* ignore */ }
    this.trigger('bulk-updated')
  }
}

export class MetadataCache extends Events {}

export class FileManager {
  constructor(private vault: Vault) {}
  async processFrontMatter(file: TFile, fn: (fm: Record<string, unknown>) => void): Promise<void> {
    await this.vault.process(file, text => {
      const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
      const fm: Record<string, unknown> = match
        ? ((parseYamlLib(match[1]) as Record<string, unknown> | null) ?? {})
        : {}
      const body = match ? text.slice(match[0].length) : text
      fn(fm)
      const header = stringifyYamlLib(fm).trimEnd()
      return `---\n${header}\n---\n${body}`
    })
  }
}

export interface ViewState {
  type: string
  state?: Record<string, unknown>
  active?: boolean
  pinned?: boolean
}

export interface ViewStateResult {
  history?: boolean
}

export abstract class View {
  app: App
  leaf: WorkspaceLeaf
  containerEl: HTMLElement
  contentEl: HTMLElement
  private cleanups: (() => void)[] = []

  constructor(leaf: WorkspaceLeaf) {
    this.leaf = leaf
    this.app = leaf.app
    this.containerEl = document.createElement('div')
    this.containerEl.className = 'workspace-leaf-content'
    this.contentEl = this.containerEl.createDiv({ cls: 'view-content' })
  }

  getViewType(): string { return 'empty' }
  getDisplayText(): string { return '' }
  getIcon(): string { return 'file-text' }
  getState(): Record<string, unknown> { return {} }
  async setState(_state: unknown, _result: ViewStateResult): Promise<void> {}
  async onOpen(): Promise<void> {}
  async onClose(): Promise<void> {
    for (const fn of this.cleanups.splice(0)) fn()
  }

  registerDomEvent<K extends keyof HTMLElementEventMap>(
    el: HTMLElement | Document | Window,
    type: K,
    cb: (ev: HTMLElementEventMap[K]) => unknown,
  ) {
    el.addEventListener(type, cb as EventListener)
    this.cleanups.push(() => el.removeEventListener(type, cb as EventListener))
  }
}

export abstract class ItemView extends View {}

export class FileView extends ItemView {
  file: TFile | null = null
  override getViewType() { return 'markdown' }
  override getDisplayText() { return this.file?.basename ?? 'Note' }
  override getState() { return { file: this.file?.path } }
  async onLoadFile(file: TFile) { this.file = file }
}

class EmptyView extends ItemView {
  override getViewType() { return 'empty' }
}

export class WorkspaceLeaf {
  app: App
  view: View
  parent: unknown
  private state: ViewState = { type: 'empty', state: {} }

  constructor(app: App, parent: unknown) {
    this.app = app
    this.parent = parent
    this.view = new EmptyView(this)
  }

  getRoot() { return this.parent }
  getViewState(): ViewState { return this.state }

  async setViewState(viewState: ViewState) {
    if (this.state.type !== viewState.type) {
      await this.view.onClose()
      const factory = this.app.workspace.viewRegistry.get(viewState.type)
      this.view = factory ? factory(this) : new EmptyView(this)
      this.state = { ...viewState, state: viewState.state ?? {} }
      await this.view.onOpen()
      this.app.workspace.mountLeaf(this)
    } else {
      this.state = { ...this.state, ...viewState, state: viewState.state ?? this.state.state ?? {} }
    }
    await this.view.setState(this.state.state ?? {}, {})
    this.app.workspace.trigger('active-leaf-change', this)
  }

  async openFile(file: TFile, _openState?: { active?: boolean }) {
    this.state = { type: 'markdown', state: { file: file.path } }
    if (!(this.view instanceof FileView)) {
      await this.view.onClose()
      this.view = new FileView(this)
    }
    await (this.view as FileView).onLoadFile(file)
    this.app.workspace.openNoteDrawer(file)
    this.app.workspace.trigger('file-open', file)
    this.app.workspace.trigger('active-leaf-change', this)
  }
}

export class Workspace extends Events {
  app: App
  rootSplit = {}
  viewRegistry = new Map<string, (leaf: WorkspaceLeaf) => View>()
  leaves: WorkspaceLeaf[] = []
  private activeLeaf: WorkspaceLeaf | null = null
  private ready = false
  private readyCallbacks: (() => void)[] = []
  private mountHandler?: (leaf: WorkspaceLeaf) => void
  private noteDrawerHandler?: (file: TFile | null) => void

  constructor(app: App) {
    super()
    this.app = app
  }

  setMountHandler(cb: (leaf: WorkspaceLeaf) => void) {
    this.mountHandler = cb
  }

  setNoteDrawerHandler(cb: (file: TFile | null) => void) {
    this.noteDrawerHandler = cb
  }

  openNoteDrawer(file: TFile | null) {
    this.noteDrawerHandler?.(file)
  }

  mountLeaf(leaf: WorkspaceLeaf) {
    this.mountHandler?.(leaf)
  }

  getMostRecentLeaf(): WorkspaceLeaf | null {
    return this.activeLeaf ?? this.leaves[0] ?? null
  }

  getLeavesOfType(type: string): WorkspaceLeaf[] {
    return this.leaves.filter(l => l.getViewState().type === type)
  }

  getLeaf(_newLeaf?: boolean | 'tab' | 'split' | 'window'): WorkspaceLeaf {
    const leaf = new WorkspaceLeaf(this.app, this.rootSplit)
    this.leaves.push(leaf)
    return leaf
  }

  async revealLeaf(leaf: WorkspaceLeaf) {
    this.activeLeaf = leaf
    this.mountHandler?.(leaf)
    if (leaf.getViewState().type === 'markdown' && typeof leaf.getViewState().state?.file === 'string') {
      const f = this.app.vault.getFileByPath(leaf.getViewState().state!.file as string)
      if (f) this.openNoteDrawer(f)
    }
  }

  setActiveLeaf(leaf: WorkspaceLeaf, _params?: { focus?: boolean }) {
    this.activeLeaf = leaf
    this.trigger('active-leaf-change', leaf)
  }

  detachLeavesOfType(type: string) {
    this.leaves = this.leaves.filter(l => l.getViewState().type !== type)
  }

  requestSaveLayout() {}

  onLayoutReady(cb: () => void) {
    if (this.ready) cb()
    else this.readyCallbacks.push(cb)
  }

  markLayoutReady() {
    this.ready = true
    for (const cb of this.readyCallbacks.splice(0)) cb()
  }
}

export interface Command {
  id: string
  name: string
  callback?: () => unknown
  checkCallback?: (checking: boolean) => boolean | void
}

export class App {
  vault: Vault
  metadataCache: MetadataCache
  fileManager: FileManager
  workspace: Workspace
  setting: {
    open: () => void
    openTabById: (id: string) => void
  }
  private openSettingsHandler?: (tabId: string) => void

  constructor() {
    this.vault = new Vault()
    this.metadataCache = new MetadataCache()
    this.vault.attachMetadataCache(this.metadataCache)
    this.fileManager = new FileManager(this.vault)
    this.workspace = new Workspace(this)
    this.setting = {
      open: () => this.openSettingsHandler?.(''),
      openTabById: (id: string) => this.openSettingsHandler?.(id),
    }
  }

  setOpenSettingsHandler(cb: (tabId: string) => void) {
    this.openSettingsHandler = cb
  }
}

export interface PluginManifest {
  id: string
  name: string
  version: string
  minAppVersion?: string
  description?: string
  author?: string
  isDesktopOnly?: boolean
}

export class Plugin {
  app: App
  manifest: PluginManifest
  registeredCommands = new Map<string, Command>()
  settingTabs: PluginSettingTab[] = []
  private cleanups: (() => void)[] = []
  private statusBarHost?: HTMLElement
  private ribbonHandler?: (item: { icon: string; title: string; onClick: (e: MouseEvent) => void }) => void

  constructor(app: App, manifest: PluginManifest) {
    this.app = app
    this.manifest = manifest
  }

  setUiHooks(statusBarHost: HTMLElement, onRibbon: (item: { icon: string; title: string; onClick: (e: MouseEvent) => void }) => void) {
    this.statusBarHost = statusBarHost
    this.ribbonHandler = onRibbon
  }

  async onload() {}
  onunload() {
    for (const fn of this.cleanups.splice(0)) fn()
  }

  async loadData(): Promise<unknown> {
    try {
      const raw = localStorage.getItem(PLUGIN_DATA_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }

  async saveData(data: unknown): Promise<void> {
    try {
      localStorage.setItem(PLUGIN_DATA_KEY, JSON.stringify(data))
    } catch (err) {
      console.warn('Could not save plugin data:', err)
    }
  }

  addStatusBarItem(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'status-bar-item'
    this.statusBarHost?.appendChild(el)
    return el
  }

  addRibbonIcon(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'clickable-icon side-dock-ribbon-action'
    btn.title = title
    btn.setAttribute('aria-label', title)
    setIcon(btn, icon)
    btn.addEventListener('click', callback)
    this.ribbonHandler?.({ icon, title, onClick: callback })
    return btn
  }

  registerView(type: string, viewCreator: (leaf: WorkspaceLeaf) => View) {
    this.app.workspace.viewRegistry.set(type, viewCreator)
  }

  addSettingTab(tab: PluginSettingTab) {
    this.settingTabs.push(tab)
  }

  addCommand(cmd: Command): Command {
    this.registeredCommands.set(cmd.id, cmd)
    return cmd
  }

  removeCommand(id: string) {
    this.registeredCommands.delete(id)
  }

  registerEvent(ref: EventRef) {
    this.cleanups.push(() => {
      this.app.workspace.offref(ref)
      this.app.vault.offref(ref)
      this.app.metadataCache.offref(ref)
    })
  }

  registerDomEvent<K extends keyof HTMLElementEventMap>(
    el: HTMLElement | Document | Window,
    type: K,
    cb: (ev: HTMLElementEventMap[K]) => unknown,
  ) {
    el.addEventListener(type, cb as EventListener)
    this.cleanups.push(() => el.removeEventListener(type, cb as EventListener))
  }

  registerInterval(id: number): number {
    this.cleanups.push(() => window.clearInterval(id))
    return id
  }
}

export class Modal {
  app: App
  containerEl: HTMLElement
  modalEl: HTMLElement
  titleEl: HTMLElement
  contentEl: HTMLElement
  private onKeyDown?: (e: KeyboardEvent) => void

  constructor(app: App) {
    this.app = app
    this.containerEl = document.createElement('div')
    this.containerEl.className = 'modal-container'
    const bg = this.containerEl.createDiv({ cls: 'modal-bg' })
    bg.addEventListener('click', () => this.close())
    this.modalEl = this.containerEl.createDiv({ cls: 'modal' })
    const closeBtn = this.modalEl.createEl('button', {
      cls: 'modal-close-button',
      attr: { type: 'button', 'aria-label': 'Close' },
    })
    closeBtn.innerHTML = '×'
    closeBtn.addEventListener('click', () => this.close())
    this.titleEl = this.modalEl.createDiv({ cls: 'modal-title' })
    this.contentEl = this.modalEl.createDiv({ cls: 'modal-content' })
  }

  setTitle(title: string) {
    this.titleEl.textContent = title
    return this
  }

  open() {
    document.body.appendChild(this.containerEl)
    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        this.close()
      }
    }
    document.addEventListener('keydown', this.onKeyDown)
    this.onOpen()
  }

  close() {
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown)
      this.onKeyDown = undefined
    }
    this.onClose()
    this.containerEl.remove()
  }

  onOpen() {}
  onClose() {}
}

function getNoticeContainer(): HTMLElement {
  let host = document.querySelector<HTMLElement>('.notice-container')
  if (!host) {
    host = document.createElement('div')
    host.className = 'notice-container'
    document.body.appendChild(host)
  }
  return host
}

export class Notice {
  noticeEl: HTMLElement
  messageEl: HTMLElement
  private timer?: number

  constructor(message: string | DocumentFragment, timeout = 5000) {
    const host = getNoticeContainer()
    this.noticeEl = host.createDiv({ cls: 'notice' })
    this.messageEl = this.noticeEl.createDiv({ cls: 'notice-message' })
    this.setMessage(message)
    this.noticeEl.addEventListener('click', () => this.hide())
    if (timeout > 0) {
      this.timer = window.setTimeout(() => this.hide(), timeout)
    }
  }

  setMessage(message: string | DocumentFragment): this {
    this.messageEl.empty()
    if (typeof message === 'string') this.messageEl.textContent = message
    else this.messageEl.appendChild(message)
    return this
  }

  hide() {
    if (this.timer !== undefined) {
      window.clearTimeout(this.timer)
      this.timer = undefined
    }
    this.noticeEl.remove()
  }
}

export class MenuItem {
  title = ''
  icon = ''
  disabled = false
  callback?: () => unknown

  setTitle(title: string) { this.title = title; return this }
  setIcon(icon: string) { this.icon = icon; return this }
  setDisabled(disabled: boolean) { this.disabled = disabled; return this }
  onClick(cb: () => unknown) { this.callback = cb; return this }
}

export class Menu {
  private entries: Array<MenuItem | 'separator'> = []
  private menuEl?: HTMLElement
  private cleanup?: () => void

  addItem(cb: (item: MenuItem) => unknown): this {
    const item = new MenuItem()
    cb(item)
    this.entries.push(item)
    return this
  }

  addSeparator(): this {
    this.entries.push('separator')
    return this
  }

  showAtMouseEvent(evt: MouseEvent) {
    this.showAtPosition({ x: evt.clientX, y: evt.clientY }, (evt.target as HTMLElement | null)?.ownerDocument ?? document)
  }

  showAtPosition(pos: { x: number; y: number }, doc: Document = document) {
    this.hide()
    const el = doc.createElement('div')
    el.className = 'menu'
    el.setAttribute('role', 'menu')
    for (const entry of this.entries) {
      if (entry === 'separator') {
        el.createDiv({ cls: 'menu-separator' })
        continue
      }
      const btn = el.createEl('button', {
        cls: 'menu-item' + (entry.disabled ? ' is-disabled' : ''),
        attr: { type: 'button', role: 'menuitem', ...(entry.disabled ? { disabled: 'true' } : {}) },
      })
      if (entry.icon) {
        const ic = btn.createSpan({ cls: 'menu-item-icon' })
        setIcon(ic, entry.icon)
      }
      btn.createSpan({ cls: 'menu-item-title', text: entry.title })
      if (!entry.disabled) {
        btn.addEventListener('click', e => {
          e.stopPropagation()
          this.hide()
          entry.callback?.()
        })
      }
    }
    doc.body.appendChild(el)
    const rect = el.getBoundingClientRect()
    const x = Math.min(Math.max(8, pos.x), window.innerWidth - rect.width - 8)
    const y = Math.min(Math.max(8, pos.y), window.innerHeight - rect.height - 8)
    el.style.left = `${x}px`
    el.style.top = `${y}px`
    this.menuEl = el

    const onDown = (e: MouseEvent) => {
      if (!el.contains(e.target as Node)) this.hide()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); this.hide() }
    }
    window.setTimeout(() => {
      doc.addEventListener('mousedown', onDown)
      doc.addEventListener('keydown', onKey)
    }, 0)
    this.cleanup = () => {
      doc.removeEventListener('mousedown', onDown)
      doc.removeEventListener('keydown', onKey)
    }
  }

  hide() {
    this.cleanup?.()
    this.cleanup = undefined
    this.menuEl?.remove()
    this.menuEl = undefined
  }
}

export class ButtonComponent {
  buttonEl: HTMLButtonElement
  constructor(containerEl: HTMLElement) {
    this.buttonEl = containerEl.createEl('button', { attr: { type: 'button' } })
  }
  setButtonText(name: string) { this.buttonEl.textContent = name; return this }
  setCta() { this.buttonEl.classList.add('mod-cta'); return this }
  setDisabled(disabled: boolean) { this.buttonEl.disabled = disabled; return this }
  onClick(cb: (evt: MouseEvent) => unknown) {
    this.buttonEl.addEventListener('click', cb)
    return this
  }
}

export class TextComponent {
  inputEl: HTMLInputElement
  constructor(containerEl: HTMLElement) {
    this.inputEl = containerEl.createEl('input', { attr: { type: 'text' } })
  }
  getValue() { return this.inputEl.value }
  setValue(value: string) { this.inputEl.value = value; return this }
  setPlaceholder(placeholder: string) { this.inputEl.placeholder = placeholder; return this }
  onChange(cb: (value: string) => unknown) {
    this.inputEl.addEventListener('input', () => cb(this.inputEl.value))
    return this
  }
}

export class TextAreaComponent {
  inputEl: HTMLTextAreaElement
  constructor(containerEl: HTMLElement) {
    this.inputEl = containerEl.createEl('textarea')
  }
  getValue() { return this.inputEl.value }
  setValue(value: string) { this.inputEl.value = value; return this }
  setPlaceholder(placeholder: string) { this.inputEl.placeholder = placeholder; return this }
  onChange(cb: (value: string) => unknown) {
    this.inputEl.addEventListener('input', () => cb(this.inputEl.value))
    return this
  }
}

export class DropdownComponent {
  selectEl: HTMLSelectElement
  constructor(containerEl: HTMLElement) {
    this.selectEl = containerEl.createEl('select', { cls: 'dropdown' })
  }
  addOptions(options: Record<string, string>) {
    for (const [value, label] of Object.entries(options)) {
      this.selectEl.createEl('option', { text: label, value })
    }
    return this
  }
  setValue(value: string) { this.selectEl.value = value; return this }
  onChange(cb: (value: string) => unknown) {
    this.selectEl.addEventListener('change', () => cb(this.selectEl.value))
    return this
  }
}

export class Setting {
  settingEl: HTMLElement
  infoEl: HTMLElement
  nameEl: HTMLElement
  descEl: HTMLElement
  controlEl: HTMLElement

  constructor(containerEl: HTMLElement) {
    this.settingEl = containerEl.createDiv({ cls: 'setting-item' })
    this.infoEl = this.settingEl.createDiv({ cls: 'setting-item-info' })
    this.nameEl = this.infoEl.createDiv({ cls: 'setting-item-name' })
    this.descEl = this.infoEl.createDiv({ cls: 'setting-item-description' })
    this.controlEl = this.settingEl.createDiv({ cls: 'setting-item-control' })
  }

  setName(name: string) { this.nameEl.textContent = name; return this }
  setDesc(desc: string) { this.descEl.textContent = desc; return this }
  setHeading() { this.settingEl.classList.add('setting-item-heading'); return this }
  addText(cb: (c: TextComponent) => unknown) { cb(new TextComponent(this.controlEl)); return this }
  addTextArea(cb: (c: TextAreaComponent) => unknown) { cb(new TextAreaComponent(this.controlEl)); return this }
  addDropdown(cb: (c: DropdownComponent) => unknown) { cb(new DropdownComponent(this.controlEl)); return this }
  addButton(cb: (c: ButtonComponent) => unknown) { cb(new ButtonComponent(this.controlEl)); return this }
}

export interface SettingDefinitionRender {
  name: string
  desc?: string
  render: (el: HTMLElement) => void
  visible?: () => boolean
}

export abstract class PluginSettingTab {
  app: App
  containerEl: HTMLElement

  constructor(app: App, _plugin: Plugin) {
    this.app = app
    this.containerEl = document.createElement('div')
    this.containerEl.className = 'cp-settings-pane'
  }

  display() {}
  hide() {}
  update?(): void
  getSettingDefinitions(): unknown[] { return [] }
}
