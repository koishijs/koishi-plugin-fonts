const assert = require('node:assert/strict')
const { resolve } = require('node:path')
const { test } = require('node:test')
const { pathToFileURL } = require('node:url')
const { Context } = require('koishi')
const { default: Puppeteer } = require('koishi-plugin-puppeteer')

require('esbuild-register')
const { default: Fonts4Pptr } = require('../src/index.ts')

async function setup(t) {
  const ctx = new Context()
  const puppeteer = new Puppeteer(ctx, {})
  const adapter = new Fonts4Pptr(ctx)
  const calls = []
  const page = {
    async goto(url, options) { calls.push(['goto', url, options]) },
    async setContent(html) { calls.push(['content', html]) },
    async close() { calls.push(['close']) },
  }

  // Start only the adapter: keep the real page factory but don't launch Chromium.
  puppeteer.browser = { newPage: async () => page, async close() {} }
  ctx.set('puppeteer', puppeteer)
  ctx.set('fonts', {})
  ctx.set('canvas', { createCanvas() {}, render() {} })
  t.after(() => ctx.stop())
  await adapter.start()
  return { puppeteer, calls }
}

test('render navigates to the Puppeteer template exactly once before setting content', async (t) => {
  const { puppeteer, calls } = await setup(t)
  const template = require.resolve('koishi-plugin-puppeteer/index.html')
  await puppeteer.render('<p>test</p>', [], async () => 'done')
  assert.deepEqual(calls, [
    ['goto', pathToFileURL(template).href, undefined],
    ['content', '<p>test</p>'],
    ['close'],
  ])
})

for (const url of [
  'file:///koishi/a%20b/index.html?x=1#title',
  'http://example.org/a?x=1#title',
  'HTTPS://example.org/a%2Fb',
]) {
  test(`page preserves ${url} and navigation options`, async (t) => {
    const { puppeteer, calls } = await setup(t)
    const gotoOptions = { waitUntil: 'load' }
    await puppeteer.page({ url, gotoOptions })
    assert.deepEqual(calls, [['goto', url, gotoOptions]])
  })
}

for (const path of ['pages/a b#1.html', resolve('pages/模板 100%.html')]) {
  test(`page converts the local path ${path} to a file URL`, async (t) => {
    const { puppeteer, calls } = await setup(t)
    await puppeteer.page({ url: path })
    assert.deepEqual(calls, [['goto', pathToFileURL(resolve(path)).href, undefined]])
  })
}

test('page skips navigation when given only content', async (t) => {
  const { puppeteer, calls } = await setup(t)
  await puppeteer.page({ content: '<p>test</p>' })
  assert.deepEqual(calls, [['content', '<p>test</p>']])
})
