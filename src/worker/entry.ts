import { DurableObject } from 'cloudflare:workers'
import { QuotaLedger } from './rateLimit'

export { default } from './index'

export class ForgeQuota extends DurableObject {
  private readonly ledger = new QuotaLedger(this.ctx.storage)

  reserve(ipHash: string, slug: string) {
    return this.ledger.reserve(ipHash, slug)
  }

  refund(id: string) {
    this.ledger.refund(id)
  }
}
