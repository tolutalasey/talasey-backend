import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Actor } from '../audit/audit-log.js';
import { AuditService } from '../audit/audit.service.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { parsePostcode } from '../delivery/postcode.js';
import { JobQueue } from '../jobs/job-queue.js';
import { EmailWording, type EmailName } from '../mail/email-wording.js';
import { MAILER, type Mailer } from '../mail/mailer.js';
import { SiteRefresh } from '../site/site-refresh.service.js';
import { SamplesRepository, type OfferState, type SampleRequestRow } from './samples.repository.js';
import type { SampleRequestInput } from './samples.schemas.js';

const SAMPLE_EMAIL = 'sample-email';
// The site caches the samples it offers under this tag.
const SAMPLES_TAG = 'samples';
const OFFER_SUBJECT = 'sample_offer';

export type SampleRequestResult =
  { status: 'placed'; request: SampleRequestRow } | { status: 'invalid'; problems: string[] };

export type OfferResult = { status: 'ok'; id: string } | { status: 'invalid'; problem: string };

const listOf = (request: SampleRequestRow) =>
  request.items.map((item) => `- ${item.productTitle}: ${item.label}`).join('\n');

@Injectable()
export class SamplesService implements OnModuleInit {
  constructor(
    private readonly samples: SamplesRepository,
    private readonly jobs: JobQueue,
    private readonly wording: EmailWording,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly site: SiteRefresh,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.audit.register<OfferState>({
      subject: OFFER_SUBJECT,
      permission: 'orders',
      current: async (executor, id) => {
        const state = await this.samples.offerState(id, executor);
        return state && { productId: state.productId, label: state.label, active: state.active };
      },
      restore: async (executor, id, state) => {
        await this.samples.putOffer(executor, id, state);
        await this.site.refresh([SAMPLES_TAG]);
        return [];
      },
    });
    this.jobs.handle<{ requestId: string; email: EmailName }>(SAMPLE_EMAIL, (job) =>
      this.sendEmail(job.requestId, job.email),
    );
  }

  offers(forShop: boolean) {
    return this.samples.offers({ forShop });
  }

  async createOffer(productHandle: string, label: string, actor: Actor): Promise<OfferResult> {
    const productId = await this.samples.productIdByHandle(productHandle);
    if (!productId)
      return { status: 'invalid', problem: `No product at /products/${productHandle}/` };
    const id = await this.samples.createOffer(productId, label);
    await this.logOffer(actor, id, null);
    await this.site.refresh([SAMPLES_TAG]);
    return { status: 'ok', id };
  }

  async updateOffer(id: string, changes: { label?: string; active?: boolean }, actor: Actor) {
    const before = await this.samples.offerState(id);
    const updated = await this.samples.updateOffer(id, changes);
    if (updated) {
      await this.logOffer(actor, id, before);
      await this.site.refresh([SAMPLES_TAG]);
    }
    return updated;
  }

  async deleteOffer(id: string, actor: Actor) {
    const before = await this.samples.offerState(id);
    const deleted = await this.samples.deleteOffer(id);
    if (deleted) {
      await this.logOffer(actor, id, before, true);
      await this.site.refresh([SAMPLES_TAG]);
    }
    return deleted;
  }

  private async logOffer(
    actor: Actor,
    id: string,
    before: (OfferState & { productTitle: string }) | null,
    deleted = false,
  ) {
    const after = deleted ? null : await this.samples.offerState(id);
    const named = after ?? before;
    const plain = (state: (OfferState & { productTitle: string }) | null) =>
      state && { productId: state.productId, label: state.label, active: state.active };
    await this.audit.record(this.samples.executor, actor, {
      subject: OFFER_SUBJECT,
      subjectId: id,
      label: `Sample: ${named?.productTitle ?? ''} ${named?.label ?? ''}`.trim(),
      before: plain(before),
      after: plain(after),
    });
  }

  async request(input: SampleRequestInput): Promise<SampleRequestResult> {
    const postcode = parsePostcode(input.address.postcode);
    if (!postcode) return { status: 'invalid', problems: ['Enter a UK postcode, like M1 1AE'] };

    const offers = await this.samples.offersByIds(input.offerIds);
    const available = offers.filter((offer) => offer.active);
    if (available.length !== input.offerIds.length) {
      return {
        status: 'invalid',
        problems: ['One of your samples is no longer offered. Take it out and try again.'],
      };
    }

    const request = await this.samples.createRequest({
      email: input.email.trim().toLowerCase(),
      address: { ...input.address, postcode: postcode.formatted },
      items: input.offerIds.map((id) => {
        const offer = available.find((candidate) => candidate.id === id);
        return {
          offerId: id,
          productTitle: offer?.productTitle ?? '',
          productHandle: offer?.productHandle ?? '',
          label: offer?.label ?? '',
        };
      }),
      marketingConsent: input.marketingConsent,
    });
    await this.jobs.enqueue(SAMPLE_EMAIL, { requestId: request.id, email: 'samples-requested' });
    return { status: 'placed', request };
  }

  requests(status?: 'new' | 'dispatched') {
    return this.samples.requests(status);
  }

  async dispatch(id: string, actor: Actor): Promise<SampleRequestRow | null> {
    const request = await this.samples.dispatch(id, actor.name, this.clock());
    if (request)
      await this.jobs.enqueue(SAMPLE_EMAIL, { requestId: request.id, email: 'samples-dispatched' });
    return request;
  }

  private async sendEmail(requestId: string, name: EmailName) {
    const request = await this.samples.findRequest(requestId);
    if (!request) return;
    const email = await this.wording.render(name, {
      name: request.address.firstName,
      requestNumber: `#S${request.number}`,
      samples: listOf(request),
    });
    await this.mailer.send({ to: request.email, ...email });
  }
}
