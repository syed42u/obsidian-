import type { DomElementInfo } from './obsidian-shim'

declare global {
  interface Element {
    createEl<K extends keyof HTMLElementTagNameMap>(
      tag: K,
      o?: string | DomElementInfo,
      callback?: (el: HTMLElementTagNameMap[K]) => void,
    ): HTMLElementTagNameMap[K]
    createDiv(o?: string | DomElementInfo, callback?: (el: HTMLDivElement) => void): HTMLDivElement
    createSpan(o?: string | DomElementInfo, callback?: (el: HTMLSpanElement) => void): HTMLSpanElement
    empty(): void
    addClass(...classes: string[]): void
    removeClass(...classes: string[]): void
    toggleClass(cls: string | string[], force?: boolean): void
    hasClass(cls: string): boolean
    setText(val: string | DocumentFragment): void
    appendText(val: string): void
  }

  interface HTMLElement extends Element {
    createEl<K extends keyof HTMLElementTagNameMap>(
      tag: K,
      o?: string | DomElementInfo,
      callback?: (el: HTMLElementTagNameMap[K]) => void,
    ): HTMLElementTagNameMap[K]
    createDiv(o?: string | DomElementInfo, callback?: (el: HTMLDivElement) => void): HTMLDivElement
    createSpan(o?: string | DomElementInfo, callback?: (el: HTMLSpanElement) => void): HTMLSpanElement
    empty(): void
    addClass(...classes: string[]): void
    removeClass(...classes: string[]): void
    toggleClass(cls: string | string[], force?: boolean): void
    hasClass(cls: string): boolean
    setText(val: string | DocumentFragment): void
    appendText(val: string): void
  }

  interface DocumentFragment {
    createEl<K extends keyof HTMLElementTagNameMap>(
      tag: K,
      o?: string | DomElementInfo,
      callback?: (el: HTMLElementTagNameMap[K]) => void,
    ): HTMLElementTagNameMap[K]
    createDiv(o?: string | DomElementInfo, callback?: (el: HTMLDivElement) => void): HTMLDivElement
    createSpan(o?: string | DomElementInfo, callback?: (el: HTMLSpanElement) => void): HTMLSpanElement
  }

  function createFragment(callback?: (el: DocumentFragment) => void): DocumentFragment
}

export {}
