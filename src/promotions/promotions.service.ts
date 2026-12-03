import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Actor } from '../audit/audit-log.js';
import { AuditService } from '../audit/audit.service.js';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { Database, Executor } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { isUniqueViolation } from '../database/errors.js';
import { promotions } from '../database/schema/index.js';
import {
  applyPromotions,
  normaliseCode,
  type Promotion,
  type PromotionOutcome,
} from './promotion-rules.js';

export type PromotionRow = typeof promotions.$inferSelect;

export interface PromotionInput {
  name: string;
  code: string | null;
  kind: Promotion['kind'];
  value: number;
  minSpendPence: number;
  startsAt: Date;
  endsAt: Date | null;
  maxUses: number | null;
  active: boolean;
}

const SUBJECT = 'promotion';

// What the change log keeps of a promotion; its use count is left to run on its own.
type PromotionState = PromotionInput & { createdBy: string };

const stateOf = (row: PromotionRow): PromotionState => ({
  name: row.name,
  code: row.code,
  kind: row.kind,
  value: row.value,
  minSpendPence: row.minSpendPence,
  startsAt: row.startsAt,
  endsAt: row.endsAt,
  maxUses: row.maxUses,
  active: row.active,
  createdBy: row.createdBy,
});

// Dates come back from the log as text.
const revived = (state: PromotionState): PromotionState => ({
  ...state,
  startsAt: new Date(state.startsAt),
  endsAt: state.endsAt ? new Date(state.endsAt) : null,
});

export type PromotionChange =
  | { status: 'ok'; promotion: PromotionRow }
  | { status: 'not-found' }
  | { status: 'invalid'; problem: string };

function inputProblem(input: PromotionInput): string | null {
  if (input.kind === 'percent' && (input.value < 1 || input.value > 90))
    return 'A percentage off is between 1 and 90';
  if (input.kind === 'amount' && input.value < 1) return 'Enter how much to take off';
  if (input.endsAt && input.endsAt <= input.startsAt) return 'The end must be after the start';
  if (input.code !== null && !/^[A-Z0-9-]{3,20}$/.test(input.code))
    return 'Codes are 3 to 20 letters, numbers or hyphens';
  return null;
}

@Injectable()
export class PromotionsService implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.audit.register<PromotionState>({
      subject: SUBJECT,
      permission: 'catalogue',
      current: async (executor, id) => {
        const [row] = await executor.select().from(promotions).where(eq(promotions.id, id));
        return row ? stateOf(row) : null;
      },
      restore: async (executor, id, state) => {
        if (!state) {
          await executor.delete(promotions).where(eq(promotions.id, id));
          return [];
        }
        const values = revived(state);
        const problem = inputProblem(values);
        if (problem) return [problem];
        await executor
          .insert(promotions)
          .values({ id, ...values })
          .onConflictDoUpdate({ target: promotions.id, set: values });
        return [];
      },
    });
  }

  list(): Promise<PromotionRow[]> {
    return this.db.select().from(promotions).orderBy(asc(promotions.name));
  }

  async price(
    basket: { itemsPence: number; deliveryPence: number; code: string | null },
    now: Date,
    executor: Executor = this.db,
  ): Promise<PromotionOutcome> {
    const all = await executor.select().from(promotions).where(eq(promotions.active, true));
    return applyPromotions(all, { ...basket, now });
  }

  // Counts a use of each code on the order, so a limited code runs out.
  async recordUse(executor: Executor, ids: string[]) {
    if (ids.length === 0) return;
    await executor
      .update(promotions)
      .set({ uses: sql`${promotions.uses} + 1` })
      .where(inArray(promotions.id, ids));
  }

  async create(input: PromotionInput, actor: Actor): Promise<PromotionChange> {
    return this.save(input, (values) =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(promotions)
          .values({ ...values, createdBy: actor.name })
          .returning();
        if (row) await this.log(tx, actor, row.id, row.name, null, stateOf(row));
        return row ?? null;
      }),
    );
  }

  async update(id: string, input: PromotionInput, actor: Actor): Promise<PromotionChange> {
    return this.save(input, (values) =>
      this.db.transaction(async (tx) => {
        const [before] = await tx.select().from(promotions).where(eq(promotions.id, id));
        const [row] = await tx
          .update(promotions)
          .set(values)
          .where(eq(promotions.id, id))
          .returning();
        if (row && before) await this.log(tx, actor, id, row.name, stateOf(before), stateOf(row));
        return row ?? null;
      }),
    );
  }

  async remove(id: string, actor: Actor): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.delete(promotions).where(eq(promotions.id, id)).returning();
      if (row) await this.log(tx, actor, id, row.name, stateOf(row), null);
      return Boolean(row);
    });
  }

  private log(
    executor: Executor,
    actor: Actor,
    id: string,
    name: string,
    before: PromotionState | null,
    after: PromotionState | null,
  ) {
    return this.audit.record(executor, actor, {
      subject: SUBJECT,
      subjectId: id,
      label: `Promotion: ${name}`,
      before,
      after,
    });
  }

  private async save(
    raw: PromotionInput,
    write: (values: PromotionInput) => Promise<PromotionRow | null>,
  ): Promise<PromotionChange> {
    const input = { ...raw, code: raw.code ? normaliseCode(raw.code) : null };
    const problem = inputProblem(input);
    if (problem) return { status: 'invalid', problem };
    try {
      const promotion = await write(input);
      return promotion ? { status: 'ok', promotion } : { status: 'not-found' };
    } catch (error) {
      if (isUniqueViolation(error))
        return { status: 'invalid', problem: 'Another promotion already uses that code' };
      throw error;
    }
  }
}
