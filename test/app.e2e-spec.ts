import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { LedgerController } from '../src/ledger/ledger.controller.js';
import { LedgerService } from '../src/ledger/ledger.service.js';
import { MetricsController } from '../src/metrics/metrics.controller.js';
import { MetricsService } from '../src/metrics/metrics.service.js';

describe('VaultLedger API (E2E)', () => {
  let app: INestApplication;

  const mockLedgerService = {
    executeTransfer: vi.fn().mockResolvedValue({
      journalEntryId: 'je_1',
      status: 'POSTED',
      amountMinor: 50000,
      idempotentReplay: false,
    }),
    reverseTransfer: vi.fn().mockResolvedValue({
      originalJournalEntryId: 'je_1',
      reversalJournalEntryId: 'je_2',
      status: 'REVERSED',
      amountMinor: 50000,
    }),
    getTrialBalance: vi.fn().mockResolvedValue({
      integrityStatus: 'BALANCED',
      totalDebitsMinor: 50000,
      totalCreditsMinor: 50000,
      ledgerDriftMinor: 0,
      sumOfAccountBalancesMinor: 0,
    }),
  };

  const mockMetricsService = {
    renderMetrics: vi.fn().mockResolvedValue({
      contentType: 'text/plain; version=0.0.4',
      body: 'vaultledger_outbox_pending 0\n',
    }),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [LedgerController, MetricsController],
      providers: [
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: MetricsService, useValue: mockMetricsService },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /api/transfers rejects negative or zero amountMinor with 400', () => {
    return request(app.getHttpServer())
      .post('/api/transfers')
      .send({
        fromAccountId: 'acc_a',
        toAccountId: 'acc_b',
        amountMinor: 0,
        description: 'Invalid transfer',
      })
      .expect(400);
  });

  it('GET /api/transfers/trial-balance confirms BALANCED with zero drift', () => {
    return request(app.getHttpServer())
      .get('/api/transfers/trial-balance')
      .expect(200)
      .expect((res) => {
        expect(res.body.integrityStatus).toBe('BALANCED');
        expect(res.body.ledgerDriftMinor).toBe(0);
        expect(res.body.sumOfAccountBalancesMinor).toBe(0);
      });
  });

  it('GET /metrics exposes Prometheus text/plain metrics', () => {
    return request(app.getHttpServer())
      .get('/metrics')
      .expect(200)
      .expect('Content-Type', /text\/plain/)
      .expect((res) => {
        expect(res.text).toContain('vaultledger_outbox_pending');
      });
  });
});