// As in scripts/check-ui.mjs, the final headless browser can disconnect
// before acknowledging close. Never swallow a still-running browser.
import { rm } from 'node:fs/promises'
export async function closeBrowser(browser, directory) {
  let timer
  try {
    if (browser.isConnected()) {
      await Promise.race([
        browser.close(),
        new Promise((resolve, reject) => {
          timer = setTimeout(() => {
            if (browser.isConnected()) reject(new Error('浏览器未退出'))
            else resolve()
          }, 10000)
        }),
      ])
    }
  } finally {
    clearTimeout(timer)
    await rm(directory, { recursive: true, force: true })
  }
}
