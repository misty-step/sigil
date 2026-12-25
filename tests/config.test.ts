import { it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

it('isolates production routes and storage from preview and development', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
  const { env: { production, preview, dev } } = config
  assert.ok(production.kv_namespaces[0].id)
  assert.ok(production.r2_buckets[0].bucket_name)
  assert.equal(production.preview_urls, false)
  for (const other of [config, preview, dev]) {
    assert.notEqual(other.name, production.name)
    assert.deepEqual(other.routes, [])
    assert.notEqual(other.kv_namespaces[0].id, production.kv_namespaces[0].id)
    assert.notEqual(other.r2_buckets[0].bucket_name, production.r2_buckets[0].bucket_name)
    assert.deepEqual(other.durable_objects.bindings, [{ name: 'QUOTA', class_name: 'ForgeQuota' }])
  }

  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.match(scripts['preview:deploy'], /--env preview/)
  assert.match(scripts['dev:worker'], /--env dev/)
  assert.match(scripts.deploy, /--env production/)
})
