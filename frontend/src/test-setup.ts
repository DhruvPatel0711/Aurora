import '@testing-library/jest-dom/vitest'

// jsdom has no popovers or modal dialogs yet: enough of them to show and hide.
Object.assign(HTMLElement.prototype, {
  showPopover(this: HTMLElement) { this.style.display = 'block' },
  hidePopover(this: HTMLElement) { this.style.display = '' },
})
Object.assign(HTMLDialogElement.prototype, {
  show(this: HTMLDialogElement) { this.open = true },
  showModal(this: HTMLDialogElement) { this.open = true },
  close(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')) },
})

// jsdom 31.3 has pointer capture, but only for real pointers: it throws for the ones fireEvent makes.
Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {} })
